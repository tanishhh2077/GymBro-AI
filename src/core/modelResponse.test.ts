import { describe, expect, it, vi } from 'vitest';
import { buildModelInput, type AvailabilityGap, type ModelInput, type PreparedRecord } from './modelInput';
import {
  checkModelResponse, MODEL_RESPONSE_FORMAT, MODEL_RESPONSE_LIMITS as LIMITS, requestCoachResponse,
  type CoachModel, type CoachResult, type ResponseProblem,
} from './modelResponse';

// Synthetic weekend in Chicago (UTC-6): diary and lunch on Saturday, short sleep, a planned Sunday run.
const hour = 60 * 60 * 1000;
const satStart = Date.UTC(2025, 11, 6, 6);
const sunStart = satStart + 24 * hour;
const range = { start: satStart, end: sunStart + 24 * hour };
const zone = 'America/Chicago';

function record(overrides: Partial<PreparedRecord> & Pick<PreparedRecord, 'id'>): PreparedRecord {
  return {
    domain: 'nutrition', label: 'Entry', status: 'recorded', note: null, measurements: [],
    source: { origin: 'Synthetic diary', relay: null, sourceRecordId: null },
    time: { precision: 'day', date: '2025-12-06', start: satStart, end: sunStart, timeZone: zone },
    ...overrides,
  };
}

const drinks = ['Beer', 'Beer', 'Vodka', 'Tequila'].map((label, n) => record({ id: `drink-${n}`, label }));
const lunch = record({ id: 'lunch', label: 'Lunch', source: { origin: 'MyFitnessPal', relay: null, sourceRecordId: 'mfp-1' },
  time: { precision: 'instant', at: satStart + 18 * hour, timeZone: zone },
  measurements: [{ name: 'energy', value: 720, unit: 'kcal' }, { name: 'carbohydrate', value: 85, unit: 'g' }] });
const sleep = record({ id: 'sleep', domain: 'sleep', label: 'Asleep', source: { origin: 'Apple Watch', relay: 'Apple Health', sourceRecordId: 'hk-3' },
  time: { precision: 'interval', start: sunStart + 5 * hour, end: sunStart + 10.5 * hour, timeZone: zone },
  measurements: [{ name: 'duration', value: 330, unit: 'min' }] });
const plannedRun = record({ id: 'run-plan', domain: 'exercise', label: 'Hard run', status: 'planned',
  source: { origin: 'GymBro AI', relay: null, sourceRecordId: null },
  time: { precision: 'interval', start: sunStart + 15 * hour, end: sunStart + 16 * hour, timeZone: zone },
  measurements: [{ name: 'planned distance', value: 10, unit: 'km' }] });
const heartGap: AvailabilityGap = { id: 'gap-hr', domain: 'heart', reason: 'permission-denied', detail: null,
  source: { origin: null, relay: 'Apple Health' }, start: satStart, end: range.end };

const question = { question: 'Should I still do my hard run today?', range, targetRecordId: plannedRun.id };
const weekend = buildModelInput(question, [...drinks, lunch, sleep, plannedRun], [heartGap]);
const requestId = 'req-weekend-1';

function ref(input: ModelInput, recordId: string) { return input.evidence.find(item => item.recordId === recordId)!.ref; }
const [beer1, beer2, vodka, tequila] = drinks.map(drink => ref(weekend, drink.id));
const E = { lunch: ref(weekend, 'lunch'), sleep: ref(weekend, 'sleep'), run: ref(weekend, 'run-plan') };

const inference = 'Four diary drink entries on Saturday and 330 minutes asleep came before the planned hard run; '
  + 'together they may make the run feel harder, though they do not show a cause.';
const suggestion = 'Check how you feel before the run and consider an easier effort or moving it if you feel rough.';

function answer(statements: unknown[], overrides: Record<string, unknown> = {}) {
  return { format: MODEL_RESPONSE_FORMAT, version: 1, requestId, status: 'answer', statements, ...overrides };
}
const good = () => answer([
  { kind: 'observation', ref: E.sleep, measurement: 'duration' },
  { kind: 'observation', ref: vodka },
  { kind: 'observation', ref: E.lunch, measurement: 'carbohydrate' },
  { kind: 'inference', refs: [beer1, beer2, vodka, tequila, E.sleep, E.run], text: inference },
  { kind: 'suggestion', refs: [E.run, E.sleep], text: suggestion },
  { kind: 'gap', ref: 'G1' },
]);

