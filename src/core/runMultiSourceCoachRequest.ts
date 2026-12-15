/**
 * Runs one coach request over one or more confirmed sources, such as Apple Health and one Vega
 * account: reads every source at once, merges their evidence into one model input, asks the
 * injected model once, and hands back the result only if every source is still confirmed for
 * the same open library.
 *
 * - An empty source list is refused. A single source is a normal request; it then does the job
 *   of runBoundCoachRequest, an overlap kept for now until callers move to this runner.
 * - The question and options are checked first, with the later stages' own errors. Then a
 *   source-session read is started for every listed source, and only after all of them started
 *   is any reader called. An unconfirmed source therefore throws `not-confirmed` before any
 *   source is read, and the reads already started are released.
 * - Every read stays pending across the reader and model stages, so each binding stays
 *   checkable until delivery. When any read stops (sign-out, library switch, disconnect of
 *   either source, closed session, or the caller's own signal), the run cancels every other
 *   read and the model call, returns at once with the discard reason of the read that stopped
 *   first, and ignores late results. A reader that ignores its aborted signal cannot keep a
 *   revoked request waiting; a confirmation is never removed by the run itself.
 * - A failure while every binding is current is rethrown after all reads are released; a
 *   failure after one went stale is a discard, as in runBoundCoachRequest. A reader that throws
 *   before returning a promise fails the run the same way, and no later reader is called.
 * - The reading stage has one time limit for all sources (`readTimeoutMs`, default
 *   DEFAULT_READ_TIMEOUT_MS); the model call keeps its own. When it passes before every reader
 *   answered, every read is cancelled through the session, no partial evidence is sent, no
 *   model is called, and the run throws SourceReadTimeoutError naming the sources that had not
 *   answered. A discard or cancellation that comes first keeps its discard. The timer is
 *   cleared once every source has answered and on every exit.
 * - Two sources can hold copies of one session, such as a watch run in Apple Health and in
 *   Vega. Copies are joined only through links the athlete confirmed, applied across every
 *   source's records by buildCoachTrainingInput before the model input is built; look-alike
 *   records without a link stay separate. A link list that is malformed or not confirmed by
 *   the athlete is refused before any read starts. The delivered outcome carries the merges,
 *   so every copy's source stays visible, and the measurements the copies disagreed on, which
 *   were left out of the model input.
 */
import {
  DuplicateLinkError, type ConfirmedDuplicateLink, type MergeConflict, type MergedActivity,
} from './coachActivityDedup';
import type {
  CoachSource, CoachSourceSession, DiscardReason, LibraryIdentity, SourceRead, SourceReadAborted,
} from './coachSourceSession';
import { buildCoachTrainingInput } from './coachTrainingInput';
import { buildModelInput, type ModelInputRequest } from './modelInput';
import { checkCoachRequestOptions, requestCoachResponse, type CoachModel, type CoachResult } from './modelResponse';
import {
  checkCallerSignal, checkReadTimeout, DEFAULT_READ_TIMEOUT_MS, SourceReadTimeoutError, unlessStopped,
  type SourceEvidence, type SourceReader,
} from './runBoundCoachRequest';

export interface SourceToRead { source: CoachSource; readSource: SourceReader }
export interface MultiSourceCoachRequest {
  session: CoachSourceSession;
  /** One or more distinct sources, each with the reader for that source. */
  sources: readonly SourceToRead[];
  question: ModelInputRequest;
  model: CoachModel;
  requestId: string;
  signal?: AbortSignal;
  /** The model call's time limit, checked by the model module. */
  timeoutMs?: number;
  /** How long all sources together may take to answer, in milliseconds. */
  readTimeoutMs?: number;
  /** Athlete-confirmed links between record IDs that the readers return for one session. */
  confirmedDuplicates?: readonly ConfirmedDuplicateLink[];
}
export type MultiSourceCoachOutcome =
  | {
    status: 'delivered'; library: LibraryIdentity; sources: CoachSource[]; value: CoachResult;
    /** Every merged record's copies with their own sources, keyed by the merged record ID. */
    activityMerges: Map<string, MergedActivity>;
    /** Times and measurements the linked copies reported differently; the measurements were left out. */
    activityConflicts: MergeConflict[];
  }
  | { status: 'discarded'; reason: DiscardReason };

