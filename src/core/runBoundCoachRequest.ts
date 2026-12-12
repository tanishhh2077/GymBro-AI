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
 *   confirmation stays.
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
  timeoutMs?: number;
}
export type BoundCoachOutcome = DeliveryOutcome<CoachResult>;

export async function runBoundCoachRequest(request: BoundCoachRequest): Promise<BoundCoachOutcome> {
  const { session, source, readSource, question, model, requestId, signal, timeoutMs } = request;
  // Checked before the read opens: a failing addEventListener would otherwise leave it pending.
  if (signal !== undefined && typeof signal?.addEventListener !== 'function') {
    throw new TypeError('The caller signal must be an AbortSignal.');
  }
  // A request that can never be sent is a caller error: refuse it before any health data is
  // read, and throw it even if the binding would have gone stale during that read. The question
  // goes first, matching the later order in which the model input is built before the request.
  checkQuestion(question);
  checkCoachRequestOptions({ requestId, timeoutMs });
  const read = session.startRead(source);
  const onAbort = () => session.cancel(read);
  signal?.addEventListener('abort', onAbort, { once: true });
  try {
    if (signal?.aborted) session.cancel(read);
    let result: CoachResult;
    try {
      if (read.signal.aborted) return discarded(read);
      const evidence = await readSource(read.signal);
      // Both lists are required: buildModelInput reads a missing gaps list as "no gaps", which
      // would tell the model every source covered the whole range.
      if (typeof evidence !== 'object' || evidence === null
        || !Array.isArray(evidence.records) || !Array.isArray(evidence.gaps)) {
        throw new TypeError('The source reader must return an object with records and gaps lists.');
      }
      const input = buildModelInput(question, evidence.records, evidence.gaps);
      result = await requestCoachResponse(input, model, { requestId, signal: read.signal, timeoutMs });
    } catch (error) {
      if (read.signal.aborted) return discarded(read);
      throw error;
    }
    // A model call stopped by the session returns a cancelled fallback; delivery turns it into
    // the session's discard and re-checks the library and generation for every other result.
    return session.deliver(read, result);
  } finally {
    signal?.removeEventListener('abort', onAbort);
    // Does nothing once the read was delivered or discarded; otherwise releases it.
    session.cancel(read);
  }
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
