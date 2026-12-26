import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Capacitor } from '@capacitor/core';
import {
  COACH_DEMO_SCENARIOS, buildCoachDemoInput, buildCoachDemoInputFrom, createCoachDemoRecords, createFakeCoachModel, runCoachDemo,
  type CoachDemoScenario,
} from '@/core/coachCheckInDemo';
import { createWorkoutRepository } from '@/store/workoutRepository';
import { createWorkoutStore } from '@/store/useWorkoutStore';
import { buildModelInput, type EvidenceDomain, type ModelInput, type PreparedRecord } from '@/core/modelInput';
import { MODEL_RESPONSE_FORMAT, checkModelResponse, type CoachResult } from '@/core/modelResponse';
import App from '@/App';
import { AppSettings } from './AppSettings';
import { CoachCheckIn } from './CoachCheckIn';
import { liveRegionContents } from '@/testStructure';
import { waitUntil } from '@/testWait';
import { restoreTimeZone, setTimeZone } from '@/testTimeZone';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let container: HTMLDivElement;
let root: Root;
beforeEach(() => { container = document.createElement('div'); document.body.append(container); root = createRoot(container); });
afterEach(async () => { await act(async () => root.unmount()); container.remove(); vi.restoreAllMocks(); });

// The demo model pauses briefly so the loading state is visible, and the app opens
// the screen on first use; wait until neither loading line shows.
const settle = () => waitUntil(() => !document.querySelector('[data-screen-loading]')
  && !/Asking the demo model/.test(container.textContent ?? ''), 'the demo model answers');
const button = (name: string) => [...document.querySelectorAll('button')]
  .find(element => (element.getAttribute('aria-label') ?? element.textContent?.trim()) === name);
const scenarioRadio = (scenario: CoachDemoScenario) => container.querySelector<HTMLInputElement>(`input[type="radio"][value="${scenario}"]`)!;

/** Every text the fake model wrote for a scenario, read from its raw answer. */
async function modelTexts(scenario: CoachDemoScenario, input: ModelInput) {
  const raw = await createFakeCoachModel(scenario)({ requestId: 'demo-probe', input }, new AbortController().signal);
  const answer = (typeof raw === 'string' ? JSON.parse(raw) : raw) as { statements?: Array<{ text?: unknown }> };
  return (answer.statements ?? []).flatMap(statement => typeof statement.text === 'string' ? [statement.text] : []);
}

it('labels the screen as a demo that uses synthetic records and a fake model', async () => {
  await act(async () => root.render(<CoachCheckIn />));
  await settle();
  expect(container.querySelector('h1')?.textContent).toBe('Coach check-in');
  expect(container.textContent).toContain('Demo');
  expect(container.textContent).toMatch(/synthetic records/i);
  expect(container.textContent).toMatch(/fake model/i);
});

it('shows the question, the planned run and an accepted interpretation with its cited records and gaps', async () => {
  const { input, result } = await runCoachDemo('accepted');
  expect(result.status).toBe('accepted');
  if (result.status !== 'accepted') return;
  await act(async () => root.render(<CoachCheckIn />));
  await settle();

  expect(container.textContent).toContain(input.question.text);
  const planned = input.evidence.find(item => item.ref === input.question.targetRef)!;
  expect(container.querySelector('[aria-labelledby="coach-plan-title"]')?.textContent).toContain(planned.label);
  expect(container.textContent).toContain("The model's interpretation");
  expect(container.textContent).toContain('Written by AI · not checked for accuracy');
  for (const text of await modelTexts('accepted', input)) expect(container.textContent).toContain(text);
  expect(container.textContent).toMatch(/provisional/i);
  expect(container.textContent).toMatch(/you decide/i);

  const cited = [...container.querySelectorAll('details')].filter(details => details.querySelector('summary')?.textContent?.startsWith('Records cited'));
  const statementsWithText = result.statements.filter(statement => statement.kind === 'inference' || statement.kind === 'suggestion');
  expect(cited).toHaveLength(statementsWithText.length);
  statementsWithText.forEach((statement, index) => {
    for (const ref of statement.refs) {
      const item = result.sources.evidence.find(entry => entry.ref === ref)!;
      expect(cited[index].textContent).toContain(item.label);
      expect(cited[index].textContent).toContain(item.source.origin ?? 'Unknown origin');
      if (item.source.relay) expect(cited[index].textContent).toContain(`via ${item.source.relay}`);
    }
  });

  const missing = container.querySelector('[aria-labelledby="coach-gaps-title"]')!;
  expect(input.gaps.length).toBeGreaterThan(0);
  for (const gap of input.gaps) if (gap.detail) expect(missing.textContent).toContain(gap.detail);
  expect(container.querySelector('[role="alert"]')).toBeNull();
});

