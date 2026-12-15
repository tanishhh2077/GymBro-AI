/**
 * Runs one coach request under one confirmed source: reads evidence from that source, builds
 * the model input and asks the injected model, then hands back the result only if the source
 * is still confirmed for the same open library.
 *
 * - One source-session read stays pending across both asynchronous stages, so a sign-out,
 *   library switch, disconnect or closed session during either stage aborts the signal the
 *   source adapter and the model see, and the run ends with the session's typed discard.
 *   Delivering after the source stage instead would let the session forget the read, so a
 *   change during the model call could no longer stop it.
 * - The caller's own signal cancels the run the same way, with the reason `cancelled`; the
 *   confirmation stays. The run stops waiting as soon as the read stops, even if the reader
 *   ignores its signal, and drops the reader's late result.
 * - The source stage has a time limit (`readTimeoutMs`); the model call keeps its own. When the
 *   limit passes first, the read is cancelled through the session, no model is called and the
 *   run throws SourceReadTimeoutError naming the source. A session discard or caller
 *   cancellation that comes first keeps its discard. The timer is cleared on every exit.
 * - A request identifier, timeout, question or range the later stages would refuse is thrown
 *   before the read opens, with those stages' own errors, so no source is read for it.
 * - A current result keeps the existing shapes: the session's delivered outcome carrying the
 *   model module's accepted answer or fallback. A failure while the binding is current is
 *   rethrown after the read is released; one after the binding went stale is a discard.
 */
import type {
  CoachSource, CoachSourceSession, DeliveryOutcome, SourceRead, SourceReadAborted,
} from './coachSourceSession';
import { buildModelInput, type AvailabilityGap, type ModelInputRequest, type PreparedRecord } from './modelInput';
import { checkCoachRequestOptions, requestCoachResponse, type CoachModel, type CoachResult } from './modelResponse';

export interface SourceEvidence { records: readonly PreparedRecord[]; gaps: readonly AvailabilityGap[] }
/** Reads the confirmed source; must stop work when `signal` aborts. */
export type SourceReader = (signal: AbortSignal) => Promise<SourceEvidence>;
export interface BoundCoachRequest {
  session: CoachSourceSession;
  source: CoachSource;
  readSource: SourceReader;
  question: ModelInputRequest;
  model: CoachModel;
  requestId: string;
  signal?: AbortSignal;
  /** The model call's time limit, checked by the model module. */
  timeoutMs?: number;
  /** How long the source may take to answer, in milliseconds; defaults to DEFAULT_READ_TIMEOUT_MS. */
  readTimeoutMs?: number;
}
export type BoundCoachOutcome = DeliveryOutcome<CoachResult>;

/**
 * 30 seconds, the model call's own default: far longer than a local health-store query or one
 * account fetch should take on a slow mobile connection, yet short enough that a reader that
 * never answers cannot leave an athlete waiting between sets. It is not a measured phone latency.
 */
export const DEFAULT_READ_TIMEOUT_MS = 30_000;
// setTimeout runs a longer delay at once, so this is the longest limit a timer can honour.
const MAX_READ_TIMEOUT_MS = 2_147_483_647;

/** Thrown when sources did not answer within the read time limit; nothing was sent to the model. */
export class SourceReadTimeoutError extends Error {
  /** The sources that had not answered, in the order they were listed. */
  readonly sources: CoachSource[];
  readonly timeoutMs: number;
  constructor(sources: readonly CoachSource[], timeoutMs: number) {
    super(`${describeSources(sources)} did not answer within ${describeDuration(timeoutMs)}, so nothing was sent `
      + 'to the coach. Check that the source is reachable and try again.');
    this.name = 'SourceReadTimeoutError';
    this.sources = [...sources];
    this.timeoutMs = timeoutMs;
  }
}

