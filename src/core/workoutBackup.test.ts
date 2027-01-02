import { expect, it } from 'vitest';
import type { Workout, WorkoutData, WorkoutRoutine } from '@/types/workout';
import { emptyWorkoutData, validateFileLibrary } from './workouts';
import { createWorkoutBackup, MAX_BACKUP_BYTES, mergeWorkoutBackup, parseWorkoutBackup } from './workoutBackup';
import { measureLibraryJson } from './librarySize';
import { createRescueFile } from './libraryRescue';
import { createRoutineShare } from './routineShare';
import { fillToLibraryLimit, worstCaseLibrary, worstCaseWorkout } from '../../tests/libraryLimit';

function workout(id: string, finishedAt: number | null = 20): Workout {
  return { id, name: 'Upper 💪', unit: 'kg', startedAt: 10, finishedAt,
    exercises: [{ id: 'exercise', name: 'Bench press', targetSets: 3, targetReps: 8,
      sets: [{ id: 'set', reps: 8, weight: 22.125 }] }] };
}
function routine(id: string): WorkoutRoutine {
  return { id, name: 'Upper', unit: 'lb', exercises: [{ id: 'entry', name: 'Row', targetReps: 12 }] };
}
function library(overrides: Partial<WorkoutData> = {}): WorkoutData {
  return { ...emptyWorkoutData(), ...overrides };
}
function backup(data: WorkoutData) { return parseWorkoutBackup(createWorkoutBackup(data, 1000)); }