function problemOf(result: CoachResult): ResponseProblem | undefined {
  expect(result.status).toBe('fallback');
  return result.status === 'fallback' ? result.problem : undefined;
}
const withStatement = (statement: unknown) => checkModelResponse(weekend, requestId, answer([statement]));

describe('checkModelResponse', () => {
  it('falls back without exposing an exception reading malformed adapter output', () => {
    const raw = { get format() { throw new Error('Private diagnostic'); } };
    const result = checkModelResponse(weekend, requestId, raw);
    expect(problemOf(result)).toEqual({ code: 'malformed' });
    expect(JSON.stringify(result)).not.toContain('Private diagnostic');
  });


  it('rejects sparse arrays instead of accepting empty answers or uncited text', () => {
    expect(problemOf(checkModelResponse(weekend, requestId, answer(new Array(1)))))
      .toEqual({ code: 'malformed', statement: 0 });
    expect(problemOf(withStatement({ kind: 'inference', refs: new Array(1), text: inference })))
      .toEqual({ code: 'malformed', statement: 0 });
  });

  it('keeps the input coverage gaps when the model omits them', () => {
    const result = checkModelResponse(weekend, requestId, answer([{ kind: 'observation', ref: E.sleep }]));
    expect(result).toMatchObject({ status: 'accepted', sources: { gaps: weekend.gaps } });
  });


  it('accepts a cross-domain interpretation and resolves observations from the referenced measurements', () => {
    const result = checkModelResponse(weekend, requestId, good());
    expect(result.status).toBe('accepted');
    if (result.status !== 'accepted') return;
    expect(result.requestId).toBe(requestId);
    expect(result.statements.slice(0, 3)).toEqual([
      { kind: 'observation', ref: E.sleep, measurement: { name: 'duration', value: 330, unit: 'min' } },
      { kind: 'observation', ref: vodka, measurement: null },
      { kind: 'observation', ref: E.lunch, measurement: { name: 'carbohydrate', value: 85, unit: 'g' } },
    ]);
    // Model wording stays labelled as unverified model output; the suggestion is provisional.
    expect(result.statements[3]).toEqual({ kind: 'inference', refs: [beer1, beer2, vodka, tequila, E.sleep, E.run],
      text: { author: 'model', verified: false, text: inference } });
    expect(result.statements[4]).toMatchObject({ kind: 'suggestion', provisional: true,
      text: { author: 'model', verified: false, text: suggestion } });
    expect(result.statements[5]).toEqual({ kind: 'gap', ref: 'G1' });
    // Sources are the cited request items, in request order, with origin, relay and plan status intact.
    expect(result.sources.evidence).toEqual(weekend.evidence);
    expect(new Set(result.sources.evidence.map(item => item.domain))).toEqual(new Set(['nutrition', 'sleep', 'exercise']));
    expect(result.sources.evidence.find(item => item.recordId === 'run-plan')?.status).toBe('planned');
    expect(result.sources.evidence.find(item => item.recordId === 'sleep')?.source)
      .toEqual({ origin: 'Apple Watch', relay: 'Apple Health', sourceRecordId: 'hk-3' });
    expect(result.sources.gaps).toEqual([weekend.gaps[0]]);
    expect(JSON.parse(JSON.stringify(result))).toEqual(result);
  });

  it('accepts the same answer sent as bounded JSON text and rejects malformed or oversized text', () => {
    expect(checkModelResponse(weekend, requestId, JSON.stringify(good())).status).toBe('accepted');
    expect(problemOf(checkModelResponse(weekend, requestId, '{"format": '))).toEqual({ code: 'malformed' });
    const huge = JSON.stringify(good()) + ' '.repeat(LIMITS.responseJson);
    expect(problemOf(checkModelResponse(weekend, requestId, huge))).toEqual({ code: 'too-long' });
  });

  it('rejects invented, cross-request and omitted references', () => {
    expect(problemOf(withStatement({ kind: 'observation', ref: 'E99' }))).toEqual({ code: 'unknown-reference', statement: 0 });
    expect(problemOf(withStatement({ kind: 'inference', refs: ['run-plan'], text: inference })))
      .toEqual({ code: 'unknown-reference', statement: 0 });
    expect(problemOf(withStatement({ kind: 'inference', refs: [], text: inference }))).toEqual({ code: 'missing-reference', statement: 0 });
    expect(problemOf(withStatement({ kind: 'suggestion', text: suggestion }))).toEqual({ code: 'malformed', statement: 0 });

    // An answer written for another request is refused even when its references happen to exist here.
    expect(problemOf(checkModelResponse(weekend, 'req-other', good()))).toEqual({ code: 'wrong-request' });

    // A record the evidence cap left out has no reference, so the model cannot cite it.
    const capped = buildModelInput(question, [...drinks, lunch, sleep, plannedRun], [], { maxEvidence: 3 });
    expect(capped.selection.truncated).toBe(true);
    const leftOut = weekend.evidence.find(item => !capped.evidence.some(kept => kept.recordId === item.recordId))!;
    for (const cite of [leftOut.recordId, `E${capped.evidence.length + 1}`]) {
      expect(problemOf(checkModelResponse(capped, requestId, answer([{ kind: 'observation', ref: cite }]))))
        .toEqual({ code: 'unknown-reference', statement: 0 });
    }
  });

  it('rejects invented measurements and model-supplied numbers or units', () => {
    expect(problemOf(withStatement({ kind: 'observation', ref: E.sleep, measurement: 'deep sleep' })))
      .toEqual({ code: 'unknown-measurement', statement: 0 });
    expect(problemOf(withStatement({ kind: 'observation', ref: E.sleep, measurement: 'duration', value: 480, unit: 'min' })))
      .toEqual({ code: 'malformed', statement: 0 });
    expect(problemOf(withStatement({ kind: 'observation', ref: E.sleep, measurement: 'duration', value: 330 })))
      .toEqual({ code: 'malformed', statement: 0 });
    // No self-rated confidence (D-071) and no extra fields on interpretations.
    expect(problemOf(withStatement({ kind: 'inference', refs: [E.sleep], text: inference, confidence: 0.9 })))
      .toEqual({ code: 'malformed', statement: 0 });
  });

  it('does not report a planned record as a completed observation', () => {
    expect(problemOf(withStatement({ kind: 'observation', ref: E.run, measurement: 'planned distance' })))
      .toEqual({ code: 'planned-as-observation', statement: 0 });
    const planOnly = withStatement({ kind: 'suggestion', refs: [E.run], text: suggestion });
    // Keep cited evidence and all source coverage gaps.
    expect(planOnly.status === 'accepted' && planOnly.sources).toEqual({
      evidence: [weekend.evidence.find(item => item.ref === E.run)], gaps: weekend.gaps });
  });

  it('keeps a recorded zero as an observation and a gap as a gap, never one for the other', () => {
    const dinner = record({ id: 'dinner', label: 'Dinner', time: { precision: 'instant', at: satStart + 25 * hour, timeZone: zone },
      measurements: [{ name: 'alcohol', value: 0, unit: 'g' }] });
    const input = buildModelInput({ question: 'Did I drink?', range }, [dinner], [heartGap]);
    const check = (statements: unknown[]) => checkModelResponse(input, requestId, answer(statements));

    const result = check([{ kind: 'observation', ref: 'E1', measurement: 'alcohol' }, { kind: 'gap', ref: 'G1' }]);
    expect(result.status === 'accepted' && result.statements).toEqual([
      { kind: 'observation', ref: 'E1', measurement: { name: 'alcohol', value: 0, unit: 'g' } },
      { kind: 'gap', ref: 'G1' },
    ]);
    expect(problemOf(check([{ kind: 'observation', ref: 'G1' }]))).toEqual({ code: 'gap-as-evidence', statement: 0 });
    expect(problemOf(check([{ kind: 'observation', ref: 'G1', measurement: 'heart rate' }])))
      .toEqual({ code: 'gap-as-evidence', statement: 0 });
    expect(problemOf(check([{ kind: 'inference', refs: ['G1'], text: 'Heart rate was normal.' }])))
      .toEqual({ code: 'gap-as-evidence', statement: 0 });
    expect(problemOf(check([{ kind: 'gap', ref: 'E1' }]))).toEqual({ code: 'not-a-gap', statement: 0 });
  });

  it('applies deterministic bounds to the answer shape, counts and text', () => {
    const many = Array.from({ length: LIMITS.statements + 1 }, () => ({ kind: 'inference', refs: [E.sleep], text: 'x' }));
    expect(problemOf(checkModelResponse(weekend, requestId, answer(many)))).toEqual({ code: 'too-many' });
    expect(problemOf(checkModelResponse(weekend, requestId, answer([])))).toEqual({ code: 'malformed' });
    const refs = Array.from({ length: LIMITS.refs + 1 }, () => E.sleep);
    expect(problemOf(withStatement({ kind: 'inference', refs, text: 'x' }))).toEqual({ code: 'too-many', statement: 0 });
    expect(problemOf(withStatement({ kind: 'inference', refs: [E.sleep, E.sleep], text: 'x' }))).toEqual({ code: 'duplicate', statement: 0 });
    expect(problemOf(withStatement({ kind: 'inference', refs: [E.sleep], text: 'x'.repeat(LIMITS.text + 1) })))
      .toEqual({ code: 'too-long', statement: 0 });
    for (const text of ['', '   ', 'bell\u0007', 'half \ud83c pair', 42]) {
      expect(problemOf(withStatement({ kind: 'inference', refs: [E.sleep], text }))).toEqual({ code: 'malformed', statement: 0 });
    }
    expect(problemOf(checkModelResponse(weekend, requestId, answer([
      { kind: 'gap', ref: 'G1' }, { kind: 'gap', ref: 'G1' }])))).toEqual({ code: 'duplicate', statement: 1 });
    for (const raw of [null, [], 7, answer([{ kind: 'verdict', ref: E.sleep }]), answer([], { version: 2 }),
      { ...good(), format: 'other' }, { ...good(), extra: true }, { ...good(), statements: 'all' }]) {
      expect(problemOf(checkModelResponse(weekend, requestId, raw))?.code).toBe('malformed');
    }
  });
});