export async function runMultiSourceCoachRequest(request: MultiSourceCoachRequest): Promise<MultiSourceCoachOutcome> {
  const { session, sources, question, model, requestId, signal, timeoutMs, confirmedDuplicates = [] } = request;
  const { readTimeoutMs = DEFAULT_READ_TIMEOUT_MS } = request;
  checkCallerSignal(signal);
  checkQuestion(question);
  checkCoachRequestOptions({ requestId, timeoutMs });
  checkReadTimeout(readTimeoutMs);
  checkSources(sources);
  checkLinks(confirmedDuplicates);
  const reads = startReads(session, sources);

  // `stop` is the run's own signal: it aborts with the reason of the first read that stopped and
  // is what the model call sees. It aborts before the other reads are cancelled, so their
  // abort events re-enter as no-ops and the first cause stays the reason.
  const stop = new AbortController();
  const cancelAll = () => { for (const read of reads) session.cancel(read); };
  const onReadStopped = (event: Event) => {
    if (stop.signal.aborted) return;
    stop.abort((event.target as AbortSignal).reason);
    cancelAll();
  };
  for (const read of reads) read.signal.addEventListener('abort', onReadStopped, { once: true });
  signal?.addEventListener('abort', cancelAll, { once: true });
  // The time limit stops the run like any other cause: `stop` aborts first with the timeout,
  // so the cancelled reads' events are no-ops and the timeout stays the reason.
  const answered = sources.map(() => false);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const onTimeout = () => {
    if (stop.signal.aborted) return;
    stop.abort(new SourceReadTimeoutError(reads.filter((_, index) => !answered[index]).map(read => read.source), readTimeoutMs));
    cancelAll();
  };
  try {
    if (signal?.aborted) cancelAll();
    let result: CoachResult;
    let prepared: ReturnType<typeof buildCoachTrainingInput>;
    try {
      if (stop.signal.aborted) return discarded(stop.signal);
      timer = setTimeout(onTimeout, readTimeoutMs);
      // `map` calls every reader in one synchronous pass, and a reader that throws before
      // returning a promise only rejects its own entry, so the pass would go on to the next one.
      // The failure is kept here and rethrown for every later entry, which also keeps it the
      // error Promise.all reports.
      let startFailure: { error: unknown } | undefined;
      const evidence = await unlessStopped(Promise.all(sources.map(async ({ readSource }, index) => {
        // An earlier reader's synchronous start can revoke a later source; never call that reader.
        if (stop.signal.aborted) throw stop.signal.reason;
        if (startFailure) throw startFailure.error;
        let answer: Promise<SourceEvidence>;
        try {
          answer = readSource(reads[index].signal);
        } catch (error) {
          startFailure = { error };
          throw error;
        }
        const value = await answer;
        answered[index] = true;
        checkEvidence(value, index);
        return value;
      })), stop.signal);
      clearTimeout(timer);
      prepared = buildCoachTrainingInput({
        request: question, prepared: evidence.flatMap(item => item.records),
        gaps: evidence.flatMap(item => item.gaps), confirmedDuplicates,
      });
      result = await requestCoachResponse(prepared.modelInput, model, { requestId, signal: stop.signal, timeoutMs });
    } catch (error) {
      if (stop.signal.reason instanceof SourceReadTimeoutError) throw stop.signal.reason;
      if (stop.signal.aborted) return discarded(stop.signal);
      throw error;
    }
    // All or nothing. The session settles one read per `deliver` call, so every read is
    // delivered the same result in one synchronous loop: no sign-out, switch or disconnect can
    // run between the calls, and a successful `deliver` fires no events. The result is returned
    // once, tagged with every source, only when every read was delivered. If any read comes back
    // discarded, the result is dropped and the run returns the discard; a read the loop already
    // delivered leaves no copy in the session, so the caller never holds a half-delivered result.
    for (const read of reads) {
      const outcome = session.deliver(read, result);
      if (outcome.status === 'discarded') return stop.signal.aborted ? discarded(stop.signal) : outcome;
    }
    return {
      status: 'delivered', library: reads[0].library, sources: reads.map(read => read.source), value: result,
      activityMerges: prepared.activityMerges, activityConflicts: prepared.activityConflicts,
    };
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', cancelAll);
    for (const read of reads) read.signal.removeEventListener('abort', onReadStopped);
    // Does nothing for a read already delivered or discarded; otherwise releases it.
    cancelAll();
  }
}

