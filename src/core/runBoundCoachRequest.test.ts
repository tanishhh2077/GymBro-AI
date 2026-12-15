import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  CoachSourceError, createCoachSourceSession, SourceReadAborted,
  type CoachSource, type CoachSourceSession, type LibraryIdentity,
} from './coachSourceSession';
import { buildModelInput, type AvailabilityGap, type ModelInputRequest, type PreparedRecord } from './modelInput';
import {
  MODEL_RESPONSE_FORMAT, MODEL_RESPONSE_LIMITS, requestCoachResponse, type CoachModel, type CoachModelRequest,
} from './modelResponse';
import {
  runBoundCoachRequest, SourceReadTimeoutError, type BoundCoachRequest, type SourceEvidence,
} from './runBoundCoachRequest';

// Synthetic identities, records and model replies only; no real accounts, providers or health data.
const guest: LibraryIdentity = { kind: 'guest' };
const alex: LibraryIdentity = { kind: 'account', namespace: 'demo.supabase.co', accountId: '11111111-1111-4111-8111-111111111111' };
const sam: LibraryIdentity = { kind: 'account', namespace: 'demo.supabase.co', accountId: '22222222-2222-4222-8222-222222222222' };
const health: CoachSource = { kind: 'device-health', store: 'apple-health' };

const hour = 60 * 60 * 1000;
const dayStart = Date.UTC(2025, 11, 7, 6);
const range = { start: dayStart, end: dayStart + 24 * hour };
const sleepRecord: PreparedRecord = {
  id: 'sleep-1', domain: 'sleep', label: 'Asleep', status: 'recorded', note: null,
  measurements: [{ name: 'duration', value: 330, unit: 'min' }],
  source: { origin: 'Synthetic watch', relay: 'Apple Health', sourceRecordId: 'syn-1' },
  time: { precision: 'interval', start: dayStart + hour, end: dayStart + 6.5 * hour, timeZone: 'America/Chicago' },
};
const heartGap: AvailabilityGap = { id: 'gap-hr', domain: 'heart', reason: 'permission-denied', detail: null,
  source: { origin: null, relay: 'Apple Health' }, start: range.start, end: range.end };
const evidence: SourceEvidence = { records: [sleepRecord], gaps: [heartGap] };
const question = { question: 'How long did I sleep before training?', range };
const requestId = 'req-bound-1';

function replyTo(request: CoachModelRequest) {
  return { format: MODEL_RESPONSE_FORMAT, version: 1, requestId: request.requestId, status: 'answer',
    statements: [{ kind: 'observation', ref: request.input.evidence[0].ref, measurement: 'duration' }] };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((done, fail) => { resolve = done; reject = fail; });
  return { promise, resolve, reject };
}

/** A source adapter that records its signal and answers only when the test says so. */
function pendingSource() {
  const answer = deferred<SourceEvidence>();
  const started = deferred<AbortSignal>();
  const readSource = vi.fn((signal: AbortSignal) => { started.resolve(signal); return answer.promise; });
  return { readSource, answer, started: started.promise };
}

/** A fake model that records its request and signal and answers only when the test says so. */
function pendingModel() {
  const answer = deferred<unknown>();
  const started = deferred<{ request: CoachModelRequest; signal: AbortSignal }>();
  const model = vi.fn<CoachModel>((request, signal) => { started.resolve({ request, signal }); return answer.promise; });
  return { model, answer, started: started.promise };
}

function confirmed(library: LibraryIdentity) {
  const session = createCoachSourceSession(library);
  session.confirm({ source: health, library });
  return session;
}

/** Spies on a caller signal so a test can check every listener the run added was removed. */
function watched(signal: AbortSignal) {
  const add = vi.spyOn(signal, 'addEventListener');
  const remove = vi.spyOn(signal, 'removeEventListener');
  return () => {
    expect(add).toHaveBeenCalled();
    for (const [type, listener] of add.mock.calls) expect(remove).toHaveBeenCalledWith(type, listener);
  };
}

function expectReleased(session: CoachSourceSession) {
  expect(session.pendingReads()).toBe(0);
  expect(vi.getTimerCount()).toBe(0);
}