it('refuses an answer that cites a record GymBro never sent and shows only the sent records and gaps', async () => {
  const { input, result } = await runCoachDemo('unknown-reference');
  expect(result).toMatchObject({ status: 'fallback', reason: 'rejected', problem: { code: 'unknown-reference' } });
  await act(async () => root.render(<CoachCheckIn />));
  await settle();
  await act(async () => scenarioRadio('unknown-reference').click());
  await settle();

  expect(container.querySelector('[role="alert"]')?.textContent).toMatch(/cited a record GymBro never sent/);
  expect(container.textContent).not.toContain('Written by AI');
  for (const text of await modelTexts('unknown-reference', input)) expect(container.textContent).not.toContain(text);
  for (const item of input.evidence) expect(container.textContent).toContain(item.label);
  expect(container.textContent).toContain('Unknown origin');
  const missing = container.querySelector('[aria-labelledby="coach-gaps-title"]')!;
  for (const gap of input.gaps) if (gap.detail) expect(missing.textContent).toContain(gap.detail);
});

const sourceText = ({ origin, relay }: { origin: string | null; relay: string | null }) =>
  `${origin ?? 'Unknown origin'}${relay ? ` via ${relay}` : ''}`;

it('shows the origin and relay of records the model observed without citing them in an inference', async () => {
  const input = buildCoachDemoInput();
  const ref = (recordId: string) => input.evidence.find(item => item.recordId === recordId)!.ref;
  // The meal on Dec 6 reached the health store without an origin; the run came from the watch.
  const observedOnly = [ref('meal-dec-06'), ref('run-dec-02')];
  const result = checkModelResponse(input, 'source-probe', {
    format: MODEL_RESPONSE_FORMAT, version: 1, requestId: 'source-probe', status: 'answer',
    statements: [
      { kind: 'observation', ref: observedOnly[0], measurement: 'energy' },
      { kind: 'observation', ref: observedOnly[1], measurement: 'perceived effort' },
      { kind: 'inference', refs: [ref('meal-dec-01')], text: 'A probe inference that cites a different record.' },
    ],
  });
  expect(result.status).toBe('accepted');
  await act(async () => root.render(<CoachCheckIn run={async () => ({ input, result })} />));
  await settle();

  const shown = [...container.querySelectorAll('h3')].find(heading => heading.textContent === 'What the records show')!.parentElement!;
  const rows = [...shown.querySelectorAll('li')];
  const observed = input.evidence.filter(item => observedOnly.includes(item.ref));
  expect(rows).toHaveLength(observed.length);
  observed.forEach((item, index) => {
    expect(rows[index].textContent).toContain(item.label);
    expect(rows[index].textContent).toContain(sourceText(item.source));
  });
  expect(shown.textContent).toContain('Unknown origin via Sample health store');
  expect(shown.textContent).toContain('Sample watch via Sample health store');
});

it('shows each sent record with its own origin and relay when no interpretation is shown', async () => {
  await act(async () => root.render(<CoachCheckIn />));
  await settle();
  await act(async () => scenarioRadio('unknown-reference').click());
  await settle();
  const { input } = await runCoachDemo('unknown-reference');
  const fallback = container.querySelector('[aria-labelledby="coach-fallback-title"]')!;
  const rows = [...fallback.querySelectorAll('li')];
  expect(rows).toHaveLength(input.evidence.length);
  input.evidence.forEach((item, index) => {
    expect(rows[index].textContent).toContain(item.label);
    expect(rows[index].textContent).toContain(sourceText(item.source));
  });
});

/**
 * The demo records with a date-only dinner before the Dec 4 run, so that run's meal interval is
 * unavailable and its note says why, plus a probe note on the Dec 7 run.
 */
function unavailableIntervalInput() {
  const records = createCoachDemoRecords();
  records.meals.find(meal => meal.id === 'meal-dec-03')!.time = { precision: 'day', date: '2026-12-03', timeZone: 'America/Chicago' };
  records.runs.find(run => run.id === 'run-dec-07')!.note = 'Probe note on a record the answer never cites.';
  const input = buildCoachDemoInputFrom(records);
  const record = (recordId: string) => input.evidence.find(item => item.recordId === recordId)!;
  // Guard: the fixture must really withhold the interval, or the note tests would prove nothing.
  expect(record('run-dec-04').note).toBe('Time since last logged meal is unavailable: the paired meal has no exact time.');
  expect(record('run-dec-04').measurements.map(measurement => measurement.name)).not.toContain('time since last logged meal');
  return { input, record };
}
const occurrences = (text: string | null | undefined, part: string) => (text ?? '').split(part).length - 1;

