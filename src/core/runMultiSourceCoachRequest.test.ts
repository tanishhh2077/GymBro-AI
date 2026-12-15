import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DuplicateLinkError, type ConfirmedDuplicateLink } from './coachActivityDedup';
import {
  CoachSourceError, createCoachSourceSession, SourceReadAborted,
  type CoachSource, type CoachSourceSession, type LibraryIdentity,
} from './coachSourceSession';
import { buildModelInput, type AvailabilityGap, type ModelInputRequest, type PreparedRecord } from './modelInput';
import {
  MODEL_RESPONSE_FORMAT, requestCoachResponse, type CoachModel, type CoachModelRequest,
} from './modelResponse';
import { SourceReadTimeoutError, type SourceEvidence } from './runBoundCoachRequest';
import {
  runMultiSourceCoachRequest, type MultiSourceCoachRequest, type SourceToRead,
} from './runMultiSourceCoachRequest';

// Synthetic identities, records and model replies only; no real accounts, providers or health data.
const guest: LibraryIdentity = { kind: 'guest' };
const alex: LibraryIdentity = { kind: 'account', namespace: 'demo.supabase.co', accountId: '11111111-1111-4111-8111-111111111111' };
const sam: LibraryIdentity = { kind: 'account', namespace: 'demo.supabase.co', accountId: '22222222-2222-4222-8222-222222222222' };
const health: CoachSource = { kind: 'device-health', store: 'apple-health' };
const vega: CoachSource = { kind: 'external-account', provider: 'vega', accountId: 'vega-demo-7' };
const otherVega: CoachSource = { kind: 'external-account', provider: 'vega', accountId: 'vega-demo-8' };

const hour = 60 * 60 * 1000;
const dayStart = Date.UTC(2025, 11, 7, 6);
const range = { start: dayStart, end: dayStart + 24 * hour };
const sleepRecord: PreparedRecord = {
  id: 'sleep-1', domain: 'sleep', label: 'Asleep', status: 'recorded', note: null,
  measurements: [{ name: 'duration', value: 330, unit: 'min' }],
  source: { origin: 'Synthetic watch', relay: 'Apple Health', sourceRecordId: 'syn-1' },
  time: { precision: 'interval', start: dayStart + hour, end: dayStart + 6.5 * hour, timeZone: 'America/Chicago' },
};
const runRecord: PreparedRecord = {
  id: 'run-1', domain: 'exercise', label: 'Run', status: 'recorded', note: null,
  measurements: [{ name: 'distance', value: 8.2, unit: 'km' }],
  source: { origin: 'Synthetic watch file', relay: 'Vega', sourceRecordId: 'vega-activity-1' },
  time: { precision: 'interval', start: dayStart + 9 * hour, end: dayStart + 10 * hour, timeZone: 'America/Chicago' },
};
const healthGap: AvailabilityGap = { id: 'gap-hr', domain: 'heart', reason: 'permission-denied', detail: null,
  source: { origin: null, relay: 'Apple Health' }, start: range.start, end: range.end };
const vegaGap: AvailabilityGap = { id: 'gap-vega-hr', domain: 'heart', reason: 'not-recorded', detail: null,
  source: { origin: null, relay: 'Vega' }, start: range.start, end: range.end };
const healthEvidence: SourceEvidence = { records: [sleepRecord], gaps: [healthGap] };
const vegaEvidence: SourceEvidence = { records: [runRecord], gaps: [vegaGap] };
// The same synthetic run as it reaches Apple Health from the watch, next to the Vega copy.
const healthRunCopy: PreparedRecord = {
  id: 'hk-run-1', domain: 'exercise', label: 'Run', status: 'recorded', note: null,
  measurements: [{ name: 'distance', value: 8.2, unit: 'km' }, { name: 'duration', value: 60, unit: 'min' }],
  source: { origin: 'Synthetic watch', relay: 'Apple Health', sourceRecordId: 'syn-run-1' },
  time: { ...runRecord.time },
};
const healthWithRun: SourceEvidence = { records: [sleepRecord, healthRunCopy], gaps: [healthGap] };
const runLink: ConfirmedDuplicateLink = { recordIds: ['run-1', 'hk-run-1'], confirmedBy: 'athlete' };
const question = { question: 'Should I keep my run after last night?', range };
const requestId = 'req-multi-1';

function replyTo(request: CoachModelRequest) {
  return { format: MODEL_RESPONSE_FORMAT, version: 1, requestId: request.requestId, status: 'answer',
    statements: request.input.evidence.map(item => ({ kind: 'observation', ref: item.ref, measurement: item.measurements[0].name })) };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((done, fail) => { resolve = done; reject = fail; });
  return { promise, resolve, reject };
}

