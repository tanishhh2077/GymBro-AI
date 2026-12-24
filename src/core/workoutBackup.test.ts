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
it('rejects different values with the same workout or routine ID atomically', () => {
  const current = library({ history: [workout('done')], routines: [routine('r')] });
  const changedWorkout = { ...workout('done'), name: 'Changed' };
  expect(() => mergeWorkoutBackup(current, backup(library({ history: [workout('new'), changedWorkout] })))).toThrow(/conflict/i);
  expect(() => mergeWorkoutBackup(current, backup(library({ routines: [{ ...routine('r'), unit: 'kg' }] })))).toThrow(/conflict/i);
  expect(current.history).toHaveLength(1);
});
it('treats changed exercise order as a record conflict', () => {
  const source = { ...workout('done'), exercises: [workout('done').exercises[0],
    { id: 'row', name: 'Row', sets: [{ id: 'row-set', reps: 5, weight: 0 }] }] };
  expect(() => mergeWorkoutBackup(library({ history: [source] }), backup(library({
    history: [{ ...source, exercises: [...source.exercises].reverse() }],
  })))).toThrow(/conflict/i);
});
it('rejects different active workouts and active/finished ID collisions', () => {
  expect(() => mergeWorkoutBackup(library({ active: workout('a', null) }), backup(library({ active: workout('b', null) })))).toThrow(/active workout/i);
  expect(() => mergeWorkoutBackup(library({ active: workout('w', null) }), backup(library({ history: [workout('w')] })))).toThrow(/conflict/i);
  expect(() => mergeWorkoutBackup(library({ history: [workout('w')] }), backup(library({ active: workout('w', null) })))).toThrow(/conflict/i);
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
it('names the date of a conflicting workout, since repeated routine workouts share a name', () => {
  const startedAt = new Date(2025, 0, 2, 12).getTime();
  const saved = { ...workout('w'), name: 'Push', startedAt, finishedAt: startedAt + 3_600_000 };
  const changed = { ...saved, exercises: [{ ...saved.exercises[0], sets: [{ id: 'set', reps: 9, weight: 22.125 }] }] };
  expect(() => mergeWorkoutBackup(library({ history: [saved] }), backup(library({ history: [changed] })))).toThrow(
    'Backup conflict for workout "Push" dated 2025-01-02. Choose another backup. Saved records were kept.');
});
it('says where the app\'s other JSON files belong instead of calling them unsupported backups', () => {
  // Both are GymBro AI .json files a person can have beside their backups.
  expect(() => parseWorkoutBackup(createRoutineShare(routine('r')))).toThrow(
    'This is a shared GymBro AI routine, not a backup. Open it with Import routine file in Routines.');
  expect(() => parseWorkoutBackup(createRescueFile({ broken: true }, 1000))).toThrow(
    'This is a GymBro AI rescue file of data the app could not open. It is for repair by hand and cannot be restored. Choose a backup file.');
});
it('says a backup from a newer app or with damaged data is the file\'s problem, not the saved log\'s', () => {
  const envelope = (data: unknown) => JSON.stringify({ format: 'gymbro-ai-workout-backup', version: 1, exportedAt: 1000, data });
  // A phone on a newer app version can export a schema this device does not know yet.
  expect(() => parseWorkoutBackup(envelope({ ...library(), version: 7 }))).toThrow(
    'This backup comes from a newer version of GymBro AI. Update the app on this device, then restore it. Nothing was changed.');
  expect(() => parseWorkoutBackup(envelope(library({ history: [{ ...workout('w'), name: '' }] })))).toThrow(
    'This file has workout data that is not valid, so nothing was changed. Choose another file, such as an unedited backup.');
});
it('refuses a newer data format from a CSV, this device or the guest records with that source\'s own wording', () => {
  // Only a backup or the safety copy can come from a newer app, so these sources keep their invalid-data wording.
  const newer = { ...library(), version: 7 } as unknown as WorkoutData;
  expect(() => validateFileLibrary(newer, 'csv')).toThrow('This CSV has a workout the workout log cannot hold, for example more than ' +
    '100 sets of one exercise, more than 100 exercises, or a start before 1970 in UTC. Nothing was saved. ' +
    'Correct it in the source app and export again, or check the UTC offset.');
  expect(() => createWorkoutBackup(newer, 1000)).toThrow(
    'The workouts saved on this device did not pass the backup checks, so no backup was made. Nothing on this device was changed.');
  const guest = { format: 'gymbro-ai-workout-backup' as const, version: 1 as const, exportedAt: 1000, data: newer };
  expect(() => mergeWorkoutBackup(library(), guest, 'guest')).toThrow("The guest records on this device did not pass the workout log's " +
    'checks, so they cannot be copied into this account. Nothing was changed.');
});
it('dates a conflicting overnight workout by its finish, the day History lists it under', () => {
  const startedAt = new Date(2025, 0, 2, 23, 30).getTime(), finishedAt = new Date(2025, 0, 3, 0, 40).getTime();
  const saved = { ...workout('w'), name: 'Late push', startedAt, finishedAt };
  const changed = { ...saved, exercises: [{ ...saved.exercises[0], sets: [{ id: 'set', reps: 9, weight: 22.125 }] }] };
  expect(() => mergeWorkoutBackup(library({ history: [saved] }), backup(library({ history: [changed] })))).toThrow(
    'Backup conflict for workout "Late push" dated 2025-01-03. Choose another backup. Saved records were kept.');
  // An active workout has no finish yet, so its start date names it.
  const active = { ...saved, finishedAt: null };
  expect(() => mergeWorkoutBackup(library({ active }), backup(library({ active: { ...active, name: 'Late pull' } })))).toThrow(
    'Backup conflict for workout "Late push" dated 2025-01-02 (named "Late pull" in the backup). Choose another backup. Saved records were kept.');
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
it('names the guest records or the safety copy, not a chosen backup, when a record conflicts', () => {
  // A guest copy that was copied in once and then edited as a guest meets its earlier copy here.
  const startedAt = new Date(2025, 0, 2, 12).getTime();
  const saved = { ...workout('w'), name: 'Push', startedAt, finishedAt: startedAt + 3_600_000 };
  const changed = { ...saved, exercises: [{ ...saved.exercises[0], sets: [{ id: 'set', reps: 9, weight: 22.125 }] }] };
  const current = library({ history: [saved] }), incoming = backup(library({ history: [changed] }));
  expect(() => mergeWorkoutBackup(current, incoming, 'guest')).toThrow('This account and the guest records hold different versions of ' +
    'workout "Push" dated 2025-01-02. Nothing was copied, and this account\'s records were kept. ' +
    'Delete one of the two versions, then preview the guest copy again. Signing out opens the guest library.');
  expect(() => mergeWorkoutBackup(current, incoming, 'safety-copy')).toThrow('The safety copy holds a different version of ' +
    'workout "Push" dated 2025-01-02 than the records open now, so it cannot be restored. Nothing was changed. ' +
    'To restore the safety copy\'s version, first delete the version open now.');
  // Routines, goals and body entries are merged by the same rule, so they name the same source.
  expect(() => mergeWorkoutBackup(library({ routines: [routine('r')] }), backup(library({ routines: [{ ...routine('r'), unit: 'kg' as const }] })), 'guest'))
    .toThrow('This account and the guest records hold different versions of routine "Upper".');
  const entry = { id: 'b', date: startedAt, weight: 80, unit: 'kg' as const };
  expect(() => mergeWorkoutBackup(library({ bodyLog: [entry] }), backup(library({ bodyLog: [{ ...entry, weight: 81 }] })), 'safety-copy'))
    .toThrow('The safety copy holds a different version of a body log entry dated 2025-01-02 than the records open now');
  const goal = { id: 'g', name: 'Bench press', unit: 'kg' as const, weight: 100, reps: 5, createdAt: 1 };
  const goals = [library({ goals: [goal] }), backup(library({ goals: [{ ...goal, weight: 110 }] }))] as const;
  expect(() => mergeWorkoutBackup(...goals, 'guest')).toThrow('This account and the guest records hold different versions of goal "Bench press". ' +
    "Nothing was copied, and this account's records were kept. Delete one of the two versions, then preview the guest copy again. " +
    'Signing out opens the guest library.');
  expect(() => mergeWorkoutBackup(...goals, 'safety-copy')).toThrow('The safety copy holds a different version of goal "Bench press" than ' +
    "the records open now, so it cannot be restored. Nothing was changed. To restore the safety copy's version, first delete the version open now.");
});
it('names the version saved here and, when it was renamed or redated, the other version where the person can find it', () => {
  // Either side can be renamed after the records were copied, so one name alone may not be found on the other side.
  const startedAt = new Date(2025, 0, 2, 12).getTime(), nextDay = new Date(2025, 0, 3, 12).getTime();
  const saved = { ...workout('w'), name: 'Push', startedAt, finishedAt: startedAt + 3_600_000 };
  const renamed = { ...saved, name: 'Push A' }, redated = { ...saved, startedAt: nextDay, finishedAt: nextDay + 3_600_000 };
  const merge = (current: WorkoutData, incoming: WorkoutData, source?: 'backup' | 'csv' | 'guest' | 'safety-copy') =>
    () => mergeWorkoutBackup(current, backup(incoming), source);
  expect(merge(library({ history: [saved] }), library({ history: [renamed] }))).toThrow(
    'Backup conflict for workout "Push" dated 2025-01-02 (named "Push A" in the backup). Choose another backup. Saved records were kept.');
  // Renamed on this side instead: the saved name comes first and the backup's name follows.
  expect(merge(library({ history: [renamed] }), library({ history: [saved] }), 'guest')).toThrow('This account and the guest ' +
    'records hold different versions of workout "Push A" dated 2025-01-02 (named "Push" in the guest records). Nothing was copied');
  // The CSV and the safety copy name their own version first, so "imported earlier" and "open now" name the saved one.
  expect(merge(library({ history: [saved] }), library({ history: [redated] }), 'csv')).toThrow('This CSV\'s workout "Push" dated ' +
    '2025-01-03 is a different version of workout "Push" dated 2025-01-02, which was imported earlier. Nothing was saved.');
  expect(merge(library({ history: [saved] }), library({ history: [{ ...redated, name: 'Push A' }] }), 'safety-copy')).toThrow(
    'The safety copy\'s workout "Push A" dated 2025-01-03 is a different version of workout "Push" dated 2025-01-02 in the records ' +
    'open now, so it cannot be restored.');
  // An active workout is named by its start day and a finished one by its finish day, as History lists it.
  const open = { ...saved, finishedAt: null }, overnight = { ...saved, finishedAt: new Date(2025, 0, 3, 0, 30).getTime() };
  expect(merge(library({ active: open }), library({ history: [overnight] }), 'safety-copy')).toThrow('The safety copy\'s workout ' +
    '"Push" dated 2025-01-03 is a different version of workout "Push" dated 2025-01-02 in the records open now, so it cannot be ' +
    'restored. Nothing was changed. To restore the safety copy\'s version, first discard the active workout');
  // A routine and a goal are named by the saved version too; a body entry by its saved date.
  expect(merge(library({ routines: [routine('r')] }), library({ routines: [{ ...routine('r'), name: 'Upper B' }] }), 'guest'))
    .toThrow('This account and the guest records hold different versions of routine "Upper" (named "Upper B" in the guest records).');
  const goal = { id: 'g', name: 'Bench press', unit: 'kg' as const, weight: 100, reps: 5, createdAt: 1 };
  expect(merge(library({ goals: [goal] }), library({ goals: [{ ...goal, name: 'Incline bench press' }] }))).toThrow(
    'Backup conflict for goal "Bench press" (named "Incline bench press" in the backup). Choose another backup.');
  const entry = { id: 'b', date: startedAt, weight: 80, unit: 'kg' as const };
  expect(merge(library({ bodyLog: [entry] }), library({ bodyLog: [{ ...entry, date: nextDay }] }), 'safety-copy')).toThrow(
    'The safety copy\'s body log entry dated 2025-01-03 is a different version of a body log entry dated 2025-01-02 in the ' +
    'records open now, so it cannot be restored.');
  // The same name and date are given once.
  expect(merge(library({ routines: [routine('r')] }), library({ routines: [{ ...routine('r'), unit: 'kg' }] }))).toThrow(
    /^Backup conflict for routine "Upper"\. Choose another backup\. Saved records were kept\.$/);
});
it('says to discard an active workout, not delete it, when one of the two versions is still active', () => {
  // The active workout is not in History; only Discard workout on the Workout tab removes it.
  const startedAt = new Date(2025, 0, 2, 12).getTime();
  const open = { ...workout('w', null), name: 'Push', startedAt };
  const finished = { ...open, finishedAt: startedAt + 3_600_000 };
  const guestAdvice = 'Nothing was copied, and this account\'s records were kept. Remove one of the two versions: discard an active ' +
    'workout with Discard workout on the Workout tab, or delete a finished one in History. Then preview the guest copy again. ' +
    'Signing out opens the guest library.';
  // The account's version is active, or the guest version is.
  expect(() => mergeWorkoutBackup(library({ active: open }), backup(library({ history: [finished] })), 'guest')).toThrow(
    `This account and the guest records hold different versions of workout "Push" dated 2025-01-02. ${guestAdvice}`);
  expect(() => mergeWorkoutBackup(library({ history: [finished] }), backup(library({ active: open })), 'guest')).toThrow(guestAdvice);
  expect(() => mergeWorkoutBackup(library({ active: open }), backup(library({ history: [finished] })), 'safety-copy')).toThrow(
    'The safety copy holds a different version of workout "Push" dated 2025-01-02 than the records open now, so it cannot be restored. ' +
    'Nothing was changed. To restore the safety copy\'s version, first discard the active workout with Discard workout on the Workout tab.');
  // The open version is finished, so it is deleted in History as usual.
  expect(() => mergeWorkoutBackup(library({ history: [finished] }), backup(library({ active: open })), 'safety-copy')).toThrow(
    'first delete the version open now.');
});
it('says what to do about a different active workout for each source', () => {
  const current = library({ active: workout('a', null) }), incoming = backup(library({ active: workout('b', null) }));
  expect(() => mergeWorkoutBackup(current, incoming)).toThrow(
    'The backup contains a different active workout. Finish or discard the current workout before restoring it.');
  expect(() => mergeWorkoutBackup(current, incoming, 'guest')).toThrow('This account and the guest records each have a different ' +
    'active workout. Nothing was copied. Finish or discard one of them, then preview the guest copy again.');
  expect(() => mergeWorkoutBackup(current, incoming, 'safety-copy')).toThrow('The safety copy holds a different active workout from ' +
    'the one open now, so it cannot be restored. Nothing was changed. Finish or discard the open workout, then restore the safety copy.');
  // parseWorkoutImport gives every workout a finish, so only a hand-made CSV merge reaches this.
  expect(() => mergeWorkoutBackup(current, incoming, 'csv')).toThrow('This CSV has an unfinished workout, and a different workout ' +
    'is active here. Nothing was saved. Finish or discard the active workout, then import the CSV again.');
});