it('shows an unavailable-interval note with its record wherever the screen lists that record', async () => {
  const { input, record } = unavailableIntervalInput();
  const run04 = record('run-dec-04');
  const result = checkModelResponse(input, 'note-probe', {
    format: MODEL_RESPONSE_FORMAT, version: 1, requestId: 'note-probe', status: 'answer',
    statements: [
      { kind: 'observation', ref: run04.ref, measurement: 'perceived effort' },
      { kind: 'inference', refs: [run04.ref, record('run-dec-02').ref], text: 'A probe inference.' },
    ],
  });
  expect(result.status).toBe('accepted');
  await act(async () => root.render(<CoachCheckIn run={async () => ({ input, result })} />));
  await settle();

  const observed = [...container.querySelectorAll('h3')].find(heading => heading.textContent === 'What the records show')!.parentElement!;
  expect(observed.querySelector('li')?.textContent).toContain(run04.note);
  const cited = [...container.querySelector('details')!.querySelectorAll('li')];
  expect(cited.map(row => occurrences(row.textContent, run04.note!))).toEqual([1, 0]);
  // Shown in the observed row and the cited row only, never in the model's own text.
  expect(occurrences(container.textContent, run04.note!)).toBe(2);
  const modelText = [...container.querySelectorAll('[aria-labelledby="coach-answer-title"] p')].find(p => p.textContent === 'A probe inference.');
  expect(modelText?.textContent).not.toContain(run04.note);
  expect(container.textContent).not.toContain('Probe note on a record the answer never cites.');
});

it('shows each sent record note in the fallback list', async () => {
  const { input, record } = unavailableIntervalInput();
  const result = checkModelResponse(input, 'note-probe', 'not an answer');
  await act(async () => root.render(<CoachCheckIn run={async () => ({ input, result })} />));
  await settle();
  const rows = [...container.querySelector('[aria-labelledby="coach-fallback-title"]')!.querySelectorAll('li')];
  const rowOf = (recordId: string) => rows[input.evidence.indexOf(record(recordId))];
  expect(rows).toHaveLength(input.evidence.length);
  expect(occurrences(rowOf('run-dec-04').textContent, record('run-dec-04').note!)).toBe(1);
  expect(rowOf('run-dec-07').textContent).toContain('Probe note on a record the answer never cites.');
  expect(rowOf('run-dec-02').textContent).not.toMatch(/unavailable|Probe note/);
});

/** Runs `body` with local time read in `zone`, the zone a phone setting would change. */
async function inTimeZone<T>(zone: string, body: () => Promise<T>) {
  setTimeZone(zone);
  try { return await body(); } finally { restoreTimeZone(); }
}

it('shows missing-data spans in labelled UTC whatever the device time zone', async () => {
  const { input, result } = await runCoachDemo('accepted');
  if (result.status !== 'accepted') throw new Error('The accepted demo was refused.');
  const gap = (ref: string, start: string, end: string) =>
    ({ ...input.gaps[0], ref, gapId: `probe-${ref}`, detail: `Probe ${ref}.`, start, end });
  const shown = {
    ...result,
    sources: { ...result.sources, gaps: [
      ...result.sources.gaps,
      gap('G8', '2026-12-08T00:00:00.000Z', '2026-12-09T00:00:00.000Z'),
      gap('G9', '2026-12-08T00:00:00.000Z', '2026-12-10T00:00:00.000Z'),
      gap('G10', '2026-12-08T06:00:00.000Z', '2026-12-08T11:00:00.000Z'),
    ] },
  };
  const missingText = (zone: string) => inTimeZone(zone, async () => {
    await act(async () => root.render(<></>));
    await act(async () => root.render(<CoachCheckIn run={async () => ({ input, result: shown })} />));
    await settle();
    return container.querySelector('[aria-labelledby="coach-gaps-title"]')!.textContent;
  });
  // Guard: the method must really move the device zone, or equal texts would prove nothing.
  const probe = new Date('2026-12-08T06:00:00.000Z');
  const deviceDay = (zone: string) => inTimeZone(zone, async () => probe.toLocaleString(undefined, { day: 'numeric', hour: 'numeric' }));
  expect(await deviceDay('Pacific/Kiritimati')).not.toBe(await deviceDay('Pacific/Honolulu'));

  const east = await missingText('Pacific/Kiritimati');
  const west = await missingText('Pacific/Honolulu');
  expect(east).toBe(west);
  expect(east).toContain('Tue, Dec 8, 6:00\u00a0AM until Wed, Dec 9, 6:00\u00a0AM\u00a0UTC');
  expect(east).toContain('Tue, Dec 1, 6:00\u00a0AM until Mon, Dec 14, 6:00\u00a0AM\u00a0UTC');
  // Whole UTC days show as dates; the end is exclusive, so midnight belongs to the day before.
  expect(east).toContain('Tue, Dec 8\u00a0UTC');
  expect(east).toContain('Tue, Dec 8 to Wed, Dec 9\u00a0UTC');
  expect(east).toContain('Tue, Dec 8, 6:00\u00a0AM until 11:00\u00a0AM\u00a0UTC');
});