/** A source reader that records its signal and answers only when the test says so. */
function pendingReader() {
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

function confirmed(library: LibraryIdentity, sources: CoachSource[] = [health, vega]) {
  const session = createCoachSourceSession(library);
  for (const source of sources) session.confirm({ source, library });
  return session;
}

function both(healthReader: SourceToRead['readSource'], vegaReader: SourceToRead['readSource']): SourceToRead[] {
  return [{ source: health, readSource: healthReader }, { source: vega, readSource: vegaReader }];
}

function run(session: CoachSourceSession, overrides: Partial<MultiSourceCoachRequest> = {}) {
  return runMultiSourceCoachRequest({
    session, sources: both(async () => healthEvidence, async () => vegaEvidence), question,
    model: async request => replyTo(request), requestId, ...overrides,
  });
}

function reasonOf(signal: AbortSignal) {
  expect(signal.aborted).toBe(true);
  expect(signal.reason).toBeInstanceOf(SourceReadAborted);
  return (signal.reason as SourceReadAborted).reason;
}

// Watches every abort listener added during a test, on any signal: the caller's, each read's
// and the run's own. A listener counts as released when it was removed or its signal already
// fired, since an abort event never fires twice. The spy sits on AbortSignal itself because the
// test environment's AbortSignal does not inherit from its global EventTarget, and it skips the
// test runner's own per-test signal.
let listenersReleased: () => number;
function trackListeners(runnerSignal: AbortSignal) {
  const add = vi.spyOn(AbortSignal.prototype, 'addEventListener');
  const remove = vi.spyOn(AbortSignal.prototype, 'removeEventListener');
  return () => {
    let checked = 0;
    add.mock.calls.forEach(([type, listener], i) => {
      const target = add.mock.contexts[i] as AbortSignal;
      if (target === runnerSignal) return;
      checked++;
      const removed = remove.mock.calls.some(([removedType, removedListener], j) =>
        remove.mock.contexts[j] === target && removedType === type && removedListener === listener);
      expect(removed || target.aborted, `abort listener ${i + 1} is still attached`).toBe(true);
    });
    return checked;
  };
}

function expectReleased(session: CoachSourceSession) {
  expect(session.pendingReads()).toBe(0);
  expect(vi.getTimerCount()).toBe(0);
  return listenersReleased();
}

beforeEach(({ signal }) => {
  vi.useFakeTimers();
  listenersReleased = trackListeners(signal);
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('runMultiSourceCoachRequest', () => {
  it('reads both confirmed sources at once, asks the model once and delivers one result tagged with both', async () => {
    const session = confirmed(alex);
    const caller = new AbortController();
    const healthReader = pendingReader();
    const vegaReader = pendingReader();
    const model = pendingModel();
    const pending = run(session, { signal: caller.signal, sources: both(healthReader.readSource, vegaReader.readSource), model: model.model });

    // Both readers run before either answers, and both reads stay open on the session.
    const [healthSignal, vegaSignal] = await Promise.all([healthReader.started, vegaReader.started]);
    expect(healthSignal).not.toBe(vegaSignal);
    expect(session.pendingReads()).toBe(2);
    vegaReader.answer.resolve(vegaEvidence);
    healthReader.answer.resolve(healthEvidence);

    const { request, signal: modelSignal } = await model.started;
    expect(session.pendingReads()).toBe(2);
    expect(model.model).toHaveBeenCalledTimes(1);
    expect(request.input.evidence.map(item => item.recordId)).toEqual(['sleep-1', 'run-1']);
    expect(request.input.gaps.map(gap => gap.gapId).sort()).toEqual(['gap-hr', 'gap-vega-hr']);
    model.answer.resolve(replyTo(request));

    const outcome = await pending;
    expect(outcome).toMatchObject({ status: 'delivered', library: alex, sources: [health, vega] });
    expect(outcome.status === 'delivered' && outcome.value).toMatchObject({
      status: 'accepted', requestId,
      statements: [
        { kind: 'observation', ref: 'E1', measurement: { name: 'duration', value: 330, unit: 'min' } },
        { kind: 'observation', ref: 'E2', measurement: { name: 'distance', value: 8.2, unit: 'km' } },
      ],
    });
    expect([healthSignal.aborted, vegaSignal.aborted, modelSignal.aborted]).toEqual([false, false, false]);
    expect(session.isConfirmed(health)).toBe(true);
    expect(session.isConfirmed(vega)).toBe(true);
    // The caller's signal and both read signals carried listeners, and every one was removed.
    expect(expectReleased(session)).toBeGreaterThanOrEqual(3);
  });

  it('starts a read for every source on the session before calling any reader', async () => {
    const session = confirmed(alex);
    const order: string[] = [];
    const startRead = session.startRead;
    vi.spyOn(session, 'startRead').mockImplementation(source => {
      order.push(`start ${source.kind}`);
      return startRead(source);
    });
    const outcome = await run(session, { sources: both(
      async () => { order.push('read device-health'); return healthEvidence; },
      async () => { order.push('read external-account'); return vegaEvidence; },
    ) });

    expect(order).toEqual(['start device-health', 'start external-account', 'read device-health', 'read external-account']);
    expect(outcome.status).toBe('delivered');
    expectReleased(session);
  });

  it.each([
    ['Vega is not confirmed', () => confirmed(alex, [health])],
    ['Apple Health is not confirmed', () => confirmed(alex, [vega])],
    ['Vega was confirmed only for the previous library', () => {
      const session = confirmed(alex);
      session.switchLibrary(sam);
      session.confirm({ source: health, library: sam });
      return session;
    }],
  ])('reads nothing when %s', async (_, open) => {
    const session = open();
    const confirmedBefore = [session.isConfirmed(health), session.isConfirmed(vega)];
    const healthReader = vi.fn(async () => healthEvidence);
    const vegaReader = vi.fn(async () => vegaEvidence);
    const model = vi.fn<CoachModel>();

    const thrown: unknown = await run(session, { sources: both(healthReader, vegaReader), model }).catch(error => error);
    expect(thrown).toBeInstanceOf(CoachSourceError);
    expect((thrown as CoachSourceError).reason).toBe('not-confirmed');
    expect(healthReader).not.toHaveBeenCalled();
    expect(vegaReader).not.toHaveBeenCalled();
    expect(model).not.toHaveBeenCalled();
    expect([session.isConfirmed(health), session.isConfirmed(vega)]).toEqual(confirmedBefore);
    expectReleased(session);
  });

  it.each([
    ['Apple Health', health, 0],
    ['Vega', vega, 1],
  ])('cancels the whole request when %s is disconnected while both readers are pending', async (_, revoked, index) => {
    const session = confirmed(alex);
    const readers = [pendingReader(), pendingReader()];
    const model = vi.fn<CoachModel>();
    const pending = run(session, { sources: both(readers[0].readSource, readers[1].readSource), model });
    const signals = await Promise.all(readers.map(reader => reader.started));

    expect(session.disconnect(revoked)).toBe(true);
    expect(reasonOf(signals[index])).toBe('disconnected');
    expect(reasonOf(signals[1 - index])).toBe('cancelled');
    // Neither reader honours its signal; the run still ends at once with the cause of the stop.
    expect(await pending).toEqual({ status: 'discarded', reason: 'disconnected' });
    readers[0].answer.resolve(healthEvidence);
    readers[1].answer.resolve(vegaEvidence);
    await vi.runAllTimersAsync();

    expect(model).not.toHaveBeenCalled();
    expect(session.isConfirmed(revoked)).toBe(false);
    expect(session.isConfirmed(index === 0 ? vega : health)).toBe(true);
    expectReleased(session);
  });

  it('keeps a finished read open, so disconnecting its source still cancels the request', async () => {
    const session = confirmed(alex);
    const healthReader = pendingReader();
    let vegaSignal: AbortSignal | undefined;
    const model = vi.fn<CoachModel>();
    const pending = run(session, { model, sources: both(healthReader.readSource, async signal => { vegaSignal = signal; return vegaEvidence; }) });
    const healthSignal = await healthReader.started;
    // Lets the Vega reader finish while staying well inside the read time limit.
    await vi.advanceTimersByTimeAsync(1_000);
    expect(vegaSignal?.aborted).toBe(false);
    expect(session.pendingReads()).toBe(2);

    session.disconnect(vega);
    expect(reasonOf(vegaSignal!)).toBe('disconnected');
    expect(reasonOf(healthSignal)).toBe('cancelled');
    expect(await pending).toEqual({ status: 'discarded', reason: 'disconnected' });
    healthReader.answer.resolve(healthEvidence);
    await vi.runAllTimersAsync();
    expect(model).not.toHaveBeenCalled();
    expectReleased(session);
  });

  it.each([
    ['Apple Health', health],
    ['Vega', vega],
  ])('aborts the model call and discards its late reply when %s is disconnected', async (_, revoked) => {
    const session = confirmed(alex);
    const model = pendingModel();
    const pending = run(session, { model: model.model, timeoutMs: 5_000 });
    const { request, signal: modelSignal } = await model.started;
    expect(vi.getTimerCount()).toBe(1);

    session.disconnect(revoked);
    expect(modelSignal.aborted).toBe(true);
    const outcome = await pending;
    model.answer.resolve(replyTo(request));

    expect(outcome).toEqual({ status: 'discarded', reason: 'disconnected' });
    expectReleased(session);
  });

  it('discards late reads after a library switch, even when the athlete returns and confirms both again', async () => {
    const session = confirmed(guest);
    const readers = [pendingReader(), pendingReader()];
    const model = vi.fn<CoachModel>();
    const pending = run(session, { sources: both(readers[0].readSource, readers[1].readSource), model });
    const signals = await Promise.all(readers.map(reader => reader.started));

    session.switchLibrary(alex);
    expect(signals.map(reasonOf)).toEqual(['library-changed', 'library-changed']);
    session.switchLibrary(guest);
    session.confirm({ source: health, library: guest });
    session.confirm({ source: vega, library: guest });
    readers[0].answer.resolve(healthEvidence);
    readers[1].answer.resolve(vegaEvidence);

    expect(await pending).toEqual({ status: 'discarded', reason: 'library-changed' });
    expect(model).not.toHaveBeenCalled();
    expectReleased(session);
  });

  it('discards a late model reply after a library switch and lets a fresh request deliver', async () => {
    const session = confirmed(guest);
    const model = pendingModel();
    const pending = run(session, { model: model.model });
    const { request, signal: modelSignal } = await model.started;

    session.switchLibrary(alex);
    session.switchLibrary(guest);
    session.confirm({ source: health, library: guest });
    session.confirm({ source: vega, library: guest });
    expect(modelSignal.aborted).toBe(true);
    model.answer.resolve(replyTo(request));
    expect(await pending).toEqual({ status: 'discarded', reason: 'library-changed' });
    expectReleased(session);

    const fresh = await run(session);
    expect(fresh).toMatchObject({ status: 'delivered', library: guest, sources: [health, vega], value: { status: 'accepted', requestId } });
    expectReleased(session);
  });

  it('discards the request on sign-out during the model call', async () => {
    const session = confirmed(alex);
    const model = pendingModel();
    const pending = run(session, { model: model.model });
    const { signal: modelSignal } = await model.started;

    session.signOut();
    expect(modelSignal.aborted).toBe(true);
    expect(await pending).toEqual({ status: 'discarded', reason: 'signed-out' });
    expectReleased(session);
  });

  it('discards the request when the session closes during the reads', async () => {
    const session = confirmed(alex);
    const readers = [pendingReader(), pendingReader()];
    const pending = run(session, { sources: both(readers[0].readSource, readers[1].readSource) });
    const signals = await Promise.all(readers.map(reader => reader.started));

    session.close();
    expect(signals.map(reasonOf)).toEqual(['session-closed', 'session-closed']);
    expect(await pending).toEqual({ status: 'discarded', reason: 'session-closed' });
    expectReleased(session);
  });

  it('passes caller cancellation to both readers and keeps both confirmations', async () => {
    const session = confirmed(alex);
    const caller = new AbortController();
    const readers = [pendingReader(), pendingReader()];
    const pending = run(session, { signal: caller.signal, sources: both(readers[0].readSource, readers[1].readSource) });
    const signals = await Promise.all(readers.map(reader => reader.started));

    caller.abort();
    expect(signals.map(reasonOf)).toEqual(['cancelled', 'cancelled']);
    expect(await pending).toEqual({ status: 'discarded', reason: 'cancelled' });
    expect(session.isConfirmed(health) && session.isConfirmed(vega)).toBe(true);
    expectReleased(session);
  });

  it('passes caller cancellation to the model call', async () => {
    const session = confirmed(alex);
    const caller = new AbortController();
    const model = pendingModel();
    const pending = run(session, { model: model.model, signal: caller.signal });
    const { signal: modelSignal } = await model.started;

    caller.abort();
    expect(modelSignal.aborted).toBe(true);
    expect(await pending).toEqual({ status: 'discarded', reason: 'cancelled' });
    expectReleased(session);
  });

  it('calls no reader when the caller has already cancelled', async () => {
    const session = confirmed(alex);
    const caller = new AbortController();
    caller.abort();
    const healthReader = vi.fn(async () => healthEvidence);
    const vegaReader = vi.fn(async () => vegaEvidence);

    expect(await run(session, { signal: caller.signal, sources: both(healthReader, vegaReader) }))
      .toEqual({ status: 'discarded', reason: 'cancelled' });
    expect(healthReader).not.toHaveBeenCalled();
    expect(vegaReader).not.toHaveBeenCalled();
    expectReleased(session);
  });

  it('does not call a reader whose source was disconnected while an earlier reader started', async () => {
    const session = confirmed(alex);
    const vegaReader = vi.fn(async () => vegaEvidence);
    const outcome = await run(session, { sources: both(
      () => { session.disconnect(vega); return new Promise<SourceEvidence>(() => {}); },
      vegaReader,
    ) });

    expect(outcome).toEqual({ status: 'discarded', reason: 'disconnected' });
    expect(vegaReader).not.toHaveBeenCalled();
    expectReleased(session);
  });

  it('rethrows a current reader failure after stopping the other read', async () => {
    const session = confirmed(alex);
    const failure = new Error('Synthetic Vega failure');
    const healthReader = pendingReader();
    const model = vi.fn<CoachModel>();
    const pending = run(session, { model, sources: both(healthReader.readSource, async () => { throw failure; }) });
    const healthSignal = await healthReader.started;

    await expect(pending).rejects.toBe(failure);
    expect(reasonOf(healthSignal)).toBe('cancelled');
    healthReader.answer.resolve(healthEvidence);
    await vi.runAllTimersAsync();
    expect(model).not.toHaveBeenCalled();
    expect(session.isConfirmed(health) && session.isConfirmed(vega)).toBe(true);
    expectReleased(session);
  });

  it.each([
    ['the first', 0, new Error('Synthetic reader failure')],
    ['a middle', 1, new Error('Synthetic reader failure')],
    // A falsy thrown value must stop the later readers too, so the kept failure cannot be a bare truthiness check.
    ['a middle (throwing undefined)', 1, undefined],
  ])('calls no later reader when %s reader throws before returning a promise, and releases every read', async (_, failing, failure) => {
    const listed = [health, vega, otherVega];
    const session = confirmed(alex, listed);
    const readers = listed.map(() => pendingReader());
    readers[failing].readSource.mockImplementation(() => { throw failure; });
    const model = vi.fn<CoachModel>();

    await expect(run(session, { model, sources: listed.map((source, index) => ({ source, readSource: readers[index].readSource })) }))
      .rejects.toBe(failure);
    expect(readers.map(reader => reader.readSource.mock.calls.length)).toEqual(listed.map((__, index) => index <= failing ? 1 : 0));
    // A reader that started before the failure is stopped as after any other reader failure.
    for (const reader of readers.slice(0, failing)) expect(reasonOf(reader.readSource.mock.calls[0][0])).toBe('cancelled');
    await vi.runAllTimersAsync();
    expect(model).not.toHaveBeenCalled();
    expect(listed.every(source => session.isConfirmed(source))).toBe(true);
    expectReleased(session);
  });

  it('treats a reader that rejects after a library switch as discarded', async () => {
    const session = confirmed(alex);
    const readers = [pendingReader(), pendingReader()];
    const pending = run(session, { sources: both(readers[0].readSource, readers[1].readSource) });
    const signals = await Promise.all(readers.map(reader => reader.started));

    session.switchLibrary(sam);
    readers[1].answer.reject(signals[1].reason);
    readers[0].answer.reject(new Error('Synthetic late failure'));
    expect(await pending).toEqual({ status: 'discarded', reason: 'library-changed' });
    await vi.runAllTimersAsync();
    expectReleased(session);
  });

  it.each([
    ['Apple Health returns nothing', null, vegaEvidence],
    ['Apple Health omits its gaps list', { records: [sleepRecord] }, vegaEvidence],
    ['Vega omits its records list', healthEvidence, { gaps: [vegaGap] }],
    ['Vega returns a list', healthEvidence, [runRecord]],
  ])('refuses evidence when %s instead of treating it as complete', async (_, healthResult, vegaResult) => {
    const session = confirmed(alex);
    const model = vi.fn<CoachModel>();
    const pending = run(session, { model, sources: both(
      async () => healthResult as unknown as SourceEvidence,
      async () => vegaResult as unknown as SourceEvidence,
    ) });

    await expect(pending).rejects.toBeInstanceOf(TypeError);
    expect(model).not.toHaveBeenCalled();
    expectReleased(session);
  });

  it('checks the merged evidence as one model input, so a record id used by both sources is refused', async () => {
    const session = confirmed(alex);
    const model = vi.fn<CoachModel>();
    const clash: SourceEvidence = { records: [{ ...runRecord, id: 'sleep-1' }], gaps: [] };

    await expect(run(session, { model, sources: both(async () => healthEvidence, async () => clash) }))
      .rejects.toMatchObject({ name: 'ModelInputError', reason: 'duplicate-id' });
    expect(model).not.toHaveBeenCalled();
    expectReleased(session);
  });

  it('sends a run read from both sources once when the athlete confirmed the two copies are one session', async () => {
    const session = confirmed(alex);
    const model = vi.fn<CoachModel>(async request => replyTo(request));
    const outcome = await run(session, { model, confirmedDuplicates: [runLink],
      sources: both(async () => healthWithRun, async () => vegaEvidence) });

    expect(model).toHaveBeenCalledTimes(1);
    const { evidence } = model.mock.calls[0][0].input;
    expect(evidence.map(item => item.recordId)).toEqual(['sleep-1', 'hk-run-1']);
    expect(evidence[1].measurements).toEqual([
      { name: 'distance', value: 8.2, unit: 'km' }, { name: 'duration', value: 60, unit: 'min' },
    ]);
    expect(outcome).toMatchObject({ status: 'delivered', sources: [health, vega], activityConflicts: [] });
    // Both copies keep their own source for the evidence panel, primary first.
    expect(outcome.status === 'delivered' && outcome.activityMerges.get('hk-run-1')?.members.map(member =>
      [member.recordId, member.source.relay])).toEqual([['hk-run-1', 'Apple Health'], ['run-1', 'Vega']]);
    expectReleased(session);
  });

  it('keeps look-alike records from the two sources separate when no link is confirmed', async () => {
    const session = confirmed(alex);
    const model = vi.fn<CoachModel>(async request => replyTo(request));
    const outcome = await run(session, { model, sources: both(async () => healthWithRun, async () => vegaEvidence) });

    expect(model.mock.calls[0][0].input.evidence.map(item => item.recordId)).toEqual(['sleep-1', 'hk-run-1', 'run-1']);
    expect(outcome).toMatchObject({ status: 'delivered', activityConflicts: [] });
    expect(outcome.status === 'delivered' && outcome.activityMerges.size).toBe(0);
    expectReleased(session);
  });

  it('leaves out and reports a distance the two linked copies disagree on', async () => {
    const session = confirmed(alex);
    const model = vi.fn<CoachModel>(async request => replyTo(request));
    const longer: PreparedRecord = { ...healthRunCopy, measurements: [
      { name: 'distance', value: 8.3, unit: 'km' }, { name: 'duration', value: 60, unit: 'min' },
    ] };
    const outcome = await run(session, { model, confirmedDuplicates: [runLink], sources: both(
      async () => ({ ...healthWithRun, records: [sleepRecord, longer] }), async () => vegaEvidence,
    ) });

    const run1 = model.mock.calls[0][0].input.evidence.find(item => item.recordId === 'hk-run-1');
    expect(run1?.measurements).toEqual([{ name: 'duration', value: 60, unit: 'min' }]);
    expect(outcome).toMatchObject({ status: 'delivered', activityConflicts: [{
      kind: 'measurement', mergedRecordId: 'hk-run-1', name: 'distance',
      reported: [{ recordId: 'hk-run-1', value: 8.3, unit: 'km' }, { recordId: 'run-1', value: 8.2, unit: 'km' }],
    }] });
    expectReleased(session);
  });

  it.each([
    ['a link the athlete did not confirm', [{ ...runLink, confirmedBy: 'device' }], 'unconfirmed-link'],
    ['a link without a record list', [{ confirmedBy: 'athlete' }], 'invalid-link'],
    ['links that are not a list', { links: [runLink] }, 'invalid-link'],
  ])('refuses %s before starting any read', async (_, links, reason) => {
    const session = confirmed(alex);
    const startRead = vi.spyOn(session, 'startRead');

    const thrown: unknown = await run(session, { confirmedDuplicates: links as unknown as ConfirmedDuplicateLink[] })
      .catch(error => error);
    expect(thrown).toBeInstanceOf(DuplicateLinkError);
    expect((thrown as DuplicateLinkError).reason).toBe(reason);
    expect(startRead).not.toHaveBeenCalled();
    expectReleased(session);
  });

  it('rethrows a link naming a record no source returned, without calling the model', async () => {
    const session = confirmed(alex);
    const model = vi.fn<CoachModel>();

    await expect(run(session, { model, confirmedDuplicates: [runLink] }))
      .rejects.toMatchObject({ name: 'DuplicateLinkError', reason: 'unknown-record', recordId: 'hk-run-1' });
    expect(model).not.toHaveBeenCalled();
    expect(session.isConfirmed(health) && session.isConfirmed(vega)).toBe(true);
    expectReleased(session);
  });

  it('never returns a result when a source goes stale between the two deliveries', async () => {
    const session = confirmed(alex);
    const deliver = session.deliver;
    const settled: string[] = [];
    // The worst interleaving: the first read is already delivered when the second binding goes stale.
    vi.spyOn(session, 'deliver').mockImplementation(((read, value) => {
      if (settled.length === 1) session.disconnect(read.source);
      const outcome = deliver(read, value);
      settled.push(`${read.source.kind} ${outcome.status}`);
      return outcome;
    }) as typeof deliver);

    const outcome = await run(session);
    expect(settled).toEqual(['device-health delivered', 'external-account discarded']);
    expect(outcome).toEqual({ status: 'discarded', reason: 'disconnected' });
    expectReleased(session);
  });

  it('delivers the timed-out fallback for a current request and clears its timer', async () => {
    const session = confirmed(alex);
    const model = pendingModel();
    const pending = run(session, { model: model.model, timeoutMs: 1_000 });
    const { signal: modelSignal } = await model.started;

    await vi.advanceTimersByTimeAsync(1_000);
    expect(modelSignal.aborted).toBe(true);
    expect(await pending).toMatchObject({ status: 'delivered', library: alex, sources: [health, vega],
      value: { status: 'fallback', reason: 'timed-out' } });
    expectReleased(session);
  });

  it('delivers the no-evidence fallback with both sources\' gaps when neither source has records', async () => {
    const session = confirmed(alex);
    const model = vi.fn<CoachModel>();
    const outcome = await run(session, { model, sources: both(
      async () => ({ records: [], gaps: [healthGap] }),
      async () => ({ records: [], gaps: [vegaGap] }),
    ) });

    expect(outcome).toMatchObject({ status: 'delivered', value: { status: 'fallback', reason: 'no-evidence' } });
    expect(outcome.status === 'delivered' && outcome.value.status === 'fallback'
      && outcome.value.gaps.map(gap => gap.gapId).sort()).toEqual(['gap-hr', 'gap-vega-hr']);
    expect(model).not.toHaveBeenCalled();
    expectReleased(session);
  });

  it.each([
    ['an empty request identifier', { requestId: '' }],
    ['a zero timeout', { timeoutMs: 0 }],
    ['a timeout that is not whole', { timeoutMs: 1.5 }],
  ])('refuses %s with the model call\'s own error before starting any read', async (_, overrides) => {
    const session = confirmed(alex);
    const startRead = vi.spyOn(session, 'startRead');
    const model = vi.fn<CoachModel>();
    const input = buildModelInput(question, healthEvidence.records, healthEvidence.gaps);
    const expected: unknown = await requestCoachResponse(input, model, { requestId, ...overrides }).catch(error => error);
    expect(expected).toBeInstanceOf(TypeError);

    const thrown: unknown = await run(session, { model, ...overrides }).catch(error => error);
    expect(thrown).toBeInstanceOf(TypeError);
    expect((thrown as Error).message).toBe((expected as Error).message);
    expect(startRead).not.toHaveBeenCalled();
    expectReleased(session);
  });

  it.each([
    ['a blank question', { ...question, question: '   ' }],
    ['a range that ends before it starts', { ...question, range: { start: range.end, end: range.start } }],
    ['a missing request', null as unknown as ModelInputRequest],
  ])('refuses %s with the model input error before starting any read', async (_, bad) => {
    const session = confirmed(alex);
    const startRead = vi.spyOn(session, 'startRead');

    await expect(run(session, { question: bad, requestId: '' }))
      .rejects.toMatchObject({ name: 'ModelInputError', reason: 'invalid-request' });
    expect(startRead).not.toHaveBeenCalled();
    expectReleased(session);
  });

  it('throws an invalid request before refusing an unconfirmed source', async () => {
    const session = createCoachSourceSession(alex);
    await expect(run(session, { requestId: '' })).rejects.toBeInstanceOf(TypeError);
    expectReleased(session);
  });

  it.each([
    ['a caller signal that is not an abort signal', { signal: {} as AbortSignal }],
    ['a caller signal that cannot remove its listener', { signal: { aborted: false, addEventListener: () => {} } as unknown as AbortSignal }],
    ['a caller signal without an aborted flag',
      { signal: { addEventListener: () => {}, removeEventListener: () => {} } as unknown as AbortSignal }],
    ['a missing source list', { sources: undefined as unknown as SourceToRead[] }],
    ['an empty source list', { sources: [] }],
    ['a source without a reader', { sources: [{ source: health }] as unknown as SourceToRead[] }],
    ['a missing source entry', { sources: [null] as unknown as SourceToRead[] }],
  ])('refuses %s before starting any read', async (_, overrides) => {
    const session = confirmed(alex);
    const startRead = vi.spyOn(session, 'startRead');

    await expect(run(session, overrides)).rejects.toBeInstanceOf(TypeError);
    expect(startRead).not.toHaveBeenCalled();
    expectReleased(session);
  });

  it('refuses an empty source list with its own message before starting any read', async () => {
    const session = confirmed(alex);
    const startRead = vi.spyOn(session, 'startRead');

    await expect(run(session, { sources: [] })).rejects.toThrow(new TypeError(
      'A coach request needs at least one confirmed source. Ask the athlete to confirm a source first.'));
    expect(startRead).not.toHaveBeenCalled();
    expectReleased(session);
  });

  it('reads exactly one confirmed source and delivers the result tagged with that source alone', async () => {
    const session = confirmed(alex, [vega]);
    const model = vi.fn<CoachModel>(async request => replyTo(request));
    const outcome = await run(session, { model, sources: [{ source: vega, readSource: async () => vegaEvidence }] });

    expect(model.mock.calls[0][0].input.evidence.map(item => item.recordId)).toEqual(['run-1']);
    expect(model.mock.calls[0][0].input.gaps.map(gap => gap.gapId)).toEqual(['gap-vega-hr']);
    expect(outcome).toMatchObject({ status: 'delivered', library: alex, sources: [vega],
      value: { status: 'accepted', requestId }, activityConflicts: [] });
    expectReleased(session);
  });

  it('discards a one-source request when that source is disconnected, without calling the model', async () => {
    const session = confirmed(alex, [health]);
    const reader = pendingReader();
    const model = vi.fn<CoachModel>();
    const pending = run(session, { model, sources: [{ source: health, readSource: reader.readSource }] });
    const signal = await reader.started;

    session.disconnect(health);
    expect(reasonOf(signal)).toBe('disconnected');
    expect(await pending).toEqual({ status: 'discarded', reason: 'disconnected' });
    reader.answer.resolve(healthEvidence);
    await vi.runAllTimersAsync();
    expect(model).not.toHaveBeenCalled();
    expectReleased(session);
  });

  it('discards at once when the only reader disconnects its own source and never answers', async () => {
    const session = confirmed(alex, [health]);
    const model = vi.fn<CoachModel>();
    let outcome: unknown;
    // The read is already stopped when the runner starts waiting on it, so waiting must end without an answer.
    void run(session, { model, sources: [{ source: health,
      readSource: () => { session.disconnect(health); return new Promise<SourceEvidence>(() => {}); } }] })
      .then(value => { outcome = value; });
    await vi.advanceTimersByTimeAsync(0);

    expect(outcome).toEqual({ status: 'discarded', reason: 'disconnected' });
    expect(model).not.toHaveBeenCalled();
    expectReleased(session);
  });

  it('applies a confirmed link between two copies that one source returned', async () => {
    const session = confirmed(alex, [health]);
    const model = vi.fn<CoachModel>(async request => replyTo(request));
    // The phone's health store can hold the watch's copy and a phone-app copy of one run.
    const phoneCopy: PreparedRecord = { ...runRecord, id: 'hk-run-2',
      source: { origin: 'Synthetic phone app', relay: 'Apple Health', sourceRecordId: 'syn-run-2' } };
    const outcome = await run(session, { model,
      confirmedDuplicates: [{ recordIds: ['hk-run-1', 'hk-run-2'], confirmedBy: 'athlete' }],
      sources: [{ source: health, readSource: async () => ({ ...healthWithRun, records: [...healthWithRun.records, phoneCopy] }) }] });

    expect(model.mock.calls[0][0].input.evidence.map(item => item.recordId)).toEqual(['sleep-1', 'hk-run-1']);
    expect(outcome).toMatchObject({ status: 'delivered', sources: [health] });
    expectReleased(session);
  });

  describe('read time limit', () => {
    it('stops every read, calls no model and names only the source that did not answer', async () => {
      const session = confirmed(alex);
      const caller = new AbortController();
      const readers = [pendingReader(), pendingReader()];
      const model = vi.fn<CoachModel>();
      const failure = run(session, { model, signal: caller.signal, readTimeoutMs: 5_000,
        sources: both(readers[0].readSource, readers[1].readSource) }).catch(error => error);
      const signals = await Promise.all(readers.map(reader => reader.started));
      readers[0].answer.resolve(healthEvidence);

      await vi.advanceTimersByTimeAsync(4_999);
      expect(signals.map(signal => signal.aborted)).toEqual([false, false]);
      await vi.advanceTimersByTimeAsync(1);
      const thrown = await failure;
      expect(thrown).toBeInstanceOf(SourceReadTimeoutError);
      expect(thrown).toMatchObject({ sources: [vega], timeoutMs: 5_000 });
      expect((thrown as Error).message).toMatch(/^the vega account did not answer within 5 seconds/i);
      // Both reads were stopped through the session's own cancellation; no partial evidence is sent.
      expect(signals.map(reasonOf)).toEqual(['cancelled', 'cancelled']);

      readers[1].answer.resolve(vegaEvidence);
      await vi.runAllTimersAsync();
      expect(model).not.toHaveBeenCalled();
      expect(session.isConfirmed(health) && session.isConfirmed(vega)).toBe(true);
      expect(expectReleased(session)).toBeGreaterThanOrEqual(3);
    });

    it('names every source when none answers, in the order they were listed', async () => {
      const session = confirmed(alex);
      const readers = [pendingReader(), pendingReader()];
      const failure = run(session, { readTimeoutMs: 1_000,
        sources: both(readers[0].readSource, readers[1].readSource) }).catch(error => error);
      await Promise.all(readers.map(reader => reader.started));

      await vi.advanceTimersByTimeAsync(1_000);
      const thrown = await failure;
      expect(thrown).toMatchObject({ name: 'SourceReadTimeoutError', sources: [health, vega] });
      expect((thrown as Error).message).toMatch(/^Apple Health and the vega account did not answer within 1 second,/);
      expectReleased(session);
    });

    it('waits 30 seconds by default', async () => {
      const session = confirmed(alex);
      const reader = pendingReader();
      const failure = run(session, { sources: both(async () => healthEvidence, reader.readSource) }).catch(error => error);
      await reader.started;

      await vi.advanceTimersByTimeAsync(29_999);
      expect(session.pendingReads()).toBe(2);
      await vi.advanceTimersByTimeAsync(1);
      expect(await failure).toMatchObject({ name: 'SourceReadTimeoutError', sources: [vega], timeoutMs: 30_000 });
      expectReleased(session);
    });

    it('does not limit the model call once every source has answered', async () => {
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

    it('keeps a disconnect that comes first and clears the limit at once', async () => {
      const session = confirmed(alex);
      const readers = [pendingReader(), pendingReader()];
      const pending = run(session, { readTimeoutMs: 5_000, sources: both(readers[0].readSource, readers[1].readSource) });
      await Promise.all(readers.map(reader => reader.started));

      await vi.advanceTimersByTimeAsync(1_000);
      session.disconnect(vega);
      expect(await pending).toEqual({ status: 'discarded', reason: 'disconnected' });
      expectReleased(session);
    });

    it('keeps a caller cancellation that comes first and clears the limit at once', async () => {
      const session = confirmed(alex);
      const caller = new AbortController();
      const readers = [pendingReader(), pendingReader()];
      const pending = run(session, { signal: caller.signal, readTimeoutMs: 5_000,
        sources: both(readers[0].readSource, readers[1].readSource) });
      await Promise.all(readers.map(reader => reader.started));

      caller.abort();
      expect(await pending).toEqual({ status: 'discarded', reason: 'cancelled' });
      expectReleased(session);
    });

    it('clears the limit when a reader fails', async () => {
      const session = confirmed(alex);
      const failure = new Error('Synthetic Vega failure');
      const reader = pendingReader();
      const pending = run(session, { readTimeoutMs: 5_000, sources: both(reader.readSource, async () => { throw failure; }) });

      await expect(pending).rejects.toBe(failure);
      expectReleased(session);
      reader.answer.resolve(healthEvidence);
    });

    it('applies the limit to a request with one source', async () => {
      const session = confirmed(alex, [health]);
      const reader = pendingReader();
      const failure = run(session, { readTimeoutMs: 2_000, sources: [{ source: health, readSource: reader.readSource }] })
        .catch(error => error);
      await reader.started;

      await vi.advanceTimersByTimeAsync(2_000);
      expect(await failure).toMatchObject({ name: 'SourceReadTimeoutError', sources: [health] });
      expectReleased(session);
    });

    it.each([
      ['zero', 0], ['a negative number', -1], ['not a number', Number.NaN], ['infinite', Number.POSITIVE_INFINITY],
      ['text', '5000'], ['longer than a timer can wait', 2 ** 31], ['not a whole number', 1.5],
    ])('refuses a limit that is %s before starting any read', async (_, readTimeoutMs) => {
      const session = confirmed(alex);
      const startRead = vi.spyOn(session, 'startRead');

      await expect(run(session, { readTimeoutMs: readTimeoutMs as number })).rejects.toThrow(new TypeError(
        'The source read time limit must be a whole number of milliseconds above 0 and at most 2147483647.'));
      expect(startRead).not.toHaveBeenCalled();
      expectReleased(session);
    });
  });

  it('refuses a source listed twice without calling either reader', async () => {
    const session = confirmed(alex);
    const healthReader = vi.fn(async () => healthEvidence);

    await expect(run(session, { sources: [
      { source: health, readSource: healthReader }, { source: { ...health }, readSource: healthReader },
    ] })).rejects.toBeInstanceOf(TypeError);
    expect(healthReader).not.toHaveBeenCalled();
    expect(session.isConfirmed(health)).toBe(true);
    expectReleased(session);
  });
});
