import { expect, it } from 'vitest';
import type { PersonalDetails, TrainingSetup } from '@/types/training';
import type { Workout, WorkoutData, WorkoutExercise } from '@/types/workout';
import type { HealthReading, HealthWorkout } from './health';
import { climb, goalPlan, goalsFrom, PATHS, type GoalPlan, type Stage } from './goalPath';
import { dateKey, GOAL_PATHS, joinMemories, NO_MEMORY, parseMitraMemory, writeMitraMemory, type GoalPathId, type MitraMemory } from './mitraMemory';
import { emptyWorkoutData } from './workouts';

const DAY = 86_400_000, NOW = new Date(2027, 0, 2, 12).getTime();
let id = 0;
type Row = readonly [name: string, amount: number, weight?: number];
const workout = (ago: number, rows: readonly Row[], timed = false): Workout => { const at = NOW - ago * DAY; return { id: `w${id++}`, name: 'Day', unit: 'kg', startedAt: at - 1000, finishedAt: at,
  exercises: rows.map(([name, amount, weight = 0]): WorkoutExercise => ({ id: `e${id++}`, name, ...(weight ? {} : { bodyweight: true as const }), ...(timed ? { timed: true as const } : {}), sets: [{ id: `s${id++}`, weight, ...(timed ? { seconds: amount } : { reps: amount }) }] })) }; };
/** Long ago, so that it only says which unit the person uses. */
const KG = workout(200, [['Face pull', 10, 10]]);
const run = (ago: number, metres: number, kind: HealthWorkout['kind'] = 'run'): HealthWorkout => ({ id: `h${id++}`, kind, start: NOW - ago * DAY, end: NOW - ago * DAY + 1_800_000, seconds: 1800, metres, source: 'Watch', app: 'watch' });
const health = (...workouts: HealthWorkout[]): HealthReading => ({ from: NOW - 90 * DAY, readAt: NOW, daily: {}, sleep: [], mindful: [], workouts, failed: [] });
const plan = (path: GoalPathId, { history = [], about, training, reading = null, now = NOW, from, ...memory }: { history?: readonly Workout[]; about?: PersonalDetails; training?: TrainingSetup; reading?: HealthReading | null; now?: number; from?: number } & Partial<MitraMemory> = {}) =>
  goalPlan({ data: { ...emptyWorkoutData(), history: [...history, KG], ...(about ? { about } : {}), ...(training ? { training } : {}) } as WorkoutData, memory: { path: { id: path, ...(from === undefined ? {} : { from }) }, ...memory }, now, health: reading });
const at = (made: GoalPlan, stage: Stage) => made.stages.find(item => item.stage === stage)?.goals ?? [];
const text = (made: GoalPlan, stage: Stage, goal: string) => at(made, stage).find(item => item.id.startsWith(goal))?.text;
const squats = (weeks = 12) => Array.from({ length: weeks }, (_, i) => workout((weeks - 1 - i) * 7 + 1, [['Back squat', 5, 90 + i]]));