function checkSources(sources: readonly SourceToRead[]) {
  if (Array.isArray(sources) && sources.length === 0) {
    throw new TypeError('A coach request needs at least one confirmed source. Ask the athlete to confirm a source first.');
  }
  if (!Array.isArray(sources)
    || !sources.every(entry => typeof entry === 'object' && entry !== null && typeof entry.readSource === 'function')) {
    throw new TypeError('A coach request needs a list of one or more sources, each with a reader function.');
  }
}

// Only the shape and the athlete's confirmation can be checked before reading; whether a link's
// records exist, overlap and agree is checked against the records read, by the merge itself.
function checkLinks(links: unknown) {
  if (!Array.isArray(links)) throw new DuplicateLinkError('invalid-link', 'Duplicate links must be a list.', null);
  links.forEach((link: unknown, index) => {
    const where = `Duplicate link ${index + 1}`;
    if (typeof link !== 'object' || link === null || !Array.isArray((link as ConfirmedDuplicateLink).recordIds)) {
      throw new DuplicateLinkError('invalid-link', `${where} must be an object with a list of record IDs.`, index);
    }
    if ((link as ConfirmedDuplicateLink).confirmedBy !== 'athlete') {
      throw new DuplicateLinkError('unconfirmed-link',
        `${where} is not confirmed by the athlete; records are merged only after a person confirms they are one session.`, index);
    }
  });
}

// Starts every read before any reader runs, so an unconfirmed source is refused while nothing
// has been read. A generation names one confirmation, so two reads that share one read the
// same source.
function startReads(session: CoachSourceSession, sources: readonly SourceToRead[]): SourceRead[] {
  const reads: SourceRead[] = [];
  try {
    for (const { source } of sources) {
      const read = session.startRead(source);
      reads.push(read);
      if (reads.some(other => other !== read && other.generation === read.generation)) {
        throw new TypeError('Each source may appear only once in a coach request.');
      }
    }
  } catch (error) {
    for (const read of reads) session.cancel(read);
    throw error;
  }
  return reads;
}

// Both lists are required: buildModelInput reads a missing gaps list as "no gaps", which would
// tell the model the source covered the whole range.
function checkEvidence(value: unknown, index: number): asserts value is SourceEvidence {
  if (typeof value !== 'object' || value === null
    || !Array.isArray((value as SourceEvidence).records) || !Array.isArray((value as SourceEvidence).gaps)) {
    throw new TypeError(`The reader for source ${index + 1} must return an object with records and gaps lists.`);
  }
}

// Same as runBoundCoachRequest: buildModelInput's own question and range checks with no
// records, so their rules stay in one place. The subject can only be matched after the reads.
function checkQuestion(question: ModelInputRequest) {
  const { question: text, range } = (question ?? {}) as Partial<ModelInputRequest>;
  buildModelInput({ question: text, range } as ModelInputRequest, [], []);
}

// The session aborts a read's signal only with SourceReadAborted, and `stop` reuses that reason.
function discarded(stop: AbortSignal): MultiSourceCoachOutcome {
  return { status: 'discarded', reason: (stop.reason as SourceReadAborted).reason };
}