it('shows times from records with an unknown time zone in labelled UTC whatever the device time zone', async () => {
  const source = { origin: 'Sample watch', relay: null, sourceRecordId: null };
  const input = buildModelInput({
    question: 'Probe question.', range: { start: Date.UTC(2026, 11, 8), end: Date.UTC(2026, 11, 9) },
  }, [
    { id: 'probe-instant', domain: 'body', label: 'Probe weight', status: 'recorded', note: null, source, measurements: [],
      time: { precision: 'instant', at: Date.UTC(2026, 11, 8, 6), timeZone: null } },
    { id: 'probe-interval', domain: 'exercise', label: 'Probe run', status: 'recorded', note: null, source, measurements: [],
      time: { precision: 'interval', start: Date.UTC(2026, 11, 8, 6, 30), end: Date.UTC(2026, 11, 8, 7, 15), timeZone: null } },
  ]);
  const result = checkModelResponse(input, 'zone-probe', 'not an answer');
  expect(result.status).toBe('fallback');
  const recordsText = (zone: string) => inTimeZone(zone, async () => {
    await act(async () => root.render(<></>));
    await act(async () => root.render(<CoachCheckIn run={async () => ({ input, result })} />));
    await settle();
    return container.querySelector('[aria-labelledby="coach-fallback-title"]')!.textContent;
  });

  const east = await recordsText('Pacific/Kiritimati');
  const west = await recordsText('Pacific/Honolulu');
  expect(east).toBe(west);
  expect(east).toContain('Tue, Dec 8, 6:00\u00a0AM\u00a0UTC');
  expect(east).toContain('Tue, Dec 8, 6:30\u00a0AM–7:15\u00a0AM\u00a0UTC');
});

it('keeps each value with its unit and the UTC label with its time, so Larger text cannot wrap them apart', async () => {
  const source = { origin: 'Sample watch', relay: null, sourceRecordId: null };
  const input = buildModelInput({
    question: 'Probe question.', range: { start: Date.UTC(2026, 11, 8), end: Date.UTC(2026, 11, 9) },
  }, [
    { id: 'probe-run', domain: 'exercise', label: 'Probe run', status: 'recorded', note: null, source,
      measurements: [{ name: 'time since last logged meal', value: 14, unit: 'h' }, { name: 'perceived effort', value: 7, unit: 'of 10' }],
      time: { precision: 'instant', at: Date.UTC(2026, 11, 8, 6), timeZone: null } },
  ]);
  const result = checkModelResponse(input, 'wrap-probe', 'not an answer');
  await act(async () => root.render(<CoachCheckIn run={async () => ({ input, result })} />));
  await settle();
  const records = container.querySelector('[aria-labelledby="coach-fallback-title"]')!.textContent!;
  expect(records).toContain('Time since last logged meal 14\u00a0h');
  expect(records).toContain('Perceived effort 7\u00a0of\u00a010');
  expect(records).toContain('Tue, Dec 8, 6:00\u00a0AM\u00a0UTC');
  // No UTC label anywhere on the screen, including the missing-data spans, follows an ordinary space.
  expect(container.textContent).toContain('UTC');
  expect(container.textContent).not.toMatch(/ UTC/);
});

