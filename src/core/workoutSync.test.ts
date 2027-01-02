import { describe, expect, it } from 'vitest';
import { emptyWorkoutData } from './workouts';
import { mergeWorkoutSync, sameSyncData, syncSnapshot, validateSharedSnapshot } from './workoutSync';
import { fillToLibraryLimit, worstCaseLibrary, worstCaseWorkout } from '../../tests/libraryLimit';
import type { BodyEntry } from '@/types/body';
import type { Workout, WorkoutData, WorkoutExercise, WorkoutGoal, WorkoutRoutine, WorkoutSet } from '@/types/workout';

const set = (id: string, reps = 8, weight = 50): WorkoutSet => ({ id, reps, weight });
const exercise = (id: string, name: string, sets: WorkoutSet[], more: Partial<WorkoutExercise> = {}): WorkoutExercise => ({ id, name, sets, ...more });
function workout(id = 'w', weight = 50, finishedAt: number | null = 20): Workout {
  return { id, name: `Workout ${id}`, unit: 'kg', startedAt: 10, finishedAt, exercises: [exercise('e', 'Bench press', [set('s', 8, weight)])] };
}
const withExercises = (exercises: WorkoutExercise[], more: Partial<Workout> = {}): Workout => ({ ...workout(), exercises, ...more });
function library(...history: Workout[]): WorkoutData { return { ...emptyWorkoutData(), history }; }
const training = (active: Workout): WorkoutData => ({ ...library(), active });
const only = (data: WorkoutData) => data.history[0] ?? data.active!;
const setIds = (value: Workout) => value.exercises.map(item => item.sets.map(entry => entry.id));

describe('what may leave this device', () => {
  const body: BodyEntry = { id: 'b', date: 1000, weight: 80, unit: 'kg' };
  const full: WorkoutData = { ...library(workout()), bodyLog: [body], about: { name: 'Sam', birthYear: 1990 }, training: { goal: 'muscle' } };
  it('removes the body log and personal details and keeps training answers', () => {
    const sent = syncSnapshot(full);
    expect(sent).toEqual({ ...library(workout()), training: { goal: 'muscle' } });
    expect(JSON.stringify(sent)).not.toMatch(/bodyLog|about|Sam|1990/);
    expect(sameSyncData(full, { ...library(workout()), training: { goal: 'muscle' } })).toBe(true);
  });
  it('ignores body data in a snapshot stored or synced by an earlier version', () => {
    const earlier = { ...full }; delete earlier.about; delete earlier.training;
    expect(validateSharedSnapshot({ revision: 3, data: { ...earlier, version: 6 } })).toEqual({ revision: 3, data: library(workout()) });
  });
  it("keeps this device's own body data through a merge and never takes the cloud's", () => {
    const cloud = { ...library(workout(), workout('c')), bodyLog: [{ ...body, id: 'other' }] };
    const merged = mergeWorkoutSync(full, full, cloud).data;
    expect(merged.bodyLog).toEqual([body]);
    expect(merged.about).toEqual({ name: 'Sam', birthYear: 1990 });
    expect(merged.history).toHaveLength(2);
    expect(mergeWorkoutSync(library(), library(), cloud).data).not.toHaveProperty('bodyLog');
  });
});