it('round-trips history, active workout, routines, targets, units and exact values', () => {
  const data = library({ revision: 99, active: workout('active', null), history: [workout('done')], routines: [routine('r')] });
  const text = createWorkoutBackup(data, 1000);
  expect(JSON.parse(text)).toMatchObject({ format: 'gymbro-ai-workout-backup', version: 1, exportedAt: 1000 });
  expect(parseWorkoutBackup(text).data).toEqual(data);
  expect(createWorkoutBackup(data, 1000)).toBe(text);
});
it('supports empty libraries and strict legacy v1 data without adding defaults', () => {
  expect(backup(library()).data).toEqual(library());
  const legacy = { format: 'gymbro-ai-workout-backup', version: 1, exportedAt: 0,
    data: { version: 1, revision: 7, active: null, history: [] } };
  expect(parseWorkoutBackup(JSON.stringify(legacy)).data).toEqual(library({ revision: 7 }));
});
it.each(['', '{', 'null', '[]', '{"format":"other"}'])('rejects malformed backup text %s', text => {
  expect(() => parseWorkoutBackup(text)).toThrow();
});
it('rejects unsupported envelopes and unknown or media-bearing fields', () => {
  const good = { format: 'gymbro-ai-workout-backup', version: 1, exportedAt: 1000, data: library() };
  for (const bad of [
    { ...good, format: 'other' }, { ...good, version: 2 }, { ...good, exportedAt: -1 },
    { ...good, exportedAt: 8.64e15 + 1 }, { ...good, video: 'blob:private' },
    { ...good, data: { ...library(), pose: [] } },
    { ...good, data: { ...library(), history: [{ ...workout('w'), video: 'secret' }] } },
  ]) expect(() => parseWorkoutBackup(JSON.stringify(bad))).toThrow();
  expect(() => createWorkoutBackup(library(), NaN)).toThrow();
});
it('rejects excessive file text and invalid library data before merge', () => {
  expect(() => parseWorkoutBackup(' '.repeat(4 * 1024 * 1024 + 1))).toThrow(/4 MiB/);
  expect(() => parseWorkoutBackup('界'.repeat(1_400_000))).toThrow(/4 MiB/);
  expect(() => createWorkoutBackup(library({ history: [workout('same'), workout('same')] }), 0)).toThrow();
});
it('merges additions with destination revision and preserves inputs', () => {
  const current = library({ revision: 4, history: [workout('local')], routines: [routine('local-r')] });
  const incoming = backup(library({ revision: 900, active: workout('active', null),
    history: [workout('remote')], routines: [routine('remote-r')] }));
  const snapshot = JSON.stringify([current, incoming]);
  const result = mergeWorkoutBackup(current, incoming);
  expect(result).toMatchObject({ addedWorkouts: 1, addedRoutines: 1, addedActive: true, duplicates: 0 });
  expect(result.data.revision).toBe(4);
  expect(result.data.history.map(w => w.id)).toEqual(['local', 'remote']);
  expect(result.data.active).toEqual(incoming.data.active);
  expect(result.data.routines).toHaveLength(2);
  expect(JSON.stringify([current, incoming])).toBe(snapshot);
});
it('skips identical records regardless of object property order and returns the current no-op object', () => {
  const current = library({ revision: 2, active: workout('active', null), history: [workout('done')], routines: [routine('r')] });
  const reordered = JSON.parse(JSON.stringify(current), (_key, value) =>
    value && !Array.isArray(value) && typeof value === 'object' ? Object.fromEntries(Object.entries(value).reverse()) : value);
  const result = mergeWorkoutBackup(current, backup(reordered));
  expect(result).toMatchObject({ addedWorkouts: 0, addedRoutines: 0, addedActive: false, duplicates: 3 });
  expect(result.data).toBe(current);
});
it('keeps the saved version of a record the backup holds differently, names it and adds the rest', () => {
  const current = library({ history: [workout('done')], routines: [routine('r')] });
  const changedWorkout = { ...workout('done'), name: 'Changed' };
  const result = mergeWorkoutBackup(current, backup(library({ history: [workout('new'), changedWorkout], routines: [{ ...routine('r'), unit: 'kg' }, routine('r2')] })));
  expect(result).toMatchObject({ addedWorkouts: 1, addedRoutines: 1, duplicates: 0 });
  expect(result.data.history).toEqual([workout('done'), workout('new')]);
  expect(result.data.routines).toEqual([routine('r'), routine('r2')]);
  expect(result.differing).toEqual(['workout "Upper 💪" dated 1970-01-01', 'routine "Upper"']);
  // With nothing to add, the saved library is returned unchanged.
  const nothing = mergeWorkoutBackup(current, backup(library({ history: [changedWorkout] })));
  expect(nothing.data).toBe(current); expect(nothing.differing).toHaveLength(1);
});
it('treats changed exercise order as another version', () => {
  const source = { ...workout('done'), exercises: [workout('done').exercises[0],
    { id: 'row', name: 'Row', sets: [{ id: 'row-set', reps: 5, weight: 0 }] }] };
  expect(mergeWorkoutBackup(library({ history: [source] }), backup(library({
    history: [{ ...source, exercises: [...source.exercises].reverse() }],
  }))).differing).toHaveLength(1);
});
it('rejects different active workouts, and keeps the saved one when a workout is open on one side and finished on the other', () => {
  expect(() => mergeWorkoutBackup(library({ active: workout('a', null) }), backup(library({ active: workout('b', null) })))).toThrow(/active workout/i);
  for (const [mine, theirs] of [[library({ active: workout('w', null) }), library({ history: [workout('w')] })],
    [library({ history: [workout('w')] }), library({ active: workout('w', null) })]]) {
    const result = mergeWorkoutBackup(mine, backup(theirs));
    expect(result.data).toBe(mine); expect(result.differing).toHaveLength(1);
  }
});
it('keeps an identical active workout object while adding history', () => {
  const current = library({ active: workout('a', null) });
  const result = mergeWorkoutBackup(current, backup(library({ active: workout('a', null), history: [workout('done')] })));
  expect(result.data.active).toBe(current.active);
  expect(result.duplicates).toBe(1);
});
it('rejects aggregate count and final-size overflow with a merge explanation', () => {
  const full = library({ history: Array.from({ length: 1000 }, (_, index) => workout(`w-${index}`)) });
  expect(() => mergeWorkoutBackup(full, backup(library({ history: [workout('new')] }))))
    .toThrow(/Merging these would exceed the limit of 1000 finished workouts\. Nothing was changed\./);
  const large = fillToLibraryLimit(worstCaseLibrary(9), worstCaseWorkout) as WorkoutData;
  const incoming = backup(library({ history: [workout('one-more')] }));
  expect(() => mergeWorkoutBackup(large, incoming))
    .toThrow(/Merging these would exceed the workout log's storage limit\. Nothing was changed\./);
});
it('exports a library at the size limit to a backup file that restore accepts', () => {
  const large = fillToLibraryLimit(worstCaseLibrary(9), worstCaseWorkout) as WorkoutData;
  const text = createWorkoutBackup(large, 8.64e15);
  expect(new TextEncoder().encode(text).byteLength).toBe(measureLibraryJson(JSON.stringify(large)).backupBytes);
  expect(new TextEncoder().encode(text).byteLength).toBeLessThanOrEqual(MAX_BACKUP_BYTES);
  expect(parseWorkoutBackup(text).data).toEqual(large);
});
it('rejects aggregate routine overflow and supports maximum numeric values', () => {
  const full = library({ routines: Array.from({ length: 100 }, (_, index) => routine(`r-${index}`)) });
  expect(() => mergeWorkoutBackup(full, backup(library({ routines: [routine('new')] })))).toThrow();
  const extreme = { ...workout('max', 8.64e15), exercises: [{ id: 'e', name: 'Bench',
    sets: [{ id: 's', reps: 1000, weight: 10000 }, { id: 'zero', reps: 1, weight: 0 }] }] };
  expect(backup(library({ history: [extreme] })).data.history[0]).toEqual(extreme);
});
it('says a backup file itself is over a limit rather than that the log is full', () => {
  const wrap = (data: unknown) => JSON.stringify({ format: 'gymbro-ai-workout-backup', version: 1, exportedAt: 1000, data });
  const many = library({ history: Array.from({ length: 1001 }, (_, index) => workout(`w-${index}`)) });
  expect(() => parseWorkoutBackup(wrap(many)))
    .toThrow('This file has more than 1000 finished workouts, the most a workout log holds. Nothing was changed.');
  const large = fillToLibraryLimit(worstCaseLibrary(9), worstCaseWorkout);
  expect(() => parseWorkoutBackup(wrap({ ...large, revision: 10 })))
    .toThrow("This file is larger than the workout log's storage limit. Nothing was changed.");
});
it('names the date of a differing workout, since repeated routine workouts share a name', () => {
  const startedAt = new Date(2025, 0, 2, 12).getTime();
  const saved = { ...workout('w'), name: 'Push', startedAt, finishedAt: startedAt + 3_600_000 };
  const changed = { ...saved, exercises: [{ ...saved.exercises[0], sets: [{ id: 'set', reps: 9, weight: 22.125 }] }] };
  expect(mergeWorkoutBackup(library({ history: [saved] }), backup(library({ history: [changed] }))).differing).toEqual(['workout "Push" dated 2025-01-02']);
});
it('says where the app\'s other JSON files belong instead of calling them unsupported backups', () => {
  // Both are Sorma .json files a person can have beside their backups.
  expect(() => parseWorkoutBackup(createRoutineShare(routine('r')))).toThrow(
    'This is a shared Sorma routine, not a backup. Open it with Import routine file in Routines.');
  expect(() => parseWorkoutBackup(createRescueFile({ broken: true }, 1000))).toThrow(
    'This is a Sorma rescue file of data the app could not open. It is for repair by hand and cannot be restored. Choose a backup file.');
});
it('says a backup from a newer app or with damaged data is the file\'s problem, not the saved log\'s', () => {
  const envelope = (data: unknown) => JSON.stringify({ format: 'gymbro-ai-workout-backup', version: 1, exportedAt: 1000, data });
  // A phone on a newer app version can export a schema this device does not know yet.
  expect(() => parseWorkoutBackup(envelope({ ...library(), version: 9 }))).toThrow(
    'This backup comes from a newer version of Sorma. Update the app on this device, then restore it. Nothing was changed.');
  expect(() => parseWorkoutBackup(envelope(library({ history: [{ ...workout('w'), name: '' }] })))).toThrow(
    'This file has workout data that is not valid, so nothing was changed. Choose another file, such as an unedited backup.');
});
it('refuses a newer data format from a CSV, this device or the guest records with that source\'s own wording', () => {
  // Only a backup or the safety copy can come from a newer app, so these sources keep their invalid-data wording.
  const newer = { ...library(), version: 9 } as unknown as WorkoutData;
  expect(() => validateFileLibrary(newer, 'csv')).toThrow('This CSV has a workout the workout log cannot hold, for example more than ' +
    '100 sets of one exercise, more than 100 exercises, or a start before 1970 in UTC. Nothing was saved. ' +
    'Correct it in the source app and export again, or check the UTC offset.');
  expect(() => createWorkoutBackup(newer, 1000)).toThrow(
    'The workouts saved on this device did not pass the backup checks, so no backup was made. Nothing on this device was changed.');
  const guest = { format: 'gymbro-ai-workout-backup' as const, version: 1 as const, exportedAt: 1000, data: newer };
  expect(() => mergeWorkoutBackup(library(), guest, 'guest')).toThrow("The workouts saved here before you signed in did not pass the " +
    "workout log's checks, so they cannot be added. Nothing was changed.");
});
it('dates a differing overnight workout by its finish, the day History lists it under', () => {
  const startedAt = new Date(2025, 0, 2, 23, 30).getTime(), finishedAt = new Date(2025, 0, 3, 0, 40).getTime();
  const saved = { ...workout('w'), name: 'Late push', startedAt, finishedAt };
  const changed = { ...saved, exercises: [{ ...saved.exercises[0], sets: [{ id: 'set', reps: 9, weight: 22.125 }] }] };
  expect(mergeWorkoutBackup(library({ history: [saved] }), backup(library({ history: [changed] }))).differing).toEqual(['workout "Late push" dated 2025-01-03']);
  // An active workout has no finish yet, so its start date names it.
  const active = { ...saved, finishedAt: null };
  expect(mergeWorkoutBackup(library({ active }), backup(library({ active: { ...active, name: 'Late pull' } }))).differing).toEqual(['workout "Late push" dated 2025-01-02']);
});
it('blames this device\'s saved workouts, not a chosen file, when an export does not pass the backup checks', () => {
  // Saved workouts passed these checks when they were saved, so only a defect in the app reaches this.
  const device = 'The workouts saved on this device did not pass the backup checks, so no backup was made. Nothing on this device was changed.';
  expect(() => createWorkoutBackup(library({ history: [{ ...workout('w'), name: '' }] }), 1000)).toThrow(device);
  expect(() => createWorkoutBackup(library({ history: Array.from({ length: 1001 }, (_, index) => workout(`w-${index}`)) }), 1000)).toThrow(device);
  expect(() => createWorkoutBackup({ ...fillToLibraryLimit(worstCaseLibrary(9), worstCaseWorkout), revision: 10 }, 1000)).toThrow(device);
  // The same records still make a backup.
  expect(parseWorkoutBackup(createWorkoutBackup(library({ history: [workout('w')] }), 1000)).data.history).toHaveLength(1);
});
it('stops and names the saved record when records moved into an account differ', () => {
  const startedAt = new Date(2025, 0, 2, 12).getTime();
  const saved = { ...workout('w'), name: 'Push', startedAt, finishedAt: startedAt + 3_600_000 };
  const changed = { ...saved, exercises: [{ ...saved.exercises[0], sets: [{ id: 'set', reps: 9, weight: 22.125 }] }] };
  const merge = (current: WorkoutData, incoming: WorkoutData) => () => mergeWorkoutBackup(current, backup(incoming), 'guest');
  expect(merge(library({ history: [saved] }), library({ history: [changed] }))).toThrow(
    'Your account already has a different version of workout "Push" dated 2025-01-02. Nothing was changed.');
  // The name saved here is the one the person can find.
  expect(merge(library({ history: [{ ...saved, name: 'Push A' }] }), library({ history: [saved] }))).toThrow(
    'Your account already has a different version of workout "Push A" dated 2025-01-02. Nothing was changed.');
  expect(merge(library({ routines: [routine('r')] }), library({ routines: [{ ...routine('r'), name: 'Upper B' }] })))
    .toThrow('Your account already has a different version of routine "Upper".');
  const goal = { id: 'g', name: 'Bench press', unit: 'kg' as const, weight: 100, reps: 5, createdAt: 1 };
  expect(merge(library({ goals: [goal] }), library({ goals: [{ ...goal, weight: 110 }] })))
    .toThrow('Your account already has a different version of goal "Bench press". Nothing was changed.');
});
it('names both versions when a CSV session differs from one imported earlier', () => {
  const startedAt = new Date(2025, 0, 2, 12).getTime(), nextDay = new Date(2025, 0, 3, 12).getTime();
  const saved = { ...workout('w'), name: 'Push', startedAt, finishedAt: startedAt + 3_600_000 };
  const merge = (incoming: Workout) => () => mergeWorkoutBackup(library({ history: [saved] }), backup(library({ history: [incoming] })), 'csv');
  expect(merge({ ...saved, note: 'Edited' })).toThrow('This CSV has a different version of workout "Push" dated 2025-01-02, which was imported earlier.');
  expect(merge({ ...saved, startedAt: nextDay, finishedAt: nextDay + 3_600_000 })).toThrow('This CSV\'s workout "Push" dated ' +
    '2025-01-03 is a different version of workout "Push" dated 2025-01-02, which was imported earlier. Nothing was saved.');
});
it('puts the sets only the safety copy has back into the saved workout', () => {
  const set = (id: string, reps: number) => ({ id, reps, weight: 100 });
  const saved = { ...workout('w'), name: 'Legs today', exercises: [{ id: 'e', name: 'Squat', sets: [set('a', 5), set('b', 6)] }] };
  const copied = { ...saved, name: 'Legs', exercises: [{ id: 'e', name: 'Squat', sets: [set('a', 9), set('b', 6), set('c', 7)] }] };
  const result = mergeWorkoutBackup(library({ history: [saved] }), backup(library({ history: [copied, workout('lost')] })), 'safety-copy');
  expect(result.data.history.map(item => item.id).sort()).toEqual(['lost', 'w']);
  const merged = result.data.history.find(item => item.id === 'w')!;
  // Where both have a value, the one open now stands.
  expect(merged.name).toBe('Legs today');
  expect(merged.exercises[0].sets.map(item => [item.id, item.reps])).toEqual([['a', 5], ['b', 6], ['c', 7]]);
  expect(result.differing).toHaveLength(1);
});
it('restores the sets of a workout that is still open from the safety copy', () => {
  const open = workout('w', null), more = { ...open, exercises: [{ ...open.exercises[0], sets: [...open.exercises[0].sets, { id: 'late', reps: 8, weight: 25 }] }] };
  const result = mergeWorkoutBackup(library({ active: open }), backup(library({ active: more })), 'safety-copy');
  expect(result.data.active?.exercises[0].sets.map(item => item.id)).toEqual(['set', 'late']);
});
it('says what to do about a different active workout for each source', () => {
  const current = library({ active: workout('a', null) }), incoming = backup(library({ active: workout('b', null) }));
  expect(() => mergeWorkoutBackup(current, incoming)).toThrow(
    'The backup contains a different active workout. Finish or discard the current workout before restoring it.');
  expect(() => mergeWorkoutBackup(current, incoming, 'guest')).toThrow(
    'Your account already has a workout open. Finish it, then try again. Nothing was changed.');
  expect(() => mergeWorkoutBackup(current, incoming, 'safety-copy')).toThrow('The safety copy holds a different active workout from ' +
    'the one open now, so it cannot be restored. Nothing was changed. Finish or discard the open workout, then restore the safety copy.');
  // parseWorkoutImport gives every workout a finish, so only a hand-made CSV merge reaches this.
  expect(() => mergeWorkoutBackup(current, incoming, 'csv')).toThrow('This CSV has an unfinished workout, and a different workout ' +
    'is active here. Nothing was saved. Finish or discard the active workout, then import the CSV again.');
});
it('takes only sets from the safety copy, never a setting or an end that was changed here', () => {
  const open = { ...workout('w', null), exercises: [{ id: 'e', name: 'Dip', sets: [{ id: 'a', reps: 5, weight: 10 }] }, { id: 'next', name: 'Row', sets: [] }] };
  const copied = { ...open, note: 'Old', finishedAt: 20, exercises: [{ id: 'e', name: 'Dip', bodyweight: true as const, sets: [{ id: 'a', reps: 5, weight: 10 }, { id: 'b', reps: 4, weight: 10 }] }] };
  const { data } = mergeWorkoutBackup(library({ active: open }), backup(library({ history: [copied] })), 'safety-copy');
  expect(data.history).toEqual([]);
  expect(data.active).toEqual({ ...open, exercises: [{ ...open.exercises[0], sets: copied.exercises[0].sets }, open.exercises[1]] });
});
it('keeps both kinds of set when an exercise counted reps in the safety copy and seconds here', () => {
  const held = { id: 'e', name: 'Plank', timed: true as const, sets: [{ id: 'a', seconds: 40, weight: 0 }] }, counted = { id: 'e', name: 'Plank', sets: [{ id: 'b', reps: 9, weight: 0 }] };
  for (const [mine, theirs] of [[held, counted], [counted, held]]) {
    const { data } = mergeWorkoutBackup(library({ history: [{ ...workout('w'), exercises: [mine] }] }), backup(library({ history: [{ ...workout('w'), exercises: [theirs] }] })), 'safety-copy');
    expect(data.history[0].exercises[0]).toEqual(mine);
    expect(data.history[0].exercises[1]).toMatchObject({ sets: theirs.sets });
  }
});
