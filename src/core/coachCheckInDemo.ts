/**
 * Synthetic data and a scripted stand-in model for the development-only coach check-in screen.
 * Nothing here reads a health store, calls a model or keeps data: the records are invented, and
 * the "model" returns a scripted answer so the screen can show both outcomes of requestCoachResponse.
 * The script's numbers and citations come from the request it receives, so a changed meal time
 * still gets a consistent answer and an unavailable interval is never cited.
 *
 * The example follows the cross-source design's meal-timing case: four comparable easy morning
 * runs, the last diary meal before each, a planned run and two coverage gaps. The records pass
 * through the same preparation as real data: buildCoachTrainingInput, with the meals going through
 * the nutrition adapter. Each run is paired explicitly with the meal logged last before it, and the
 * time between them is measured on the prepared request by measureLoggedMealTiming. When a pair
 * cannot be measured, for example because the meal has only a date, the run gets no interval and
 * its note says why.
 */
import { measureLoggedMealTiming, type MealTimingResult } from './coachMealTiming';
import { buildCoachTrainingInput } from './coachTrainingInput';
import type { AvailabilityGap, ModelInput, PreparedRecord } from './modelInput';
import {
  MODEL_RESPONSE_FORMAT, requestCoachResponse, type CoachModel, type CoachModelRequest, type CoachResult,
} from './modelResponse';
import type { NutritionEntry } from './nutritionEvidence';

export type CoachDemoScenario = 'accepted' | 'unknown-reference';

export const COACH_DEMO_SCENARIOS: ReadonlyArray<{ id: CoachDemoScenario; label: string; description: string }> = [
  { id: 'accepted', label: 'Accepted answer',
    description: 'The fake model cites only records GymBro sent, so its answer is shown.' },
  { id: 'unknown-reference', label: 'Bad citation',
    description: 'The fake model cites a record GymBro never sent, so GymBro shows only the records.' },
];

export const COACH_DEMO_REQUEST_ID = 'demo-meal-timing-1';
/** A short pause so the screen's loading state is visible; the fake model stops early when aborted. */
const DEMO_DELAY_MS = 250;

const zone = 'America/Chicago';
const minute = 60 * 1000;
const MEAL_GAP = 'time since last logged meal';
// Chicago is UTC-6 in December, so local midnight is 06:00 UTC.
const localTime = (day: number, hours: number, minutes = 0) => Date.UTC(2026, 11, day, hours + 6, minutes);

const watch = { origin: 'Sample watch', relay: 'Sample health store' };
const diary = { origin: 'Sample nutrition diary', relay: null };

// `mealDay` names the meal paired with each run: the last one logged before it.
const runs = [
  { day: 2, minutes: 42, effort: 4, mealDay: 1 },
  { day: 4, minutes: 45, effort: 7, mealDay: 3 },
  { day: 7, minutes: 43, effort: 4, mealDay: 6 },
  { day: 10, minutes: 46, effort: 8, mealDay: 9 },
];
const meals = [
  { day: 1, hours: 21, minutes: 0, label: 'Dinner', energy: 650 },
  { day: 3, hours: 17, minutes: 0, label: 'Dinner', energy: 820 },
  { day: 6, hours: 22, minutes: 0, label: 'Snack', energy: 250 },
  { day: 9, hours: 16, minutes: 30, label: 'Late lunch', energy: 700 },
];
const pad = (day: number) => String(day).padStart(2, '0');

/** The demo's invented records, in the forms the preparation stages accept. */
export interface CoachDemoRecords {
  runs: PreparedRecord[];
  meals: NutritionEntry[];
  plannedRun: PreparedRecord;
  gaps: AvailabilityGap[];
  /** Which meal each run is measured from. A pair is never inferred from labels or order. */
  mealPairs: { mealId: string; runId: string }[];
}