function run(session: CoachSourceSession, overrides: Partial<BoundCoachRequest> = {}) {
  return runBoundCoachRequest({
    session, source: health, readSource: async () => evidence, question,
    model: async request => replyTo(request), requestId, ...overrides,
  });
}

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

describe('runBoundCoachRequest', () => {
  it('reads the confirmed source, asks the model and delivers the result tagged with its library and source', async () => {
    const session = confirmed(alex);
    const caller = new AbortController();
    const listenersReleased = watched(caller.signal);
    let sourceSignal: AbortSignal | undefined;
    let modelRequest: CoachModelRequest | undefined;
    const outcome = await run(session, {
      signal: caller.signal,
      readSource: async signal => { sourceSignal = signal; return evidence; },
      model: async request => { modelRequest = request; return replyTo(request); },
    });

    expect(sourceSignal?.aborted).toBe(false);
    expect(modelRequest?.input.evidence.map(item => item.recordId)).toEqual(['sleep-1']);
    expect(modelRequest?.input.gaps.map(gap => gap.gapId)).toEqual(['gap-hr']);
    expect(outcome).toMatchObject({ status: 'delivered', library: alex, source: health });
    expect(outcome.status === 'delivered' && outcome.value).toMatchObject({
      status: 'accepted', requestId,
      statements: [{ kind: 'observation', ref: 'E1', measurement: { name: 'duration', value: 330, unit: 'min' } }],
    });
    expect(session.isConfirmed(health)).toBe(true);
    expectReleased(session);
    listenersReleased();
  });

  it('discards a late source result after a library switch and never calls the model', async () => {
    const session = confirmed(alex);
    const source = pendingSource();
    const model = pendingModel();
    const pending = run(session, { readSource: source.readSource, model: model.model });
    const sourceSignal = await source.started;

    session.switchLibrary(sam);
    expect(sourceSignal.aborted).toBe(true);
    expect(sourceSignal.reason).toBeInstanceOf(SourceReadAborted);
    expect((sourceSignal.reason as SourceReadAborted).reason).toBe('library-changed');
    source.answer.resolve(evidence);

    expect(await pending).toEqual({ status: 'discarded', reason: 'library-changed' });
    expect(model.model).not.toHaveBeenCalled();
    expectReleased(session);
  });

  it('keeps an old run discarded when the athlete returns to the same library and confirms again', async () => {
    const session = confirmed(guest);
    const source = pendingSource();
    const pending = run(session, { readSource: source.readSource });
    await source.started;

    session.switchLibrary(alex);
    session.switchLibrary(guest);
    session.confirm({ source: health, library: guest });
    source.answer.resolve(evidence);

    expect(await pending).toEqual({ status: 'discarded', reason: 'library-changed' });
    expect(session.isConfirmed(health)).toBe(true);
    expectReleased(session);
  });

  it('keeps an old run discarded when the library returns and is confirmed again while the model is pending', async () => {
    const session = confirmed(guest);
    const model = pendingModel();
    const pending = run(session, { model: model.model });
    const { request, signal: modelSignal } = await model.started;

    session.switchLibrary(alex);
    session.switchLibrary(guest);
    session.confirm({ source: health, library: guest });
    // The model ignores its aborted signal and answers late with a reply that would pass every check.
    expect(modelSignal.aborted).toBe(true);
    model.answer.resolve(replyTo(request));

    expect(await pending).toEqual({ status: 'discarded', reason: 'library-changed' });
    expectReleased(session);

    const fresh = await run(session);
    expect(fresh).toMatchObject({ status: 'delivered', library: guest, source: health, value: { status: 'accepted', requestId } });
    expectReleased(session);
  });

  it('discards a pending model result after disconnect and aborts the model signal', async () => {
    const session = confirmed(alex);
    const model = pendingModel();
    const pending = run(session, { model: model.model, timeoutMs: 5_000 });
    const { signal: modelSignal } = await model.started;
    expect(vi.getTimerCount()).toBe(1);

    expect(session.disconnect(health)).toBe(true);
    expect(modelSignal.aborted).toBe(true);
    const outcome = await pending;
    model.answer.resolve(replyTo((await model.started).request));

    expect(outcome).toEqual({ status: 'discarded', reason: 'disconnected' });
    expect(session.isConfirmed(health)).toBe(false);
    expectReleased(session);
  });

  it('discards a pending model result after sign-out', async () => {
    const session = confirmed(alex);
    const model = pendingModel();
    const pending = run(session, { model: model.model });
    const { signal: modelSignal } = await model.started;

    session.signOut();
    expect(modelSignal.aborted).toBe(true);
    expect(await pending).toEqual({ status: 'discarded', reason: 'signed-out' });
    expectReleased(session);
  });

  it('discards a pending source result when the session closes', async () => {
    const session = confirmed(alex);
    const source = pendingSource();
    const pending = run(session, { readSource: source.readSource });
    const sourceSignal = await source.started;

    session.close();
    expect(sourceSignal.aborted).toBe(true);
    source.answer.resolve(evidence);
    expect(await pending).toEqual({ status: 'discarded', reason: 'session-closed' });
    expectReleased(session);
  });

  it('passes caller cancellation to the source adapter and keeps the confirmation', async () => {
    const session = confirmed(alex);
    const caller = new AbortController();
    const listenersReleased = watched(caller.signal);
    const source = pendingSource();
    const pending = run(session, { readSource: source.readSource, signal: caller.signal });
    const sourceSignal = await source.started;

    caller.abort();
    expect(sourceSignal.aborted).toBe(true);
    expect((sourceSignal.reason as SourceReadAborted).reason).toBe('cancelled');
    source.answer.resolve(evidence);

    expect(await pending).toEqual({ status: 'discarded', reason: 'cancelled' });
    expect(session.isConfirmed(health)).toBe(true);
    expectReleased(session);
    listenersReleased();
  });

  it('passes caller cancellation to the model call', async () => {
    const session = confirmed(alex);
    const caller = new AbortController();
    const listenersReleased = watched(caller.signal);
    const model = pendingModel();
    const pending = run(session, { model: model.model, signal: caller.signal });
    const { signal: modelSignal } = await model.started;

    caller.abort();
    expect(modelSignal.aborted).toBe(true);
    expect(await pending).toEqual({ status: 'discarded', reason: 'cancelled' });
    expectReleased(session);
    listenersReleased();
  });

  it('does not read the source when the caller has already cancelled', async () => {
    const session = confirmed(alex);
    const caller = new AbortController();
    caller.abort();
    const listenersReleased = watched(caller.signal);
    const readSource = vi.fn(async () => evidence);

    expect(await run(session, { readSource, signal: caller.signal })).toEqual({ status: 'discarded', reason: 'cancelled' });
    expect(readSource).not.toHaveBeenCalled();
    expectReleased(session);
    listenersReleased();
  });

  it('treats a source adapter that rejects after being aborted as discarded', async () => {
    const session = confirmed(alex);
    const source = pendingSource();
    const pending = run(session, { readSource: source.readSource });
    const sourceSignal = await source.started;

    session.switchLibrary(sam);
    source.answer.reject(sourceSignal.reason);
    expect(await pending).toEqual({ status: 'discarded', reason: 'library-changed' });
    expectReleased(session);
  });

  it('releases the read and rethrows when a current source adapter fails', async () => {
    const session = confirmed(alex);
    const caller = new AbortController();
    const listenersReleased = watched(caller.signal);
    const failure = new Error('Synthetic source failure');
    let sourceSignal: AbortSignal | undefined;
    const model = vi.fn<CoachModel>();

    await expect(run(session, {
      signal: caller.signal, model,
      readSource: async signal => { sourceSignal = signal; throw failure; },
    })).rejects.toBe(failure);
    expect(sourceSignal?.aborted).toBe(true);
    expect(model).not.toHaveBeenCalled();
    expect(session.isConfirmed(health)).toBe(true);
    expectReleased(session);
    listenersReleased();
  });

  it('releases the read and rethrows when the source adapter throws before returning a promise', async () => {
    const session = confirmed(alex);
    const caller = new AbortController();
    const listenersReleased = watched(caller.signal);
    const failure = new Error('Synthetic source failure');
    const model = vi.fn<CoachModel>();

    await expect(run(session, { signal: caller.signal, model, readSource: () => { throw failure; } })).rejects.toBe(failure);
    expect(model).not.toHaveBeenCalled();
    expect(session.isConfirmed(health)).toBe(true);
    expectReleased(session);
    listenersReleased();
  });

  it('releases the read and rethrows when the source returns evidence the model input refuses', async () => {
    const session = confirmed(alex);
    const model = vi.fn<CoachModel>();
    const bad = { records: [{ ...sleepRecord, id: '' }], gaps: [] } as SourceEvidence;

    await expect(run(session, { readSource: async () => bad, model })).rejects.toMatchObject({ name: 'ModelInputError' });
    await expect(run(session, { readSource: async () => null as unknown as SourceEvidence, model })).rejects.toBeInstanceOf(TypeError);
    expect(model).not.toHaveBeenCalled();
    expectReleased(session);
  });

  it('refuses source evidence without a gaps or records list instead of treating it as complete', async () => {
    const session = confirmed(alex);
    const model = vi.fn<CoachModel>();
    // Untyped bridge data can omit a field; buildModelInput would read a missing gaps list as "no gaps".
    const noGaps = { records: [sleepRecord] } as unknown as SourceEvidence;
    const noRecords = { gaps: [heartGap] } as unknown as SourceEvidence;

    await expect(run(session, { readSource: async () => noGaps, model })).rejects.toBeInstanceOf(TypeError);
    await expect(run(session, { readSource: async () => noRecords, model })).rejects.toBeInstanceOf(TypeError);
    expect(model).not.toHaveBeenCalled();
    expectReleased(session);
  });

  it.each([
    ['an empty object', {}],
    // Adding would work, but the listener could never be removed after the run.
    ['an object that cannot remove its listener', { aborted: false, addEventListener: () => {} }],
    // Without `aborted`, a signal the caller already cancelled would look current.
    ['an object without an aborted flag', { addEventListener: () => {}, removeEventListener: () => {} }],
  ])('refuses a caller signal that is %s before starting the read', async (_, signal) => {
    const session = confirmed(alex);
    const startRead = vi.spyOn(session, 'startRead');
    const readSource = vi.fn(async () => evidence);

    const thrown: unknown = await run(session, { readSource, signal: signal as unknown as AbortSignal }).catch(error => error);
    expect(thrown).toBeInstanceOf(TypeError);
    expect((thrown as Error).message).toBe('The caller signal must be an AbortSignal.');
    expect(startRead).not.toHaveBeenCalled();
    expect(readSource).not.toHaveBeenCalled();
    expectReleased(session);
  });

  it.each([
    ['an empty request identifier', { requestId: '' }],
    ['a request identifier over the limit', { requestId: 'r'.repeat(MODEL_RESPONSE_LIMITS.requestId + 1) }],
    ['a zero timeout', { timeoutMs: 0 }],
    ['a fractional timeout', { timeoutMs: 1.5 }],
    ['a timeout over the limit', { timeoutMs: MODEL_RESPONSE_LIMITS.timeoutMs + 1 }],
  ])('refuses %s with the model call\'s own error before reading the source', async (_, overrides) => {
    const session = confirmed(alex);
    const readSource = vi.fn(async () => evidence);
    const model = vi.fn<CoachModel>();
    const input = buildModelInput(question, evidence.records, evidence.gaps);
    const expected: unknown = await requestCoachResponse(input, model, { requestId, ...overrides }).catch(error => error);
    expect(expected).toBeInstanceOf(TypeError);

    const thrown: unknown = await run(session, { readSource, model, ...overrides }).catch(error => error);
    expect(thrown).toBeInstanceOf(TypeError);
    expect((thrown as Error).message).toBe((expected as Error).message);
    expect(readSource).not.toHaveBeenCalled();
    expect(model).not.toHaveBeenCalled();
    expectReleased(session);
  });

  it.each([
    ['an empty question', { ...question, question: '' }],
    ['a blank question', { ...question, question: '   ' }],
    ['a range that ends before it starts', { ...question, range: { start: range.end, end: range.start } }],
    ['a missing request', null as unknown as ModelInputRequest],
  ])('refuses %s with the model input error before reading the source', async (_, bad) => {
    const session = confirmed(alex);
    const readSource = vi.fn(async () => evidence);
    const model = vi.fn<CoachModel>();
    let expected: unknown;
    try { buildModelInput(bad, evidence.records, evidence.gaps); } catch (error) { expected = error; }
    expect(expected).toMatchObject({ name: 'ModelInputError', reason: 'invalid-request' });

    const thrown: unknown = await run(session, { readSource, model, question: bad }).catch(error => error);
    expect(thrown).toBeInstanceOf((expected as Error).constructor);
    expect(thrown).toMatchObject({ reason: 'invalid-request', message: (expected as Error).message });
    expect(readSource).not.toHaveBeenCalled();
    expect(model).not.toHaveBeenCalled();
    expectReleased(session);
  });

  it('throws an invalid request even when the caller has already cancelled', async () => {
    const session = confirmed(alex);
    const caller = new AbortController();
    caller.abort();
    const readSource = vi.fn(async () => evidence);

    await expect(run(session, { readSource, signal: caller.signal, requestId: '' })).rejects.toBeInstanceOf(TypeError);
    expect(readSource).not.toHaveBeenCalled();
    expectReleased(session);
  });

  it('throws an invalid request before refusing an unconfirmed source', async () => {
    const session = createCoachSourceSession(alex);
    const readSource = vi.fn(async () => evidence);

    await expect(run(session, { readSource, requestId: '' })).rejects.toBeInstanceOf(TypeError);
    expect(readSource).not.toHaveBeenCalled();
    expectReleased(session);
  });

  it('reports an invalid question before an invalid request id, as the model input is built first', async () => {
    const session = confirmed(alex);
    const readSource = vi.fn(async () => evidence);

    await expect(run(session, { readSource, question: { ...question, question: '' }, requestId: '' }))
      .rejects.toMatchObject({ name: 'ModelInputError', reason: 'invalid-request' });
    expect(readSource).not.toHaveBeenCalled();
    expectReleased(session);
  });

  it('matches the question subject only against the records read', async () => {
    const session = confirmed(alex);
    const delivered = await run(session, { question: { ...question, targetRecordId: 'sleep-1' } });
    expect(delivered).toMatchObject({ status: 'delivered', value: { status: 'accepted' } });

    const readSource = vi.fn(async () => evidence);
    await expect(run(session, { readSource, question: { ...question, targetRecordId: 'not-read' } }))
      .rejects.toMatchObject({ name: 'ModelInputError', reason: 'invalid-request' });
    expect(readSource).toHaveBeenCalledTimes(1);
    expectReleased(session);
  });

  it('delivers the existing timed-out fallback for a current request and clears its timer', async () => {
    const session = confirmed(alex);
    const model = pendingModel();
    const pending = run(session, { model: model.model, timeoutMs: 1_000 });
    const { signal: modelSignal } = await model.started;

    await vi.advanceTimersByTimeAsync(1_000);
    const outcome = await pending;
    expect(modelSignal.aborted).toBe(true);
    expect(outcome).toMatchObject({ status: 'delivered', library: alex, source: health,
      value: { status: 'fallback', reason: 'timed-out' } });
    expectReleased(session);
  });

  describe('read time limit', () => {
    it('stops a source that never answers, calls no model and names the source', async () => {
      const session = confirmed(alex);
      const caller = new AbortController();
      const listenersReleased = watched(caller.signal);
      const source = pendingSource();
      const model = vi.fn<CoachModel>();
      const pending = run(session, { readSource: source.readSource, model, signal: caller.signal, readTimeoutMs: 5_000 });
      const failure = pending.catch(error => error);
      const sourceSignal = await source.started;

      await vi.advanceTimersByTimeAsync(4_999);
      expect(sourceSignal.aborted).toBe(false);
      await vi.advanceTimersByTimeAsync(1);
      const thrown = await failure;
      expect(thrown).toBeInstanceOf(SourceReadTimeoutError);
      expect(thrown).toMatchObject({ sources: [health], timeoutMs: 5_000 });
      expect((thrown as Error).message).toMatch(/^Apple Health did not answer within 5 seconds/);
      // The read was stopped through the session's own cancellation, so the reader sees `cancelled`.
      expect((sourceSignal.reason as SourceReadAborted).reason).toBe('cancelled');

      source.answer.resolve(evidence);
      await vi.runAllTimersAsync();
      expect(model).not.toHaveBeenCalled();
      expect(session.isConfirmed(health)).toBe(true);
      expectReleased(session);
      listenersReleased();
    });

    it('waits 30 seconds by default', async () => {
      const session = confirmed(alex);
      const source = pendingSource();
      const failure = run(session, { readSource: source.readSource }).catch(error => error);
      await source.started;

      await vi.advanceTimersByTimeAsync(29_999);
      expect(session.pendingReads()).toBe(1);
      await vi.advanceTimersByTimeAsync(1);
      expect(await failure).toMatchObject({ name: 'SourceReadTimeoutError', timeoutMs: 30_000 });
      expectReleased(session);
    });

    it('does not limit the model call once the source has answered', async () => {
      const session = confirmed(alex);
      const model = pendingModel();
      const pending = run(session, { model: model.model, readTimeoutMs: 1_000, timeoutMs: 10_000 });
      const { request, signal: modelSignal } = await model.started;
      // Only the model call's own timer remains.
      expect(vi.getTimerCount()).toBe(1);

      await vi.advanceTimersByTimeAsync(5_000);
      expect(modelSignal.aborted).toBe(false);
      model.answer.resolve(replyTo(request));
      expect(await pending).toMatchObject({ status: 'delivered', value: { status: 'accepted' } });
      expectReleased(session);
    });

    it('keeps a session discard that comes first and clears the limit at once', async () => {
      const session = confirmed(alex);
      const source = pendingSource();
      const pending = run(session, { readSource: source.readSource, readTimeoutMs: 5_000 });
      await source.started;

      await vi.advanceTimersByTimeAsync(1_000);
      session.signOut();
      // The reader never answers, yet the run ends with the discard instead of waiting.
      expect(await pending).toEqual({ status: 'discarded', reason: 'signed-out' });
      expectReleased(session);
    });

    it('keeps a caller cancellation that comes first and clears the limit at once', async () => {
      const session = confirmed(alex);
      const caller = new AbortController();
      const listenersReleased = watched(caller.signal);
      const source = pendingSource();
      const pending = run(session, { readSource: source.readSource, signal: caller.signal, readTimeoutMs: 5_000 });
      await source.started;

      caller.abort();
      expect(await pending).toEqual({ status: 'discarded', reason: 'cancelled' });
      expectReleased(session);
      listenersReleased();
    });

    it('clears the limit when the reader fails', async () => {
      const session = confirmed(alex);
      const failure = new Error('Synthetic health store failure');
      const source = pendingSource();
      const pending = run(session, { readSource: source.readSource, readTimeoutMs: 5_000 });
      await source.started;

      source.answer.reject(failure);
      await expect(pending).rejects.toBe(failure);
      expectReleased(session);
    });

    it.each([
      ['zero', 0], ['a negative number', -1], ['not a number', Number.NaN], ['infinite', Number.POSITIVE_INFINITY],
      ['text', '5000'], ['longer than a timer can wait', 2 ** 31], ['not a whole number', 1.5],
    ])('refuses a limit that is %s before reading the source', async (_, readTimeoutMs) => {
      const session = confirmed(alex);
      const startRead = vi.spyOn(session, 'startRead');

      await expect(run(session, { readTimeoutMs: readTimeoutMs as number })).rejects.toThrow(new TypeError(
        'The source read time limit must be a whole number of milliseconds above 0 and at most 2147483647.'));
      expect(startRead).not.toHaveBeenCalled();
      expectReleased(session);
    });
  });

  it('refuses an unconfirmed source before reading it', async () => {
    const session = createCoachSourceSession(alex);
    const readSource = vi.fn(async () => evidence);
    await expect(run(session, { readSource })).rejects.toBeInstanceOf(CoachSourceError);
    expect(readSource).not.toHaveBeenCalled();
    expectReleased(session);
  });
});