export async function runBoundCoachRequest(request: BoundCoachRequest): Promise<BoundCoachOutcome> {
  const { session, source, readSource, question, model, requestId, signal, timeoutMs } = request;
  const { readTimeoutMs = DEFAULT_READ_TIMEOUT_MS } = request;
  checkCallerSignal(signal);
  // A request that can never be sent is a caller error: refuse it before any health data is
  // read, and throw it even if the binding would have gone stale during that read. The question
  // goes first, matching the later order in which the model input is built before the request.
  checkQuestion(question);
  checkCoachRequestOptions({ requestId, timeoutMs });
  checkReadTimeout(readTimeoutMs);
  const read = session.startRead(source);
  const onAbort = () => session.cancel(read);
  signal?.addEventListener('abort', onAbort, { once: true });
  let timer: ReturnType<typeof setTimeout> | undefined;
  let timedOut = false;
  try {
    if (signal?.aborted) session.cancel(read);
    let result: CoachResult;
    try {
      if (read.signal.aborted) return discarded(read);
      timer = setTimeout(() => { timedOut = true; session.cancel(read); }, readTimeoutMs);
      const evidence = await unlessStopped(readSource(read.signal), read.signal);
      clearTimeout(timer);
      // Both lists are required: buildModelInput reads a missing gaps list as "no gaps", which
      // would tell the model every source covered the whole range.
      if (typeof evidence !== 'object' || evidence === null
        || !Array.isArray(evidence.records) || !Array.isArray(evidence.gaps)) {
        throw new TypeError('The source reader must return an object with records and gaps lists.');
      }
      const input = buildModelInput(question, evidence.records, evidence.gaps);
      result = await requestCoachResponse(input, model, { requestId, signal: read.signal, timeoutMs });
    } catch (error) {
      if (timedOut) throw new SourceReadTimeoutError([source], readTimeoutMs);
      if (read.signal.aborted) return discarded(read);
      throw error;
    }
    // A model call stopped by the session returns a cancelled fallback; delivery turns it into
    // the session's discard and re-checks the library and generation for every other result.
    return session.deliver(read, result);
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort);
    // Does nothing once the read was delivered or discarded; otherwise releases it.
    session.cancel(read);
  }
}

/**
 * Refuses a caller signal that lacks what the run uses, before any read opens. The run adds an
 * abort listener, reads `aborted` and removes the listener on every exit; a missing method
 * would throw from that exit path and skip releasing the read, and a missing flag would let
 * an already cancelled request read health data. Checking the three members rather than
 * `instanceof AbortSignal` accepts genuine signals from another realm, such as a test runner's.
 */
export function checkCallerSignal(signal: AbortSignal | undefined) {
  if (signal === undefined) return;
  if (typeof signal !== 'object' || signal === null || typeof signal.aborted !== 'boolean'
    || typeof signal.addEventListener !== 'function' || typeof signal.removeEventListener !== 'function') {
    throw new TypeError('The caller signal must be an AbortSignal.');
  }
}

/**
 * Refuses a read time limit a timer cannot honour, before any read opens. A web view's timer
 * drops the fraction of a delay, so a fractional limit would end sooner than the one the
 * timeout error names; whole milliseconds also match the model call's own time limit.
 */
export function checkReadTimeout(readTimeoutMs: number) {
  if (typeof readTimeoutMs !== 'number' || !Number.isInteger(readTimeoutMs)
    || readTimeoutMs <= 0 || readTimeoutMs > MAX_READ_TIMEOUT_MS) {
    throw new TypeError(`The source read time limit must be a whole number of milliseconds above 0 and at most ${MAX_READ_TIMEOUT_MS}.`);
  }
}

/**
 * Ends the wait when `stop` aborts, even if the work ignores its aborted signal. The work's own
 * late result or failure is still handled here, so it never becomes an unhandled rejection.
 */
export function unlessStopped<T>(work: Promise<T>, stop: AbortSignal): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const onStop = () => reject(stop.reason);
    if (stop.aborted) onStop();
    else stop.addEventListener('abort', onStop, { once: true });
    Promise.resolve(work).then(
      value => { stop.removeEventListener('abort', onStop); resolve(value); },
      error => { stop.removeEventListener('abort', onStop); reject(error); },
    );
  });
}

function describeSources(sources: readonly CoachSource[]) {
  const names = sources.map(source => source.kind === 'device-health'
    ? (source.store === 'apple-health' ? 'Apple Health' : 'Health Connect')
    : `the ${source.provider} account`);
  return names.length <= 2 ? names.join(' and ') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

function describeDuration(ms: number) {
  if (ms < 1_000) return `${ms} ms`;
  const seconds = Math.round(ms / 100) / 10;
  return `${seconds} ${seconds === 1 ? 'second' : 'seconds'}`;
}

// Runs buildModelInput's own question and range checks with no records, so their rules stay in
// one place. The subject is left out: it can only be matched against the records read.
function checkQuestion(question: ModelInputRequest) {
  const { question: text, range } = (question ?? {}) as Partial<ModelInputRequest>;
  buildModelInput({ question: text, range } as ModelInputRequest, [], []);
}

// The session aborts a read's signal only with SourceReadAborted, which names the reason.
function discarded(read: SourceRead): BoundCoachOutcome {
  return { status: 'discarded', reason: (read.signal.reason as SourceReadAborted).reason };
}