describe('requestCoachResponse', () => {
  it('discards request data if the adapter causes cancellation during validation', async () => {
    const controller = new AbortController();
    const model: CoachModel = async () => ({
      ...good(),
      get format() {
        controller.abort();
        return MODEL_RESPONSE_FORMAT;
      },
    });

    expect(await requestCoachResponse(weekend, model, { requestId, signal: controller.signal }))
      .toEqual({ status: 'fallback', reason: 'cancelled', evidence: [], gaps: [] });
  });


  it('resolves measurements from the original request snapshot even if the adapter changes its copy', async () => {
    const input = buildModelInput(question, [sleep, plannedRun]);
    const model: CoachModel = async ({ input: modelInput }) => {
      modelInput.evidence[0].measurements[0].value = 999;
      return answer([{ kind: 'observation', ref: ref(input, 'sleep'), measurement: 'duration' }]);
    };

    expect(await requestCoachResponse(input, model, { requestId })).toMatchObject({
      status: 'accepted', statements: [{ measurement: { value: 330 } }],
    });
    expect(input.evidence[0].measurements[0].value).toBe(330);
  });


  it('skips model dispatch after cancellation and returns no request data', async () => {
    const controller = new AbortController();
    const model = vi.fn<CoachModel>(async () => good());
    const pending = requestCoachResponse(weekend, model, { requestId, signal: controller.signal });
    controller.abort();

    expect(await pending).toEqual({ status: 'fallback', reason: 'cancelled', evidence: [], gaps: [] });
    expect(model).not.toHaveBeenCalled();
  });


  it('passes the request to the injected model and accepts its checked answer', async () => {
    const model = vi.fn<CoachModel>(async () => good());
    const result = await requestCoachResponse(weekend, model, { requestId });
    expect(model).toHaveBeenCalledWith({ requestId, input: weekend }, expect.any(AbortSignal));
    expect(model.mock.calls[0][1].aborted).toBe(false);
    expect(result.status).toBe('accepted');
  });

  it('stops waiting for a silent model, signals it to stop and releases the caller listener', async () => {
    vi.useFakeTimers();
    try {
      const controller = new AbortController();
      const remove = vi.spyOn(controller.signal, 'removeEventListener');
      let modelSignal: AbortSignal | undefined;
      const model: CoachModel = (_request, signal) => { modelSignal = signal; return new Promise(() => {}); };
      const pending = requestCoachResponse(weekend, model, { requestId, signal: controller.signal, timeoutMs: 5000 });
      await vi.advanceTimersByTimeAsync(4999);
      expect(modelSignal?.aborted).toBe(false);
      await vi.advanceTimersByTimeAsync(1);
      expect(await pending).toEqual({ status: 'fallback', reason: 'timed-out', evidence: weekend.evidence, gaps: weekend.gaps });
      expect(modelSignal?.aborted).toBe(true);
      expect(remove).toHaveBeenCalledWith('abort', expect.any(Function));
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it('falls back to request evidence without model text on abstention, failure or rejection', async () => {
    const leaked = 'Unchecked claim: you are cleared to race.';
    const cases: [CoachModel, string, ResponseProblem?][] = [
      [async () => ({ format: MODEL_RESPONSE_FORMAT, version: 1, requestId, status: 'abstain', reason: 'insufficient-evidence' }),
        'abstained'],
      [async () => { throw new Error(leaked); }, 'model-error'],
      [() => { throw new Error(leaked); }, 'model-error'],
      [async () => answer([{ kind: 'inference', refs: ['E99'], text: leaked }]), 'rejected', { code: 'unknown-reference', statement: 0 }],
      [async () => ({ format: MODEL_RESPONSE_FORMAT, version: 1, requestId, status: 'abstain', reason: 'tired', text: leaked }),
        'rejected', { code: 'malformed' }],
    ];
    for (const [model, reason, problem] of cases) {
      const result = await requestCoachResponse(weekend, model, { requestId });
      expect(result).toEqual({ status: 'fallback', reason, ...(problem && { problem }),
        evidence: weekend.evidence, gaps: weekend.gaps });
      expect(JSON.stringify(result)).not.toContain('cleared to race');
    }
  });

  it('returns a fixed no-evidence state without calling the model when nothing was supplied', async () => {
    const empty = buildModelInput({ question: 'How was my week?', range }, [], [heartGap]);
    const model = vi.fn<CoachModel>(async () => good());
    expect(await requestCoachResponse(empty, model, { requestId })).toEqual({
      status: 'fallback', reason: 'no-evidence', evidence: [], gaps: empty.gaps });
    expect(model).not.toHaveBeenCalled();
  });

  it('discards an answer that arrives after the caller cancelled', async () => {
    const controller = new AbortController();
    const model: CoachModel = async () => { controller.abort(); return good(); };
    const result = await requestCoachResponse(weekend, model, { requestId, signal: controller.signal });
    expect(result).toMatchObject({ status: 'fallback', reason: 'cancelled' });

    const model2 = vi.fn<CoachModel>(async () => good());
    expect(await requestCoachResponse(weekend, model2, { requestId, signal: controller.signal }))
      .toMatchObject({ status: 'fallback', reason: 'cancelled' });
    expect(model2).not.toHaveBeenCalled();
  });

  it('rejects an unusable request identifier before calling the model', async () => {
    const model = vi.fn<CoachModel>(async () => good());
    for (const bad of ['', '  ', 'x'.repeat(LIMITS.requestId + 1)]) {
      await expect(requestCoachResponse(weekend, model, { requestId: bad })).rejects.toThrow(TypeError);
    }
    for (const timeoutMs of [0, 1.5, LIMITS.timeoutMs + 1]) {
      await expect(requestCoachResponse(weekend, model, { requestId, timeoutMs })).rejects.toThrow(TypeError);
    }
    expect(model).not.toHaveBeenCalled();
  });
});