it('gives every path an easy week and something bigger by the end of the year', () => {
  expect(PATHS.map(path => path.id)).toEqual([...GOAL_PATHS]);
  for (const path of GOAL_PATHS) for (const history of [[], squats()]) {
    const made = plan(path, { history });
    expect(made.stages.map(({ stage }) => stage), path).toEqual(['week', 'soon', 'season', 'year'].filter(stage => at(made, stage as Stage).length));
    expect(at(made, 'week').length, path).toBeLessThanOrEqual(2); expect(at(made, 'year').length + at(made, 'soon').length, path).toBeGreaterThan(1);
    expect(new Date(made.stages.at(-1)!.date!).toDateString(), path).toBe('Fri Dec 31 2027');
  }
});
it('sets different goals for different people', () => {
  expect(new Set(GOAL_PATHS.map(path => JSON.stringify(plan(path).stages))).size).toBe(GOAL_PATHS.length);
  expect(text(plan('run'), 'year', 'run')).toBe('Run 10K'); expect(text(plan('swim'), 'year', 'swim')).toBe('Swim 750 m in one session'); expect(text(plan('yoga'), 'year', 'stand')).toBe('Hold a handstand for 5 seconds');
});
it('always climbs, and stops at the top', () => {
  const table = [[0, 2, 5, 10], [5, 6, 10, 20]] as const;
  for (let now = 0; now < 20; now += .5) { const goals = climb(now, table, 1, 20).filter(goal => goal !== undefined); goals.reduce((before, goal) => { expect(goal).toBeGreaterThan(before); return goal; }, now); }
  expect(climb(20, table, 1, 20)).toEqual([undefined, undefined, undefined]);
});
it('follows the longest recorded run, and ticks off the next one', () => {
  const before = plan('run', { reading: health(run(20, 5200)) });
  expect([text(before, 'soon', 'run'), text(before, 'season', 'run'), text(before, 'year', 'run')]).toEqual(['Run 6 km', 'Run 10K', 'Run a half marathon']);
  const after = plan('run', { reading: health(run(20, 5200), run(3, 6050)) }), goal = at(after, 'soon').find(item => item.id === 'run')!;
  expect(goal).toMatchObject({ text: 'Run 6 km', done: true }); expect(before.asksDistance).toBeUndefined();
  expect(at(after, 'season').find(item => item.id === 'run')).toMatchObject({ done: false, soFar: 'Longest so far: 6 km' });
});
it('takes the person’s word for a distance only while nothing is recorded', () => {
  expect(plan('run').asksDistance).toBe('run'); expect(text(plan('run', { from: 10_000 }), 'year', 'run')).toBe('Run a half marathon');
  const recorded = plan('run', { from: 10_000, reading: health(run(20, 3000)) }); expect(text(recorded, 'soon', 'run')).toBe('Run 3.5 km'); expect(recorded.asksDistance).toBeUndefined();
});
it('keeps people under 18 at 10K and under 16 at 5K', () => {
  const most = (birthYear: number) => text(plan('run', { from: 21_100, about: { birthYear } }), 'year', 'run');
  expect([most(2012), most(2011), most(2010), most(2009)]).toEqual(['Run 5K', 'Run 10K', 'Run 10K', 'Run a marathon']);
});
it('adds no more than a quarter to a run by the month’s end, and no training run past 20 miles', () => {
  for (let from = 2000; from <= 42_000; from += 500) {
    const made = plan('run', { reading: health(run(20, from)) }), metres = (stage: Stage) => { const said = text(made, stage, 'run'); return !said ? undefined : said === 'Run a marathon' ? 42_200 : said === 'Run a half marathon' ? 21_100 : Number(/([\d.]+) ?k/i.exec(said)![1]) * 1000; };
    const soon = metres('soon'), season = metres('season');
    if (soon) expect(soon / from, String(from)).toBeLessThanOrEqual(1.25);
    for (const goal of [soon, season]) if (goal && goal !== 42_200) expect(goal, String(from)).toBeLessThanOrEqual(32_000);
    if (from < 16_000) expect(metres('year'), String(from)).toBeLessThanOrEqual(21_100);
  }
});
it('sends nobody into the water or upside down without a warning', () => {
  expect(at(plan('swim'), 'week').find(item => item.id === 'swim')!.note).toContain('lifeguard');
  expect(at(plan('yoga'), 'week').find(item => item.id === 'stand')!.text).toBe('Hold a downward dog for 20 seconds');
  expect(at(plan('yoga'), 'week').find(item => item.id === 'stand')!.note).toContain('glaucoma');
});
it('sets lifts from the log, and keeps them while the month goes on', () => {
  const history = squats(), goals = plan('lift', { history }), later = plan('lift', { history: [...history, workout(0, [['Back squat', 5, 104]])], now: NOW + 3 * DAY });
  expect(text(goals, 'soon', 'lift kg Back')).toMatch(/^Back squat, [\d.]+ kg for 5 reps$/); expect(text(later, 'soon', 'lift kg Back')).toBe(text(goals, 'soon', 'lift kg Back'));
  const weights = (['week', 'soon', 'season', 'year'] as const).map(stage => Number(/([\d.]+) kg/.exec(text(goals, stage, 'lift kg Back')!)![1])); expect(weights).toEqual([...weights].sort((a, b) => a - b)); expect(weights[0]).toBeLessThan(101);
  const reached = plan('lift', { history: [...history, workout(0, [['Back squat', 5, weights[1]]])] }); expect(at(reached, 'soon')[0]).toMatchObject({ done: true });
});
it('uses height and weight for a first lift, by adults only', () => {
  const about = { birthYear: 2000, height: 180, lengthUnit: 'cm', weight: 80, unit: 'kg', figure: 'man' } as const, squat = (made: GoalPlan) => at(made, 'year').find(item => item.id.startsWith('lift kg Back'));
  expect(squat(plan('run', { about }))).toMatchObject({ text: 'Back squat, 80 kg for 5 reps', note: 'Worked out from your age, height and weight.' });
  expect(squat(plan('run', { about: { ...about, weight: 160 } }))!.text).toBe('Back squat, 80 kg for 5 reps');
  expect(squat(plan('run', { about: { ...about, figure: 'woman', weight: 60 } }))!.text).toBe('Back squat, 45 kg for 5 reps');
  expect([1990, 1980, 1970, 1955].map(birthYear => squat(plan('run', { about: { ...about, birthYear } }))!.text)).toEqual(['Back squat, 70 kg for 5 reps', 'Back squat, 65 kg for 5 reps', 'Back squat, 55 kg for 5 reps', 'Back squat, 50 kg for 5 reps']);
  for (const birthYear of [2012, undefined]) expect(squat(plan('run', { about: { ...about, birthYear } }))!.text).toBe('Do back squat in 50 workouts');
});
it('leaves out what hurts or is not wanted, and says so', () => {
  const sore = plan('run', { about: { injuries: ['Knees'] } });
  expect(JSON.stringify(sore.stages)).not.toMatch(/Run |squat/); expect(sore.waiting[0]).toBe('You marked your knees as sore, so goals that load them wait until you mark them better.');
  expect(JSON.stringify(plan('yoga', { about: { injuries: ['Wrists'] } }).stages)).not.toMatch(/handstand|push-up|plank/i);
  expect(JSON.stringify(plan('desk', { training: { avoid: ['Pull-up'] } }).stages)).not.toContain('pull-up');
});
it('lets the week go while life is in the way', () => {
  const made = plan('lift', { life: { kind: 'exams', from: dateKey(NOW), until: dateKey(NOW + 5 * DAY), train: 'shorter' } });
  expect(at(made, 'week')).toEqual([]); expect(made.waiting[0]).toContain('Exams until Thursday, so this week has no goal');
});
it('counts pull-ups done without help only', () => {
  const helped = { ...workout(20, [['Pull-up', 8]]), exercises: [{ id: 'x', name: 'Pull-up', bodyweight: true as const, sets: [{ id: 'y', reps: 8, weight: -20 }] }] };
  expect(text(plan('athlete', { history: [helped] }), 'year', 'pull')).toBe('Do 1 pull-up'); expect(text(plan('athlete', { history: [workout(20, [['Pull-up', 5]])] }), 'year', 'pull')).toBe('Do 10 pull-ups');
});
it('knows holds by their seconds', () => { expect(text(plan('yoga', { history: [workout(20, [['Handstand', 12], ['Plank', 60]], true)] }), 'year', 'stand')).toBe('Hold a handstand for 30 seconds'); });
it('fixes goals two weeks before a month ends', () => {
  const day = (month: number, date: number) => dateKey(goalsFrom(new Date(2027, month, date, 13).getTime()));
  expect([day(0, 2), day(0, 16), day(0, 17), day(1, 20)]).toEqual(['2026-12-17', '2026-12-17', '2027-01-17', '2027-02-14']);
});
it('remembers the path, and refuses a broken one', () => {
  const memory: MitraMemory = { ...NO_MEMORY, path: { id: 'run', from: 5000 } };
  expect(parseMitraMemory(writeMitraMemory(memory))).toEqual(memory); expect(joinMemories(memory, NO_MEMORY).path).toEqual(memory.path);
  for (const path of [{ id: 'chess' }, { id: 'run', from: -1 }, null]) expect(() => parseMitraMemory(JSON.stringify({ version: 1, ...NO_MEMORY, path }))).toThrow('could not be read');
});
it('keeps a new lifter’s goals still until the month is over', () => {
  const start = new Date(2027, 0, 4, 12).getTime(), logs = Array.from({ length: 14 }, (_, i) => ({ ...workout(0, [['Back squat', 5, 60 + i]]), startedAt: start + i * 3.5 * DAY - 1, finishedAt: start + i * 3.5 * DAY }));
  const seen = new Set<string | undefined>();
  for (let now = new Date(2027, 0, 20, 12).getTime(); now < new Date(2027, 1, 14, 11).getTime(); now += DAY) seen.add(text(plan('lift', { history: logs.filter(log => log.finishedAt! <= now), now }), 'soon', 'lift kg Back'));
  expect(seen.size).toBe(1); expect([...seen][0]).toContain('kg for 5 reps');
});
it('holds its dates still as long as the goals', () => {
  const ends = (now: Date) => plan('swim', { now: now.getTime() }).stages.map(({ date }) => date && dateKey(date));
  expect(ends(new Date(2027, 6, 30))).toEqual(ends(new Date(2027, 7, 13))); expect(ends(new Date(2027, 2, 31, 12))).toEqual(ends(new Date(2027, 3, 1, 12)));
});
it('never ticks a run with a walk, and always when it is run as written', () => {
  const run1 = (reading: HealthReading, more = {}) => at(plan('run', { from: 5000, reading, ...more }), 'week').find(item => item.id === 'run')!;
  expect(run1(health(run(0, 4000, 'walk'))).done).toBe(false); expect(run1(health(run(0, 2600))).done).toBe(true);
  const pounds = goalPlan({ data: { ...emptyWorkoutData(), about: { weight: 170, unit: 'lb' } }, memory: { path: { id: 'run', from: 1000 } }, now: NOW, health: health(run(3, 1609)) });
  expect(at(pounds, 'soon').find(item => item.id === 'run')).toMatchObject({ text: 'Run 1 mi', done: true });
});
it('keeps every goal inside its limits', () => {
  expect(at(plan('run', { from: 21_100, about: { birthYear: 2010 } }), 'week').find(item => item.id === 'run')!.text).toBe('Run 5K');
  // 1.5 kg more twice a week for twenty weeks.
  const steep = Array.from({ length: 41 }, (_, i) => workout((40 - i) * 3.5 + 1, [['Back squat', 5, 52.5 + i * 1.5]])), fixed = Math.max(...steep.filter(log => log.finishedAt! <= goalsFrom(NOW)).map(log => log.exercises[0].sets[0].weight)), most = Number(/([\d.]+) kg/.exec(text(plan('lift', { history: steep }), 'year', 'lift kg Back')!)![1]);
  expect(most).toBeLessThanOrEqual(fixed * 1.4); expect(most).toBeGreaterThan(fixed * 1.3);
  expect(JSON.stringify(plan('trainer', { about: { injuries: ['Shoulders'] } }).stages)).not.toMatch(/push-up|pull-up/i);
  expect(JSON.stringify(plan('yoga', { training: { avoid: ['Handstand'] } }).stages)).not.toContain('handstand');
});