/** A fresh copy each call, so a test can change one record without affecting the demo. */
export function createCoachDemoRecords(): CoachDemoRecords {
  return {
    runs: runs.map(({ day, minutes, effort }, n): PreparedRecord => ({
      id: `run-dec-${pad(day)}`, domain: 'exercise', label: 'Easy run', status: 'recorded', note: null,
      source: { ...watch, sourceRecordId: `sample-run-${n + 1}` },
      time: { precision: 'interval', start: localTime(day, 6, 30), end: localTime(day, 6, 30) + minutes * minute, timeZone: zone },
      measurements: [
        { name: 'distance', value: 6, unit: 'km' },
        { name: 'duration', value: minutes, unit: 'min' },
        { name: 'perceived effort', value: effort, unit: 'of 10' },
      ],
    })),
    meals: meals.map(({ day, hours, minutes, label, energy }, n): NutritionEntry => ({
      id: `meal-dec-${pad(day)}`, label,
      // One meal reached the health store without saying which app logged it.
      source: n === 2 ? { origin: null, relay: 'Sample health store', sourceRecordId: null } : { ...diary, sourceRecordId: `sample-meal-${n + 1}` },
      time: { precision: 'instant', at: localTime(day, hours, minutes), timeZone: zone },
      nutrients: [{ name: 'energy', amount: energy, unit: 'kcal' }],
    })),
    plannedRun: {
      id: 'run-plan', domain: 'exercise', label: 'Planned easy run', status: 'planned', note: null,
      source: { origin: 'GymBro AI', relay: null, sourceRecordId: null },
      time: { precision: 'interval', start: localTime(13, 6, 30), end: localTime(13, 7, 15), timeZone: zone },
      measurements: [{ name: 'planned distance', value: 6, unit: 'km' }],
    },
    gaps: [
      { id: 'gap-diary-dec-08', domain: 'nutrition', reason: 'not-recorded', detail: 'The sample diary has no entries on this day.',
        source: diary, start: localTime(8, 0), end: localTime(9, 0) },
      { id: 'gap-check-in', domain: 'wellbeing', reason: 'not-connected',
        detail: 'No morning check-in was supplied, so how each run felt beforehand is unknown.',
        source: { origin: 'GymBro AI', relay: null }, start: localTime(1, 0), end: localTime(14, 0) },
    ],
    mealPairs: runs.map(({ day, mealDay }) => ({ mealId: `meal-dec-${pad(mealDay)}`, runId: `run-dec-${pad(day)}` })),
  };
}

/** The clause a run's note gives after "unavailable:" when its meal interval cannot be measured. */
export function unavailableMealTimingReason(timing: Exclude<MealTimingResult, { status: 'available' }>) {
  switch (timing.reason) {
    case 'meal-not-before-exercise': return 'the paired meal is not logged before the run starts.';
    case 'time-imprecise': return timing.evidence === 'meal' ? 'the paired meal has no exact time.' : 'the run has no exact start time.';
    case 'time-unreadable':
      return timing.evidence === 'meal' ? 'the paired meal\'s time could not be read.' : 'the run\'s start time could not be read.';
    case 'missing-evidence': return `the paired ${timing.evidence === 'meal' ? 'meal' : 'run'} is not in this request.`;
    case 'unexpected-domain':
    case 'not-recorded': return 'the pair is not a logged meal and a recorded run.';
    default: {
      // Fails type checking when a new reason has no text, instead of the note reading "undefined".
      const unhandled: never = timing;
      throw new Error(`No note text for the meal timing result ${JSON.stringify(unhandled)}.`);
    }
  }
}

/** Prepare the request the way a live check-in would, from the given records. */
export function buildCoachDemoInputFrom(records: CoachDemoRecords): ModelInput {
  // Measure on a first preparation, so the interval uses the same validated times the model sees.
  const prepared = prepareDemoRequest(records, records.runs);
  const refOf = (recordId: string) => prepared.evidence.find(item => item.recordId === recordId)?.ref;
  const timedRuns = records.runs.map(run => {
    const exerciseRef = refOf(run.id);
    const pair = records.mealPairs.find(({ runId }) => runId === run.id);
    if (!pair || !exerciseRef) return run;
    const mealRef = refOf(pair.mealId);
    const timing: MealTimingResult = mealRef
      ? measureLoggedMealTiming(prepared, { mealRef, exerciseRef })
      : { status: 'unavailable', reason: 'missing-evidence', evidence: 'meal' };
    if (timing.status === 'available') {
      // A tenth of an hour is six minutes, finer than any comparison the demo makes.
      const value = Math.round(timing.elapsedMs / (6 * minute)) / 10;
      return { ...run, measurements: [...run.measurements, { name: MEAL_GAP, value, unit: 'h' }] };
    }
    const note = `Time since last logged meal is unavailable: ${unavailableMealTimingReason(timing)}`;
    return { ...run, note: run.note === null ? note : `${run.note} ${note}` };
  });
  return prepareDemoRequest(records, timedRuns);
}

function prepareDemoRequest({ meals, plannedRun, gaps }: CoachDemoRecords, recordedRuns: PreparedRecord[]): ModelInput {
  return buildCoachTrainingInput({
    request: {
      question: 'Why did some of my recent easy morning runs feel harder than others?',
      range: { start: localTime(1, 0), end: localTime(14, 0) },
      targetRecordId: plannedRun.id,
    },
    nutrition: { request: { nutrients: ['energy'] }, entries: meals },
    prepared: [...recordedRuns, plannedRun],
    gaps,
  }).modelInput;
}

export function buildCoachDemoInput(): ModelInput {
  return buildCoachDemoInputFrom(createCoachDemoRecords());
}

/** What the scripted answer says about one run, read from the request rather than from the constants above. */
interface RunFacts { ref: string; effort: number; hours: number | undefined }