describe('three-way workout synchronization', () => {
  it('merges independent device and cloud additions and keeps the local revision', () => {
    const result = mergeWorkoutSync(library(), { ...library(workout('a')), revision: 7 }, library(workout('b')));
    expect(result.data.history.map(w => w.id)).toEqual(['a', 'b']);
    expect(result.data.revision).toBe(7);
  });
  it('takes a one-sided edit whole', () => {
    const base = library(workout());
    const cloud = library({ ...workout(), unit: 'lb', exercises: [{ ...workout().exercises[0], targetReps: 12 }] });
    expect(mergeWorkoutSync(base, base, cloud).data.history).toEqual(cloud.history);
    expect(mergeWorkoutSync(base, cloud, base).data.history).toEqual(cloud.history);
  });
  it('recognizes equal records regardless of JSON object property order', () => {
    const cloud = library(JSON.parse(JSON.stringify(workout(), ['exercises', 'sets', 'weight', 'reps', 'id', 'name', 'unit', 'finishedAt', 'startedAt'])));
    expect(sameSyncData(mergeWorkoutSync(library(), library(workout()), cloud).data, library(workout()))).toBe(true);
  });
  it.each(['device', 'cloud'] as const)('carries a deletion made on the %s', side => {
    const base = library(workout());
    expect(mergeWorkoutSync(base, side === 'device' ? library() : base, side === 'cloud' ? library() : base).data.history).toEqual([]);
  });
  it('keeps an edit when the other side deleted the record', () => {
    const base = library(workout()), edited = library(workout('w', 60));
    expect(mergeWorkoutSync(base, library(), edited).data.history).toEqual(edited.history);
    expect(mergeWorkoutSync(base, edited, library()).data.history).toEqual(edited.history);
  });
  it('recognizes its own earlier write when that write was never confirmed', () => {
    const base = library(workout()), device = library(workout('w', 60), workout('new'));
    const cloud = syncSnapshot(mergeWorkoutSync(base, device, base).data);
    expect(sameSyncData(mergeWorkoutSync(base, device, cloud).data, cloud)).toBe(true);
  });
  it('gives both devices the same library whichever syncs first', () => {
    const base = library(workout('a'), workout('b'));
    const one = library(workout('a', 55), workout('b'), workout('c')), two = library(workout('a'), workout('d'));
    const cloud = syncSnapshot(mergeWorkoutSync(base, one, base).data);
    const second = mergeWorkoutSync(base, two, cloud).data;
    const first = mergeWorkoutSync(cloud, one, syncSnapshot(second)).data;
    expect(sameSyncData(first, second)).toBe(true);
    expect(first.history.map(w => w.id)).toEqual(['a', 'c', 'd']);
  });
  it('keeps exercise notes whose names match object properties', () => {
    const notes = (value: string): Record<string, string> => JSON.parse(`{"__proto__":"${value}","constructor":"Slow"}`);
    const base = { ...library(), exerciseNotes: notes('Brace') };
    const merged = mergeWorkoutSync(base, base, { ...library(), exerciseNotes: notes('Breathe') }).data;
    expect(Object.entries(merged.exerciseNotes!)).toEqual(expect.arrayContaining([['__proto__', 'Breathe'], ['constructor', 'Slow']]));
  });
  it('merges training answers one by one and keeps this device\'s on a clash', () => {
    const base = { ...library(), training: { goal: 'muscle' as const, daysPerWeek: 3 } };
    const device = { ...library(), training: { goal: 'strength' as const, daysPerWeek: 3 } };
    const cloud = { ...library(), training: { goal: 'fitness' as const, daysPerWeek: 4, coachVoice: 'calm' as const } };
    expect(mergeWorkoutSync(base, device, cloud).data.training).toEqual({ goal: 'strength', daysPerWeek: 4, coachVoice: 'calm' });
    expect(mergeWorkoutSync(base, library(), base).data).not.toHaveProperty('training');
  });
  it('merges the exercises not to suggest one by one, and ends the same on both devices', () => {
    const marked = (...avoid: string[]) => ({ ...library(), ...(avoid.length ? { training: { avoid } } : {}) });
    const merge = (...sides: [WorkoutData, WorkoutData, WorkoutData]) => mergeWorkoutSync(...sides).data.training?.avoid;
    // One side takes a mark off while the other adds one.
    const first = mergeWorkoutSync(marked('Dip', 'Lunge'), marked('Dip', 'Skull crusher'), marked('Dip', 'Lunge', 'Plank')).data;
    expect(first.training?.avoid).toEqual(['Dip', 'Plank', 'Skull crusher']);
    expect(merge(marked('Dip', 'Lunge', 'Plank'), marked('Dip', 'Lunge', 'Plank'), first)).toEqual(first.training?.avoid);
    expect(mergeWorkoutSync(marked('Dip'), marked(), marked('Dip')).data).not.toHaveProperty('training');
    const many = (word: string) => Array.from({ length: 150 }, (_, i) => `${word} ${i}`);
    expect(merge(marked(), marked(...many('A')), marked(...many('B')))).toHaveLength(200);
  });
  it('keeps routine order and this device\'s version when both sides changed one routine', () => {
    const routine: WorkoutRoutine = { id: 'r', name: 'Upper', unit: 'kg', exercises: [{ id: 'a', name: 'Bench press' }, { id: 'b', name: 'Row' }] };
    const base = { ...library(), routines: [routine] };
    const cloud = { ...library(), routines: [{ ...routine, exercises: [...routine.exercises].reverse() }] };
    expect(mergeWorkoutSync(base, { ...base, history: [workout()] }, cloud).data.routines).toEqual(cloud.routines);
    expect(mergeWorkoutSync(base, { ...library(), routines: [{ ...routine, name: 'Push' }] }, cloud).data.routines![0].name).toBe('Push');
  });
  it('keeps the newer of two goals for one exercise, on either device', () => {
    const goal: WorkoutGoal = { id: 'g1', name: 'Bench press', unit: 'kg', weight: 100, reps: 5, createdAt: 1 };
    const older = { ...library(), goals: [goal] }, newer = { ...library(), goals: [{ ...goal, id: 'g2', weight: 110, createdAt: 2 }] };
    expect(mergeWorkoutSync(library(), older, newer).data.goals).toEqual(newer.goals);
    expect(mergeWorkoutSync(library(), newer, older).data.goals).toEqual(newer.goals);
  });
  it('rejects unknown media fields and unsupported library bounds on every input', () => {
    for (let index = 0; index < 3; index++) {
      const args: WorkoutData[] = [library(), library(), library()];
      args[index] = { ...library(), video: 'private' } as WorkoutData;
      expect(() => mergeWorkoutSync(args[0], args[1], args[2])).toThrow();
    }
    expect(() => syncSnapshot(library(...Array.from({ length: 1001 }, (_, i) => workout(`w${i}`))))).toThrow();
  });
  it('explains when merging device and cloud records would exceed a library limit', () => {
    const many = Array.from({ length: 1000 }, (_, index) => workout(`w-${index}`));
    expect(() => mergeWorkoutSync(library(), library(...many), library(workout('cloud'))))
      .toThrow(/Merging these would exceed the limit of 1000 finished workouts\. Nothing was changed\./);
    // Only what syncs counts here, so the body log is left out before filling.
    const shared = worstCaseLibrary(0); Reflect.deleteProperty(shared, 'bodyLog');
    const filled = fillToLibraryLimit(shared as typeof shared & { bodyLog: never }, worstCaseWorkout) as WorkoutData;
    expect(() => mergeWorkoutSync(emptyWorkoutData(), filled, library(worstCaseWorkout(9_999) as Workout)))
      .toThrow(/Merging these would exceed the workout log's storage limit\. Nothing was changed\./);
  });
});

describe('one workout changed on two devices', () => {
  it('keeps the sets logged on both', () => {
    const base = training(withExercises([exercise('e', 'Bench press', [set('s')])], { finishedAt: null }));
    const device = training(withExercises([exercise('e', 'Bench press', [set('s'), set('mine')]), exercise('row', 'Row', [])], { finishedAt: null }));
    const cloud = training(withExercises([exercise('e', 'Bench press', [set('s'), set('theirs')]), exercise('dip', 'Dip', [set('d')])], { finishedAt: null }));
    const merged = only(mergeWorkoutSync(base, device, cloud).data);
    expect(merged.exercises.map(item => item.id).sort()).toEqual(['dip', 'e', 'row']);
    expect(merged.exercises.find(item => item.id === 'e')!.sets.map(item => item.id).sort()).toEqual(['mine', 's', 'theirs']);
  });
  it('merges different fields and keeps this device\'s value for the same one', () => {
    const base = library(workout());
    const merged = only(mergeWorkoutSync(base, library({ ...workout('w', 55), name: 'Push' }), library({ ...workout('w', 60), name: 'Chest', note: 'Slept well' })).data);
    expect(merged).toMatchObject({ name: 'Push', note: 'Slept well' });
    expect(merged.exercises[0].sets).toEqual([set('s', 8, 55)]);
  });
  it('never mixes one device\'s reps with the other\'s weight', () => {
    const merged = only(mergeWorkoutSync(library(workout()), library(withExercises([exercise('e', 'Bench press', [set('s', 10, 50)])])),
      library(withExercises([exercise('e', 'Bench press', [set('s', 8, 70)])]))).data);
    expect(merged.exercises[0].sets).toEqual([set('s', 10, 50)]);
  });
  it('carries a removed set and keeps the other side\'s order change', () => {
    const base = library(withExercises([exercise('a', 'A', [set('1'), set('2')]), exercise('b', 'B', [set('3')])]));
    const device = library(withExercises([exercise('a', 'A', [set('1')]), exercise('b', 'B', [set('3')])]));
    const cloud = library(withExercises([exercise('b', 'B', [set('3')]), exercise('a', 'A', [set('1'), set('2')])]));
    for (const merged of [mergeWorkoutSync(base, device, cloud), mergeWorkoutSync(base, cloud, device)]) {
      expect(only(merged.data).exercises.map(item => item.id)).toEqual(['b', 'a']);
      expect(setIds(only(merged.data))).toEqual([['3'], ['1']]);
    }
  });
  it('finishes a workout another device finished and keeps the sets still arriving here', () => {
    const base = training(workout('w', 50, null));
    const finished = mergeWorkoutSync(base, base, library(workout())).data;
    expect(finished.active).toBeNull(); expect(finished.history).toEqual([workout()]);
    const device = training(withExercises([exercise('e', 'Bench press', [set('s'), set('late')]), exercise('empty', 'Row', [])], { finishedAt: null }));
    const merged = mergeWorkoutSync(base, device, library(workout())).data;
    expect(merged.active).toBeNull();
    expect(only(merged)).toMatchObject({ finishedAt: 20 });
    expect(setIds(only(merged))).toEqual([['s', 'late']]);
  });
  it('undoes a superset that the merge split, and keeps its exercises', () => {
    const pair = [exercise('a', 'A', [set('1')], { superset: 'g' }), exercise('b', 'B', [set('2')], { superset: 'g' })];
    const base = library(withExercises(pair));
    const device = library(withExercises([pair[0], pair[1], exercise('c', 'C', [set('3')])]));
    const cloud = library(withExercises([{ ...pair[0], superset: undefined } as WorkoutExercise, exercise('b', 'B', [set('2')])].map(item => {
      const plain = { ...item }; delete plain.superset; return plain;
    })));
    const merged = only(mergeWorkoutSync(base, device, cloud).data);
    expect(merged.exercises.map(item => [item.id, item.superset])).toEqual([['a', undefined], ['b', undefined], ['c', undefined]]);
  });
  it('keeps this device\'s workout when the two versions cannot be combined', () => {
    const base = library(workout()), device = library(workout('w', 55)), cloud = library({ ...workout('w', 120), unit: 'lb' });
    expect(mergeWorkoutSync(base, device, cloud).data.history).toEqual(device.history);
  });
  it('keeps the logged side when one device switched an empty exercise to timed', () => {
    const open = (item: WorkoutExercise) => training(withExercises([item], { finishedAt: null }));
    const base = open(exercise('p', 'Plank', []));
    const timed = open(exercise('p', 'Plank', [], { timed: true })), logged = open(exercise('p', 'Plank', [set('s')]));
    expect(mergeWorkoutSync(base, timed, logged).data.active!.exercises).toEqual(logged.active!.exercises);
    expect(mergeWorkoutSync(base, logged, timed).data.active!.exercises).toEqual(logged.active!.exercises);
  });
});

describe('two unfinished workouts', () => {
  const older = { ...workout('old', 50, null), startedAt: 100 }, newer = { ...workout('new', 60, null), startedAt: 200 };
  it.each([['here', older, newer], ['elsewhere', newer, older]] as const)('continues the newer one and moves the older one %s to History', (_where, mine, theirs) => {
    const result = mergeWorkoutSync(library(), training(mine), training(theirs));
    expect(result.data.active).toEqual(newer);
    // Its real end is unknown, so no length is invented.
    expect(result.data.history).toEqual([{ ...older, finishedAt: 100 }]);
    expect(result.movedToHistory?.id).toBe('old');
  });
  it('drops the older one only when nothing was logged in it', () => {
    const result = mergeWorkoutSync(library(), training({ ...older, exercises: [exercise('e', 'Bench press', [])] }), training(newer));
    expect(result.data).toMatchObject({ active: newer, history: [] });
    expect(result.movedToHistory).toBeNull();
  });
});
describe('sets that do not fit in one workout', () => {
  const many = (prefix: string, count: number) => Array.from({ length: count }, (_, index) => set(`${prefix}${index}`));
  const allSets = (data: WorkoutData) => data.history.flatMap(item => setIds(item).flat()).sort();
  it('keeps them in a workout of their own, and every device ends with the same library', () => {
    const base = library(withExercises([exercise('e', 'Bench press', many('s', 60))]));
    const one = library(withExercises([exercise('e', 'Bench press', [...many('s', 60), ...many('one', 30)])]));
    const two = library(withExercises([exercise('e', 'Bench press', [...many('s', 60), ...many('two', 30)])]));
    const everything = [...many('s', 60), ...many('one', 30), ...many('two', 30)].map(item => item.id).sort();
    // The first device has synced. The second merges, and the first then takes the result.
    const merged = syncSnapshot(mergeWorkoutSync(base, two, one).data);
    expect(merged.history.map(item => item.id)).toEqual(['w', 'w-more1']);
    expect(allSets(merged)).toEqual(everything);
    expect(sameSyncData(mergeWorkoutSync(one, one, merged).data, merged)).toBe(true);
  });
  it.each([36, 69, 70, 71, 80])('keeps every set of a workout whose ID has %i characters', length => {
    const version = (sets: WorkoutSet[]) => library({ ...withExercises([exercise('e', 'Bench press', sets)]), id: 'w'.repeat(length) });
    const merged = mergeWorkoutSync(version(many('s', 80)), version([...many('s', 80), ...many('one', 15)]), version([...many('s', 80), ...many('two', 15)])).data;
    expect(new Set(allSets(merged)).size).toBe(110); expect(allSets(merged)).toHaveLength(110);
  });
  it('counts a set once when one device corrects it while another moves it to its own workout', () => {
    const base = library(withExercises([exercise('e', 'Bench press', many('s', 60))]));
    const one = library(withExercises([exercise('e', 'Bench press', [...many('s', 60), ...many('one', 30)])]));
    const two = library(withExercises([exercise('e', 'Bench press', [...many('s', 60), ...many('two', 30)])]));
    const moved = syncSnapshot(mergeWorkoutSync(base, two, one).data);
    const corrected = library(withExercises([exercise('e', 'Bench press', [...many('s', 60), set('one0', 12), ...many('one', 30).slice(1), ...many('late', 10)])]));
    const merged = syncSnapshot(mergeWorkoutSync(one, corrected, moved).data), ids = allSets(merged);
    expect(ids).toHaveLength(130); expect(new Set(ids).size).toBe(130);
    expect(merged.history.flatMap(item => item.exercises[0].sets).find(item => item.id === 'one0')!.reps).toBe(12);
    expect(sameSyncData(mergeWorkoutSync(moved, moved, merged).data, merged)).toBe(true);
  });
  it('does not bring back a set that was removed here', () => {
    const base = library(withExercises([exercise('e', 'Bench press', many('s', 60))]));
    const here = library(withExercises([exercise('e', 'Bench press', [...many('s', 60).slice(1), ...many('one', 41)])]));
    const cloud = library(withExercises([exercise('e', 'Bench press', [...many('s', 60), ...many('two', 30)])]));
    const merged = mergeWorkoutSync(base, here, cloud).data;
    expect(allSets(merged)).not.toContain('s0');
    expect(allSets(merged)).toHaveLength(130);
  });
  it('keeps sets logged in another unit in a workout with that unit', () => {
    const base = library(workout()), here = library(workout('w', 55));
    const cloud = library({ ...withExercises([exercise('e', 'Bench press', [set('s'), set('late', 5, 120)])]), unit: 'lb' });
    const { history } = mergeWorkoutSync(base, here, cloud).data;
    expect(history).toEqual([...here.history, expect.objectContaining({ id: 'w-more1', unit: 'lb' })]);
    expect(setIds(history[1])).toEqual([['late']]);
  });
});
describe('text the server cannot store', () => {
  it('replaces a NUL and half an emoji, which would stop every workout from syncing, and nothing else', () => {
    const sent = (name: string) => syncSnapshot(library({ ...workout(), name })).history[0].name;
    expect(sent('Push\u0000day')).toBe('Push\uFFFDday');
    expect(sent('Legs \ud83d')).toBe('Legs \uFFFD');
    for (const name of ['Legs 💪', 'C:\\u0000', 'a \\ud83d b', 'Tab\tand "quotes"', 'Übung 日本']) expect(sent(name)).toBe(name);
  });
});