it('aborts the previous run when the scenario changes and on unmount, and never shows a stale result', async () => {
  const runs: Array<{ scenario: CoachDemoScenario; signal: AbortSignal; resolve: (value: { input: ModelInput; result: CoachResult }) => void }> = [];
  const run = (scenario: CoachDemoScenario, signal?: AbortSignal) =>
    new Promise<{ input: ModelInput; result: CoachResult }>(resolve => { runs.push({ scenario, signal: signal!, resolve }); });
  await act(async () => root.render(<CoachCheckIn run={run} />));
  expect(container.querySelector('[role="status"]')?.textContent).toMatch(/Asking the demo model/);
  await act(async () => scenarioRadio('unknown-reference').click());
  expect(runs.map(entry => entry.scenario)).toEqual(['accepted', 'unknown-reference']);
  expect(runs[0].signal.aborted).toBe(true);
  expect(runs[1].signal.aborted).toBe(false);

  const rejected = await runCoachDemo('unknown-reference');
  await act(async () => runs[1].resolve(rejected));
  await act(async () => runs[0].resolve(await runCoachDemo('accepted')));
  await settle();
  expect(container.textContent).not.toContain('Written by AI');
  expect(container.querySelector('[role="alert"]')?.textContent).toMatch(/never sent/);

  await act(async () => root.render(<></>));
  await act(async () => root.render(<CoachCheckIn run={run} />));
  const last = runs.at(-1)!;
  await act(async () => root.unmount());
  expect(last.signal.aborted).toBe(true);
  root = createRoot(container);
});

// A screen reader announces a status region when its text changes, not when the region is inserted with its text.
it('says each new request in a loading region that stays on the screen between answers', async () => {
  const accepted = await runCoachDemo('accepted');
  const completions: Array<(result: typeof accepted) => void> = [];
  const run = vi.fn(() => new Promise<typeof accepted>(resolve => { completions.push(resolve); }));
  await act(async () => root.render(<CoachCheckIn run={run} />));
  const region = container.querySelector('[role="status"]')!;
  expect(region.textContent).toBe('Asking the demo model…');
  await act(async () => completions[0](accepted));
  expect(container.textContent).toContain('Written by AI');
  expect(container.querySelector('[role="status"]')).toBe(region);
  expect(region.textContent).toBe('');
  expect(region.className).toBe('sr-only');
  await act(async () => scenarioRadio('unknown-reference').click());
  expect(container.querySelector('[role="status"]')).toBe(region);
  expect(region.textContent).toBe('Asking the demo model…');
  expect(region.className).toBe('text-sm text-slate-400');
});

it('shows loading when returning to an earlier scenario until the new run finishes', async () => {
  const accepted = await runCoachDemo('accepted');
  const completions: Array<(result: typeof accepted) => void> = [];
  const run = vi.fn(() => new Promise<typeof accepted>(resolve => { completions.push(resolve); }));
  await act(async () => root.render(<CoachCheckIn run={run} />));
  await act(async () => completions[0](accepted));
  expect(container.textContent).toContain('Written by AI');

  await act(async () => scenarioRadio('unknown-reference').click());
  expect(container.querySelector('[role="status"]')?.textContent).toMatch(/Asking the demo model/);
  await act(async () => scenarioRadio('accepted').click());

  expect(run).toHaveBeenCalledTimes(3);
  expect(container.querySelector('[role="status"]')?.textContent).toMatch(/Asking the demo model/);
  expect(container.textContent).not.toContain('Written by AI');
  await act(async () => completions[2](accepted));
  expect(container.textContent).toContain('Written by AI');
});

/**
 * A synthetic request with nine records and a cap of three, so the input builder leaves six out:
 * two training records, one meal (a single instant) and three sleep readings. It also has one gap.
 */
function cappedInput() {
  const source = { origin: 'Sample watch', relay: null, sourceRecordId: null };
  const record = (id: string, domain: EvidenceDomain, hour: number): PreparedRecord => ({
    id, domain, label: `Probe ${id}`, status: 'recorded', note: null, source, measurements: [],
    time: { precision: 'instant', at: Date.UTC(2026, 11, 8, hour), timeZone: null },
  });
  const input = buildModelInput({
    question: 'Probe question.', range: { start: Date.UTC(2026, 11, 8), end: Date.UTC(2026, 11, 9) },
  }, [
    record('run-1', 'exercise', 6), record('run-2', 'exercise', 7), record('run-3', 'exercise', 8),
    record('meal-1', 'nutrition', 9), record('meal-2', 'nutrition', 10),
    record('sleep-1', 'sleep', 1), record('sleep-2', 'sleep', 2), record('sleep-3', 'sleep', 3), record('sleep-4', 'sleep', 4),
  ], [{ id: 'probe-gap', domain: 'wellbeing', reason: 'not-connected', detail: 'Probe check-in gap.',
    source: { origin: 'GymBro AI', relay: null }, start: Date.UTC(2026, 11, 8, 12), end: Date.UTC(2026, 11, 8, 14) }],
  { maxEvidence: 3 });
  // Guard: the fixture must really be capped, or the notice tests would prove nothing.
  expect(input.selection.omitted.map(({ domain, count }) => [domain, count]))
    .toEqual([['exercise', 2], ['nutrition', 1], ['sleep', 3]]);
  return input;
}
const acceptedFor = (input: ModelInput) => checkModelResponse(input, 'cap-probe', {
  format: MODEL_RESPONSE_FORMAT, version: 1, requestId: 'cap-probe', status: 'answer',
  statements: [{ kind: 'inference', refs: [input.evidence[0].ref], text: 'A probe inference.' }],
});
const omittedNotice = () => container.querySelector('[aria-labelledby="coach-omitted-title"]');