it('keeps the handstand caution, whatever the log says', () => {
  for (const history of [[], [workout(1, [['Wall handstand', 5]], true)], [workout(20, [['Handstand', 12]], true)]])
    expect(at(plan('yoga', { history }), 'week').find(item => item.id === 'stand')!.note).toContain('glaucoma');
});
it('never writes the same distance twice, and doing what it says counts', () => {
  for (const unit of ['lb', 'kg'] as const) for (const kind of ['run', 'swim'] as const) for (let metres = 100; metres < (kind === 'run' ? 32_000 : 5000); metres += 130) {
    const goals = goalPlan({ data: { ...emptyWorkoutData(), about: { weight: 80, unit } }, memory: { path: { id: kind } }, now: NOW, health: health(run(20, metres, kind)) });
    const texts = (['soon', 'season', 'year'] as const).flatMap(stage => at(goals, stage).filter(item => item.id === kind).map(item => item.text));
    expect(new Set(texts).size, `${kind} from ${metres} m in ${unit}: ${texts.join()}`).toBe(texts.length);
  }
  const ran = (metres: number) => goalPlan({ data: { ...emptyWorkoutData(), about: { weight: 80, unit: 'kg' } }, memory: { path: { id: 'run' } }, now: NOW, health: health(run(20, 7240), run(1, metres)) });
  const words = at(ran(1), 'soon').find(item => item.id === 'run')!.text, km = Number(/[\d.]+/.exec(words)![0]);
  expect(at(ran(km * 1000), 'soon').find(item => item.id === 'run')).toMatchObject({ text: words, done: true });
});
it('never finishes the season’s pull-up practice before the month’s', () => {
  const old = Array.from({ length: 25 }, (_, i) => workout(40 + i * 3, [['Lat pulldown', 10, 40]])), goals = plan('desk', { history: old });
  expect(at(goals, 'soon').find(item => item.id === 'pull')).toMatchObject({ done: false });
  expect(at(goals, 'season').find(item => item.id === 'pull')).toMatchObject({ text: 'Practise pull-ups in 40 workouts', done: false, soFar: '25 so far' });
});
it('says someone is there only once they are', () => {
  const near = plan('desk', { history: [workout(20, [['Pull-up', 19]])] }), year = at(near, 'year').find(item => item.id === 'pull')!;
  expect(year).toMatchObject({ text: 'Do 20 pull-ups', done: false }); expect(year.note).toBeUndefined(); expect(at(near, 'soon').some(item => item.id === 'pull')).toBe(false);
  expect(at(plan('desk', { history: [workout(20, [['Pull-up', 20]])] }), 'year').find(item => item.id === 'pull')!.note).toContain('You’re there');
});