/** "7 and 8", or one number when both runs have the same value. */
const both = (first: number, second: number) => first === second ? `${first}` : `${first} and ${second}`;

/**
 * One sentence about a pair of runs: their efforts, then the hours since the meal before each.
 * An interval the request does not carry is called unavailable, never estimated.
 */
function pairSentence(pair: [RunFacts, RunFacts], subject: (efforts: string) => string, meal: string) {
  // Lower effort first, so the efforts and hours read in the same order.
  const [a, b] = [...pair].sort((x, y) => x.effort - y.effort || (x.hours ?? Infinity) - (y.hours ?? Infinity));
  const who = subject(both(a.effort, b.effort));
  if (a.hours !== undefined && b.hours !== undefined) return `${who} came ${both(a.hours, b.hours)} hours after ${meal}.`;
  if (a.hours === undefined && b.hours === undefined) return `${who}: the time since a logged meal is unavailable for both.`;
  const [known, unknown] = a.hours !== undefined ? [a, b] : [b, a];
  const name = (run: RunFacts) => a.effort === b.effort ? (run === known ? 'one' : 'the other') : `the one rated ${run.effort}`;
  return `${who}: ${name(known)} came ${known.hours} hours after your last logged meal, and the time since a logged `
    + `meal is unavailable for ${name(unknown)}.`;
}

function demoAnswer({ requestId, input }: CoachModelRequest, scenario: CoachDemoScenario) {
  const find = (recordId: string) => input.evidence.find(item => item.recordId === recordId);
  const ref = (recordId: string) => find(recordId)!.ref;
  const facts = (recordId: string): RunFacts => {
    const item = find(recordId)!;
    const value = (name: string) => item.measurements.find(measurement => measurement.name === name)?.value;
    return { ref: item.ref, effort: value('perceived effort')!, hours: value(MEAL_GAP) };
  };
  const [run02, run04, run07, run10] = runs.map(({ day }) => facts(`run-dec-${pad(day)}`));
  // A meal the request does not carry cannot be cited.
  const mealRefs = meals.flatMap(({ day }) => find(`meal-dec-${pad(day)}`)?.ref ?? []);
  const comparison = [run02.ref, run04.ref, run07.ref, run10.ref, ...mealRefs];
  const hardest = [run04, run10] as [RunFacts, RunFacts];
  const text = [
    pairSentence(hardest, efforts => `The two runs you rated hardest (${efforts} out of 10)`, 'your last logged meal'),
    // "One" refers back to a meal only when the first sentence gave a time after one.
    pairSentence([run02, run07], efforts => `The two you rated ${efforts} out of 10`,
      hardest.some(run => run.hours !== undefined) ? 'one' : 'your last logged meal'),
    'Distance was the same and pace was similar on all four.',
  ].join(' ');
  return {
    format: MODEL_RESPONSE_FORMAT, version: 1, requestId, status: 'answer',
    statements: [
      ...[run04, run10, run02, run07].map(run => ({ kind: 'observation', ref: run.ref, measurement: 'perceived effort' })),
      // Only an interval the request carries can be cited; a withheld one is explained by its run's note.
      ...hardest.flatMap(run => run.hours === undefined ? [] : [{ kind: 'observation', ref: run.ref, measurement: MEAL_GAP }]),
      { kind: 'inference',
        // The scripted fault: a reference outside the request, which the checker must refuse.
        refs: scenario === 'unknown-reference' ? [...comparison, 'E99'] : comparison,
        text },
      { kind: 'inference', refs: [run04.ref, run10.ref],
        text: 'Four runs are too few to tell whether meal timing causes the difference. Without a morning '
          + 'check-in, how you felt before each run is unknown, and that could explain it as well.' },
      { kind: 'suggestion', refs: [ref('run-plan'), run04.ref, run10.ref],
        text: 'If you want to test this, eat a small snack before Sunday\'s planned easy run and rate how it '
          + 'feels afterwards.' },
      ...input.gaps.map(gap => ({ kind: 'gap', ref: gap.ref })),
    ],
  };
}

export function createFakeCoachModel(scenario: CoachDemoScenario, delayMs = 0): CoachModel {
  return (request, signal) => new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve(demoAnswer(request, scenario));
    }, delayMs);
    const onAbort = () => { clearTimeout(timer); reject(signal.reason); };
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

export async function runCoachDemo(scenario: CoachDemoScenario, signal?: AbortSignal):
  Promise<{ input: ModelInput; result: CoachResult }> {
  const input = buildCoachDemoInput();
  const result = await requestCoachResponse(input, createFakeCoachModel(scenario, DEMO_DELAY_MS),
    { requestId: COACH_DEMO_REQUEST_ID, signal });
  return { input, result };
}