it('lists the categories and counts of records the evidence cap left out of the request', async () => {
  const input = cappedInput();
  for (const result of [acceptedFor(input), checkModelResponse(input, 'cap-probe', 'not an answer')]) {
    await act(async () => root.render(<></>));
    await act(async () => root.render(<CoachCheckIn run={async () => ({ input, result })} />));
    await settle();
    const notice = omittedNotice();
    expect(notice?.querySelector('h2')?.textContent).toBe('Records not sent');
    expect(notice?.textContent).toContain('GymBro sends at most 3 records in one request.');
    expect(notice?.textContent).toContain('This period had 9, so the model did not see these 6.');
    const rows = [...notice!.querySelectorAll('li')].map(row => row.textContent);
    expect(rows).toEqual([
      'Training: 2 recordsTue, Dec 8, 6:00\u00a0AM to 7:00\u00a0AM\u00a0UTC',
      'Nutrition: 1 recordTue, Dec 8, 9:00\u00a0AM\u00a0UTC',
      'Sleep: 3 recordsTue, Dec 8, 1:00\u00a0AM to 3:00\u00a0AM\u00a0UTC',
    ]);
  }
});

it('shows no omitted-records notice when the request sent every record in the period', async () => {
  const { input } = await runCoachDemo('accepted');
  expect(input.selection.truncated).toBe(false);
  await act(async () => root.render(<CoachCheckIn />));
  await settle();
  expect(container.textContent).toContain('Written by AI');
  expect(omittedNotice()).toBeNull();
  expect(container.textContent).not.toContain('Records not sent');
});

it('keeps records left out by the cap separate from missing-data gaps', async () => {
  const input = cappedInput();
  await act(async () => root.render(<CoachCheckIn run={async () => ({ input, result: acceptedFor(input) })} />));
  await settle();
  const notice = omittedNotice()!;
  const missing = container.querySelector('[aria-labelledby="coach-gaps-title"]')!;
  expect(notice.contains(missing) || missing.contains(notice)).toBe(false);
  expect(missing.textContent).toContain('Probe check-in gap.');
  expect(notice.textContent).not.toContain('Probe check-in gap.');
  expect(missing.textContent).not.toMatch(/not sent|records? left out|did not see/i);
  expect(missing.querySelectorAll('li')).toHaveLength(input.gaps.length);
});

it('shows the omitted-records notice only for the request whose result is current', async () => {
  const capped = { input: cappedInput(), result: acceptedFor(cappedInput()) };
  const full = await runCoachDemo('accepted');
  const resolvers: Array<(value: { input: ModelInput; result: CoachResult }) => void> = [];
  const run = () => new Promise<{ input: ModelInput; result: CoachResult }>(resolve => { resolvers.push(resolve); });
  await act(async () => root.render(<CoachCheckIn run={run} />));
  await act(async () => resolvers[0](capped));
  expect(omittedNotice()).not.toBeNull();

  // A new selection hides the earlier request's notice while loading.
  await act(async () => scenarioRadio('unknown-reference').click());
  expect(container.querySelector('[role="status"]')?.textContent).toMatch(/Asking the demo model/);
  expect(omittedNotice()).toBeNull();
  // A late capped answer to the abandoned second request must not reach the screen.
  await act(async () => scenarioRadio('accepted').click());
  await act(async () => resolvers[1](capped));
  expect(container.querySelector('[role="status"]')?.textContent).toMatch(/Asking the demo model/);
  expect(omittedNotice()).toBeNull();
  // The current request sent every record, so its result carries no notice.
  await act(async () => resolvers[2](full));
  expect(container.textContent).toContain('Written by AI');
  expect(omittedNotice()).toBeNull();
});

