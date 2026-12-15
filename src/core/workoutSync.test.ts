import { describe, expect, it } from 'vitest';
import { emptyWorkoutData } from './workouts';
import { hasSyncConflicts, mergeWorkoutSync, syncRemovalCount, syncRemovals, syncReplacementList, syncReplacements, syncSnapshot } from './workoutSync';
import { fillToLibraryLimit, worstCaseLibrary, worstCaseWorkout } from '../../tests/libraryLimit';
import type { BodyEntry } from '@/types/body';
import type { Workout, WorkoutData, WorkoutGoal, WorkoutRoutine } from '@/types/workout';

function workout(id = 'w', weight = 50, finishedAt: number | null = 20): Workout {
  return { id, name: `Workout ${id}`, unit: 'kg', startedAt: 10, finishedAt,
    exercises: [{ id: 'e', name: 'Bench press', sets: [{ id: 's', reps: 8, weight }] }] };
}
function library(...history: Workout[]): WorkoutData { return { ...emptyWorkoutData(), history }; }

describe('three-way workout synchronization', () => {
  it('merges independent device and cloud additions without depending on local revisions', () => {
    const result = mergeWorkoutSync(library(), { ...library(workout('a')), revision: 7 }, library(workout('b')));
    expect(result.conflicts).toEqual([]);
    expect(result.data.history.map(w => w.id)).toEqual(['a', 'b']);
    expect(result.data.revision).toBe(7);
  });
  it('takes a one-sided edit and preserves units, targets and actual sets', () => {
    const base = library(workout());
    const cloud = library({ ...workout(), unit: 'lb', exercises: [{ ...workout().exercises[0], targetReps: 12 }] });
    expect(mergeWorkoutSync(base, base, cloud).data.history).toEqual(cloud.history);
  });
  it('recognizes equal records regardless of JSON object property order', () => {
    const cloud = library(JSON.parse(JSON.stringify(workout(), ['exercises', 'sets', 'weight', 'reps', 'id', 'name', 'unit', 'finishedAt', 'startedAt'])));
    expect(mergeWorkoutSync(library(), library(workout()), cloud).conflicts).toEqual([]);
  });
  it('requires an explicit choice for concurrent edits', () => {
    const args = [library(workout()), library(workout('w', 55)), library(workout('w', 60))] as const;
    const result = mergeWorkoutSync(...args);
    expect(result.conflicts).toMatchObject([{ key: 'workout/w', name: 'Workout w', device: { exercises: expect.any(Array) }, cloud: { exercises: expect.any(Array) } }]);
    expect(mergeWorkoutSync(...args, { 'workout/w': 'cloud' }).data.history[0].exercises[0].sets[0].weight).toBe(60);
    expect(mergeWorkoutSync(...args, { 'workout/w': 'device' }).data.history[0].exercises[0].sets[0].weight).toBe(55);
  });
  it.each(['device', 'cloud'] as const)('propagates an unchanged record deletion from %s', side => {
    const base = library(workout());
    const result = mergeWorkoutSync(base, side === 'device' ? library() : base, side === 'cloud' ? library() : base);
    expect(result.data.history).toEqual([]); expect(result.conflicts).toEqual([]);
  });
  it('detects edit-versus-delete and honors a deliberate deletion choice', () => {
    const args = [library(workout()), library(), library(workout('w', 60))] as const;
    expect(mergeWorkoutSync(...args).conflicts[0].device).toBeNull();
    expect(mergeWorkoutSync(...args, { 'workout/w': 'device' }).data.history).toEqual([]);
    expect(mergeWorkoutSync(...args, { 'workout/w': 'cloud' }).data.history).toHaveLength(1);
  });
  it('treats first-sync collisions as conflicts instead of overwriting records', () => {
    expect(mergeWorkoutSync(library(), library(workout()), library(workout('w', 70))).conflicts).toHaveLength(1);
  });
  it('moves the same active workout to history when the other device finishes it', () => {
    const base = { ...library(), active: workout('w', 50, null) };
    const merged = mergeWorkoutSync(base, base, library(workout()));
    expect(merged.data.active).toBeNull(); expect(merged.data.history).toHaveLength(1);
  });
  it('rejects two different active workouts without silently dropping either', () => {
    expect(() => mergeWorkoutSync(library(), { ...library(), active: workout('a', 50, null) },
      { ...library(), active: workout('b', 50, null) })).toThrow(/two different active workouts/i);
  });
  it('merges routine changes independently and preserves exercise order', () => {
    const routine = { id: 'r', name: 'Upper', unit: 'kg' as const, exercises: [{ id: 'a', name: 'Bench press' }, { id: 'b', name: 'Row' }] };
    const base = { ...library(), routines: [routine] };
    const cloud = { ...library(), routines: [{ ...routine, exercises: [...routine.exercises].reverse() }] };
    const result = mergeWorkoutSync(base, { ...base, history: [workout()] }, cloud);
    expect(result.data.routines).toEqual(cloud.routines); expect(result.data.history).toHaveLength(1);
  });
  it('detects routine deletion versus edit separately from workout IDs', () => {
    const routine = { id: 'w', name: 'Upper', unit: 'kg' as const, exercises: [{ id: 'e', name: 'Bench press' }] };
    const base = { ...library(workout()), routines: [routine] };
    const cloud = { ...base, routines: [{ ...routine, name: 'Updated' }] };
    expect(mergeWorkoutSync(base, library(workout()), cloud).conflicts).toMatchObject([{ key: 'routine/w' }]);
  });
  it('recovers an uncertain prior remote write by recognizing the already-merged values', () => {
    const base = library(workout()); const device = library(workout('w', 60), workout('new'));
    const cloud = syncSnapshot(mergeWorkoutSync(base, device, base).data);
    const retry = mergeWorkoutSync(base, device, cloud);
    expect(retry.conflicts).toEqual([]); expect(retry.data.history).toHaveLength(2);
  });
  it('lists a second goal conflict that only a choice reveals, and keeps chosen conflicts listed', () => {
    const goal = { id: 'g1', name: 'Bench press', unit: 'kg' as const, weight: 100, reps: 5, createdAt: 1 };
    // The device replaced its goal with a new one for the same exercise; the cloud edited the old one.
    const args = [{ ...library(), goals: [goal] }, { ...library(), goals: [{ ...goal, id: 'g2', weight: 110, createdAt: 2 }] },
      { ...library(), goals: [{ ...goal, weight: 105 }] }] as const;
    const sameExercise = 'goal-key/["Bench press","kg",false]';
    expect(mergeWorkoutSync(...args).listed.goalConflicts.map(conflict => conflict.key)).toEqual(['goal/g1']);
    const chosen = mergeWorkoutSync(...args, { 'goal/g1': 'cloud' });
    expect(chosen.goalConflicts.map(conflict => conflict.key)).toEqual([sameExercise]);
    expect(chosen.listed.goalConflicts.map(conflict => conflict.key)).toEqual(['goal/g1', sameExercise]);
    const done = mergeWorkoutSync(...args, { 'goal/g1': 'cloud', [sameExercise]: 'cloud' });
    expect(hasSyncConflicts(done)).toBe(false);
    expect(done.listed.goalConflicts.map(conflict => conflict.key)).toEqual(['goal/g1', sameExercise]);
    expect(done.data.goals).toEqual([{ ...goal, weight: 105 }]);
  });
  it('rejects unknown media fields and unsupported library bounds on every input', () => {
    for (let index = 0; index < 3; index++) {
      const args: WorkoutData[] = [library(), library(), library()];
      args[index] = { ...library(), video: 'private' } as WorkoutData;
      expect(() => mergeWorkoutSync(args[0], args[1], args[2])).toThrow();
    }
    expect(() => syncSnapshot({ ...library(), history: Array.from({ length: 1001 }, (_, i) => workout(`w${i}`)) })).toThrow();
  });
  it('explains when merging device and cloud records would exceed a library limit', () => {
    const many = Array.from({ length: 1000 }, (_, index) => workout(`w-${index}`));
    expect(() => mergeWorkoutSync(library(), library(...many), library(workout('cloud'))))
      .toThrow(/Merging these would exceed the limit of 1000 finished workouts\. Nothing was changed\./);
    const large = fillToLibraryLimit(worstCaseLibrary(0), worstCaseWorkout) as WorkoutData;
    expect(() => mergeWorkoutSync(emptyWorkoutData(), large, library(workout('cloud'))))
      .toThrow(/Merging these would exceed the workout log's storage limit\. Nothing was changed\./);
  });
});

describe('records a sync merge removes from this device', () => {
  const routine: WorkoutRoutine = { id: 'r', name: 'Upper', unit: 'kg', exercises: [{ id: 'e', name: 'Bench press' }] };
  const goal: WorkoutGoal = { id: 'g', name: 'Bench press', unit: 'kg', weight: 100, reps: 5, createdAt: 1 };
  const body: BodyEntry = { id: 'b', date: 1000, weight: 80, unit: 'kg' };
  const none = { active: null, workouts: [], routines: [], goals: [], bodyEntries: [], exerciseNotes: [] };

  it('reports nothing when the merge only adds and edits records', () => {
    const base = { ...library(workout('a')), routines: [routine] };
    const device = { ...base, goals: [goal] };
    const cloud = { ...library(workout('a', 60), workout('b', 50, 30)), routines: [{ ...routine, name: 'Upper A' }] };
    const removals = syncRemovals(device, mergeWorkoutSync(base, device, cloud).data);
    expect(removals).toEqual(none);
    expect(syncRemovalCount(removals)).toBe(0);
  });
  it('names every kind of record deleted elsewhere by ID, with the record itself', () => {
    const active = workout('now', 50, null);
    const device: WorkoutData = { ...library(workout('old', 50, 30), workout('kept')), active, routines: [routine], goals: [goal],
      bodyLog: [body], exerciseNotes: { 'Bench press': 'Elbows in', Row: 'Pause' } };
    const cloud = { ...library(workout('kept')), exerciseNotes: { Row: 'Pause' } };
    const removals = syncRemovals(device, mergeWorkoutSync(device, device, cloud).data);
    expect(removals).toEqual({ active, workouts: [workout('old', 50, 30)], routines: [routine], goals: [goal], bodyEntries: [body],
      exerciseNotes: ['Bench press'] });
    expect(syncRemovalCount(removals)).toBe(6);
  });
  it('does not report an active workout that another device finished', () => {
    const base = { ...library(), active: workout('w', 50, null) };
    expect(syncRemovals(base, mergeWorkoutSync(base, base, library(workout())).data)).toEqual(none);
  });
  it('keeps workout and routine IDs apart', () => {
    const base = { ...library(workout('x')), routines: [{ ...routine, id: 'x' }] };
    const removals = syncRemovals(base, mergeWorkoutSync(base, base, library(workout('x'))).data);
    expect(removals).toEqual({ ...none, routines: [{ ...routine, id: 'x' }] });
  });
  it('follows conflict choices: keeping a deletion reports the record, keeping an edit does not', () => {
    const device = library(workout('w', 55));
    const args = [library(workout()), device, library()] as const;
    expect(syncRemovals(device, mergeWorkoutSync(...args).data)).toEqual(none);
    expect(syncRemovals(device, mergeWorkoutSync(...args, { 'workout/w': 'device' }).data)).toEqual(none);
    expect(syncRemovals(device, mergeWorkoutSync(...args, { 'workout/w': 'cloud' }).data)).toEqual({ ...none, workouts: [workout('w', 55)] });
  });
  it('reports the device goal dropped by keeping the cloud goal for the same exercise', () => {
    const device = { ...library(), goals: [goal] };
    const cloud = { ...library(), goals: [{ ...goal, id: 'g2', weight: 110, createdAt: 2 }] };
    const choice = 'goal-key/["Bench press","kg",false]';
    expect(syncRemovals(device, mergeWorkoutSync(library(), device, cloud, { [choice]: 'device' }).data)).toEqual(none);
    expect(syncRemovals(device, mergeWorkoutSync(library(), device, cloud, { [choice]: 'cloud' }).data)).toEqual({ ...none, goals: [goal] });
  });
  it('finds removed notes whose exercise names match object properties', () => {
    const notes: Record<string, string> = JSON.parse('{"__proto__":"Brace","constructor":"Slow","toString":"Pause"}');
    const device = { ...library(), exerciseNotes: notes };
    const removals = syncRemovals(device, mergeWorkoutSync(device, device, { ...library(), exerciseNotes: { toString: 'Pause' } }).data);
    expect(removals).toEqual({ ...none, exerciseNotes: ['__proto__', 'constructor'] });
  });
  it('counts records kept by ID whose content the merge takes from the cloud', () => {
    const notes = (value: string): Record<string, string> => JSON.parse(`{"__proto__":"${value}","Row":"Pause"}`);
    const device: WorkoutData = { ...library(workout('a'), workout('b')), routines: [routine], goals: [goal], bodyLog: [body],
      exerciseNotes: notes('Brace') };
    expect(syncReplacements(device, mergeWorkoutSync(device, device, device).data)).toBe(0);
    const cloud: WorkoutData = { ...library(workout('a', 60), workout('b')), routines: [{ ...routine, name: 'Upper A' }],
      goals: [{ ...goal, weight: 105 }], bodyLog: [{ ...body, weight: 79 }], exerciseNotes: notes('Slow') };
    expect(syncReplacements(device, mergeWorkoutSync(device, device, cloud).data)).toBe(5);
    // The list holds this device's versions, the ones a lifter knows, so the preview can name what is replaced.
    expect(syncReplacementList(device, mergeWorkoutSync(device, device, cloud).data)).toEqual({ active: null, workouts: [workout('a')],
      routines: [routine], goals: [goal], bodyEntries: [body], exerciseNotes: ['__proto__'] });
  });
  it('does not count a removal, an addition or this device\'s own kept edit as a replacement', () => {
    const base = library(workout('a'), workout('b'));
    const device = library(workout('a', 55), workout('b'));
    const merged = mergeWorkoutSync(base, device, library(workout('a'), workout('c'))).data;
    expect(syncRemovals(device, merged)).toEqual({ ...none, workouts: [workout('b')] });
    expect(syncReplacements(device, merged)).toBe(0);
    expect(syncReplacementList(device, merged)).toEqual(none);
  });
  it('counts an active workout that another device finished as replaced, not removed', () => {
    const base = { ...library(), active: workout('w', 50, null) };
    const merged = mergeWorkoutSync(base, base, library(workout())).data;
    expect(syncRemovals(base, merged)).toEqual(none);
    expect(syncReplacements(base, merged)).toBe(1);
    expect(syncReplacementList(base, merged)).toEqual({ ...none, active: base.active });
  });
});