it('shows a gap that starts and ends at the same instant as one labelled UTC time, including midnight', async () => {
  const { input, result } = await runCoachDemo('accepted');
  if (result.status !== 'accepted') throw new Error('The accepted demo was refused.');
  const point = (ref: string, at: string) =>
    ({ ...input.gaps[0], ref, gapId: `probe-${ref}`, detail: `Probe ${ref}.`, start: at, end: at });
  const shown = { ...result, sources: { ...result.sources, gaps: [
    point('G8', '2026-12-08T00:00:00.000Z'), point('G9', '2026-12-08T06:30:00.000Z'),
  ] } };
  const pointTimes = (zone: string) => inTimeZone(zone, async () => {
    await act(async () => root.render(<></>));
    await act(async () => root.render(<CoachCheckIn run={async () => ({ input, result: shown })} />));
    await settle();
    const rows = [...container.querySelectorAll('[aria-labelledby="coach-gaps-title"] li')];
    return ['G8', 'G9'].map(ref => rows.find(row => row.textContent?.includes(`Probe ${ref}.`))!.children[1].textContent);
  });
  const east = await pointTimes('Pacific/Kiritimati');
  expect(await pointTimes('Pacific/Honolulu')).toEqual(east);
  expect(east).toEqual(['Tue, Dec 8, 12:00\u00a0AM\u00a0UTC', 'Tue, Dec 8, 6:30\u00a0AM\u00a0UTC']);
});

/** Headings in document order with their levels, as a screen reader's heading list shows them. */
const outline = () => [...container.querySelectorAll('h1, h2, h3, h4, h5, h6')]
  .map(heading => `${heading.tagName.toLowerCase()} ${heading.textContent}`);
/** The last heading before a node: the part of the screen a heading jump puts it in. */
const headingBefore = (node: Node) => [...container.querySelectorAll('h1, h2, h3, h4, h5, h6')]
  .filter(heading => heading.compareDocumentPosition(node) & Node.DOCUMENT_POSITION_FOLLOWING).at(-1)?.textContent;
/** Sections, which screen readers list as regions only when named, by the text of the heading that names them. */
const regions = () => [...container.querySelectorAll('section')]
  .map(section => document.getElementById(section.getAttribute('aria-labelledby') ?? '')?.textContent ?? '(unnamed)');

it('puts the model inferences under their own heading, never under the records heading', async () => {
  const { result } = await runCoachDemo('accepted');
  if (result.status !== 'accepted') throw new Error('The accepted demo was refused.');
  await act(async () => root.render(<CoachCheckIn />));
  await settle();
  expect(outline()).toEqual([
    'h1 Coach check-in', 'h2 Planned session', 'h2 Fake model answer', "h2 The model's interpretation",
    'h3 What the records show', 'h3 What the model infers', 'h3 Provisional suggestion', 'h2 Missing data',
  ]);
  const inferences = result.statements.flatMap(statement => statement.kind === 'inference' ? [statement.text.text] : []);
  // Guard: the demo must really pair observations with inferences, or the order would prove nothing.
  expect(inferences.length).toBeGreaterThan(0);
  for (const text of inferences) {
    const paragraph = [...container.querySelectorAll('p')].find(p => p.textContent === text)!;
    expect(headingBefore(paragraph)).toBe('What the model infers');
  }
  expect(regions()).toEqual(['Coach check-in', 'Planned session', 'Fake model answer', "The model's interpretation", 'Missing data']);
});

it('keeps records not sent at the same heading level as missing data', async () => {
  const input = cappedInput();
  await act(async () => root.render(<CoachCheckIn run={async () => ({ input, result: acceptedFor(input) })} />));
  await settle();
  expect(outline()).toEqual([
    'h1 Coach check-in', 'h2 Planned session', 'h2 Fake model answer', "h2 The model's interpretation",
    'h3 What the model infers', 'h2 Records not sent', 'h2 Missing data',
  ]);
  expect(regions()).toEqual(['Coach check-in', 'Planned session', 'Fake model answer', "The model's interpretation", 'Records not sent', 'Missing data']);
});

/**
 * The style reset removes list markers, and WebKit, which runs the iOS app, then reports a marker-less
 * list outside navigation to VoiceOver as a plain group, so its item count is lost. jsdom applies no
 * such rule, so the test checks for the explicit role that keeps the list announced as a list.
 */
it('marks every list of records, gaps and records not sent as a list', async () => {
  const input = cappedInput();
  const screens: Array<[string, () => Promise<void>]> = [
    ['demo', async () => root.render(<CoachCheckIn />)],
    ['capped answer', async () => root.render(<CoachCheckIn run={async () => ({ input, result: acceptedFor(input) })} />)],
    ['capped fallback', async () => root.render(<CoachCheckIn run={async () => ({ input, result: checkModelResponse(input, 'cap-probe', 'not an answer') })} />)],
  ];
  const lists: string[] = [];
  for (const [name, render] of screens) {
    await act(async () => root.render(<></>));
    await act(render);
    await settle();
    await act(async () => container.querySelectorAll('details').forEach(details => { details.open = true; }));
    for (const list of container.querySelectorAll('ul')) {
      const part = list.closest('section[aria-labelledby]:not([aria-labelledby="coach-title"])')?.getAttribute('aria-labelledby');
      lists.push(`${name} ${part} ${list.closest('details') ? 'cited ' : ''}${list.getAttribute('role')}`);
    }
  }
  expect(lists).toEqual([
    'demo coach-plan-title list', 'demo coach-answer-title list',
    'demo coach-answer-title cited list', 'demo coach-answer-title cited list', 'demo coach-answer-title cited list',
    'demo coach-gaps-title list',
    'capped answer coach-plan-title list', 'capped answer coach-answer-title cited list',
    'capped answer coach-omitted-title list', 'capped answer coach-gaps-title list',
    'capped fallback coach-plan-title list', 'capped fallback coach-fallback-title list',
    'capped fallback coach-omitted-title list', 'capped fallback coach-gaps-title list',
  ]);
  expect(omittedNotice()!.querySelector('[role="list"]')!.children).toHaveLength(3);
});

/** Text of the elements an ARIA reference list points to, or null when the attribute is absent. */
const referencedText = (ids: string | null) => ids === null ? null
  : ids.split(' ').map(id => document.getElementById(id)?.textContent ?? '').join(' ');

it('names each fake-answer radio by its short label and describes it with its explanation', async () => {
  await act(async () => root.render(<CoachCheckIn />));
  await settle();
  const group = container.querySelector('[role="radiogroup"]')!;
  expect(referencedText(group.getAttribute('aria-labelledby'))).toBe('Fake model answer');
  for (const option of COACH_DEMO_SCENARIOS) {
    const radio = scenarioRadio(option.id);
    // The name a screen reader announces: the labelledby text, or else the whole wrapping label.
    const name = referencedText(radio.getAttribute('aria-labelledby')) ?? radio.labels?.[0]?.textContent;
    expect(name).toBe(option.label);
    expect(referencedText(radio.getAttribute('aria-describedby'))).toBe(option.description);
    // The whole row stays the touch target.
    expect(radio.closest('label')?.textContent).toBe(`${option.label}${option.description}`);
  }
});

it('reports a demo that fails to run and can try again', async () => {
  let calls = 0;
  const run = (scenario: CoachDemoScenario, signal?: AbortSignal) =>
    ++calls === 1 ? Promise.reject(new Error('broken fixture')) : runCoachDemo(scenario, signal);
  await act(async () => root.render(<CoachCheckIn run={run} />));
  await settle();
  expect(container.querySelector('[role="alert"]')?.textContent).toBe('The demo could not run. broken fixture');
  expect(liveRegionContents(container)).toEqual([]);
  await act(async () => button('Try again')!.click());
  await settle();
  expect(container.textContent).toContain('Written by AI · not checked for accuracy');
});

it('offers the coach check-in in settings only when the screen exists', async () => {
  const onNavigate = vi.fn(() => true);
  const settings = (hasCoachCheckIn: boolean) => <AppSettings open onOpenChange={() => {}} appearance={null}
    onNavigate={onNavigate} hasAccount={false} hasCoachCheckIn={hasCoachCheckIn} introOpen={false} />;
  await act(async () => root.render(settings(false)));
  expect(button('Coach check-in (demo)')).toBeUndefined();
  await act(async () => root.render(settings(true)));
  await act(async () => button('Coach check-in (demo)')!.click());
  expect(onNavigate).toHaveBeenCalledWith('coach');
});

it('opens the coach check-in from the development settings sheet', async () => {
  vi.spyOn(Capacitor, 'isNativePlatform').mockReturnValue(false);
  let sequence = 0;
  const store = createWorkoutStore(createWorkoutRepository(new IDBFactory()), { id: () => `test-${++sequence}`, now: () => 1000 });
  await store.getState().load();
  await act(async () => root.render(<App workouts={store} />));
  await settle();
  if (button('Skip intro')) await act(async () => button('Skip intro')!.click());
  await act(async () => button('Settings')!.click());
  await act(async () => button('Coach check-in (demo)')!.click());
  await settle();
  expect(container.querySelector('h1')?.textContent).toBe('Coach check-in');
  expect(container.querySelector('.app-toolbar')?.textContent).toContain('Coach check-in');
});
