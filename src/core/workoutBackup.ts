import type { BodyEntry } from '@/types/body';
import type { Workout, WorkoutData, WorkoutGoal, WorkoutRoutine } from '@/types/workout';
import { RESCUE_FORMAT } from './libraryRescue';
import { APP_NAME } from './names';
import { ROUTINE_SHARE_FORMAT } from './routineShare';
import { BODY_MEASUREMENT_NAMES, requireMergeLimits, validateFileLibrary, validateMergedLibrary, validateWorkoutData, WorkoutError,
  type LibrarySource } from './workouts';

export const MAX_BACKUP_BYTES = 4 * 1024 * 1024;

export interface WorkoutBackup {
  readonly format: 'gymbro-ai-workout-backup';
  readonly version: 1;
  readonly exportedAt: number;
  readonly data: WorkoutData;
}
export interface BackupMerge {
  readonly data: WorkoutData;
  readonly addedWorkouts: number;
  readonly addedRoutines: number;
  readonly addedGoals: number;
  /** Incoming goals dropped because this library already has a goal for that exercise. */
  readonly skippedGoals: number;
  readonly addedBodyEntries: number;
  readonly addedExerciseNotes: number;
  /** Incoming exercise notes dropped because this library already has a different note for that exact name. */
  readonly skippedExerciseNotes: number;
  readonly addedActive: boolean;
  /** The incoming goal, plan or personal details fill in answers this library lacks; saved answers are kept. */
  readonly addedDetails: boolean;
  /** Incoming records, goals, body entries and notes identical to saved ones. */
  readonly duplicates: number;
}
function validateBackup(value: unknown, source: LibrarySource = 'backup'): WorkoutBackup {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new WorkoutError('validation', `Choose a ${APP_NAME} workout backup JSON file.`);
  }
  const item = value as Record<string, unknown>;
  // The app saves these .json files too, so a person can pick one here; say where each belongs.
  if (item.format === ROUTINE_SHARE_FORMAT) {
    throw new WorkoutError('validation', `This is a shared ${APP_NAME} routine, not a backup. Open it with Import routine file in Routines.`);
  }
  if (item.format === RESCUE_FORMAT) {
    throw new WorkoutError('validation', `This is a ${APP_NAME} rescue file of data the app could not open. ` +
      'It is for repair by hand and cannot be restored. Choose a backup file.');
  }
  const fields = ['format', 'version', 'exportedAt', 'data'];
  if (Object.keys(item).length !== fields.length || !fields.every(key => Object.prototype.hasOwnProperty.call(item, key)) ||
      item.format !== 'gymbro-ai-workout-backup' || item.version !== 1 ||
      typeof item.exportedAt !== 'number' || !Number.isSafeInteger(item.exportedAt) ||
      item.exportedAt < 0 || item.exportedAt > 8.64e15) {
    throw new WorkoutError('validation', `This backup format or version is unsupported. Choose a valid ${APP_NAME} backup.`);
  }
  return { format: 'gymbro-ai-workout-backup', version: 1, exportedAt: item.exportedAt,
    data: validateFileLibrary(item.data, source) };
}

export function createWorkoutBackup(data: WorkoutData, exportedAt: number): string {
  // Export and the safety copy pass this device's saved workouts, not a file the person chose.
  return JSON.stringify(validateBackup({ format: 'gymbro-ai-workout-backup', version: 1, exportedAt, data }, 'device'));
}

export function parseWorkoutBackup(text: string, source: LibrarySource = 'backup'): WorkoutBackup {
  if (text.length > MAX_BACKUP_BYTES || new TextEncoder().encode(text).byteLength > MAX_BACKUP_BYTES) {
    throw new WorkoutError('validation', 'Choose a backup file of at most 4 MiB.');
  }
  let parsed: unknown;
  try { parsed = JSON.parse(text); }
  catch { throw new WorkoutError('validation', 'The backup is not valid JSON. Choose another backup file.'); }
  return validateBackup(parsed, source);
}

// Known fields fix object-key order while retaining the meaningful order of arrays.
// Every stored record field must be listed, or a difference in it would be skipped as identical.
const recordFields = ['id', 'name', 'unit', 'startedAt', 'finishedAt', 'exercises',
  'sets', 'reps', 'weight', 'kind', 'targetSets', 'targetReps', 'targetWeight', 'note',
  'rpe', 'superset', 'bodyweight', 'timed', 'seconds', 'targetSeconds', 'createdAt', 'date', 'lengthUnit', 'measurements', ...BODY_MEASUREMENT_NAMES];

function localDay(date: number) {
  const day = new Date(date);
  return `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`;
}
/** Where the incoming records came from, so a refusal names them and says what the person can do there. */
export type MergeSource = Exclude<LibrarySource, 'device'>;
// Only a backup can be swapped for another file; guest records and the safety copy are the only ones of their kind.
// An active workout is not in History: only Discard workout on the Workout tab removes it, so the advice says so.
const discard = 'discard the active workout with Discard workout on the Workout tab';
/** The open version's name, the incoming version's name after a possessive, and what differs in the incoming one, if anything. */
interface ConflictNames { open: string; incoming: string; differs?: string }
const conflictMessages: Record<MergeSource, { record: (names: ConflictNames, active: { open: boolean; incoming: boolean }) => string;
  active: string; stale: string }> = {
  backup: { record: ({ open, differs }) => `Backup conflict for ${open}${differs ? ` (${differs} in the backup)` : ''}. ` +
      'Choose another backup. Saved records were kept.',
    active: 'The backup contains a different active workout. Finish or discard the current workout before restoring it.',
    stale: 'The library changed after the preview. Choose the backup file again.' },
  // A CSV import holds only workouts, keyed by source date, title and unit: an edited set or another UTC offset differs.
  // A renamed or redated version is named as this CSV's own, so "imported earlier" can only mean the saved one.
  csv: { record: ({ open, incoming, differs }) => (differs ? `This CSV's ${incoming} is a different version of ${open}`
      : `This CSV has a different version of ${open}`) + ', which was imported earlier. Nothing was saved. ' +
      'Use the UTC offset from that import, or delete that workout in History to import this version.',
    // parseWorkoutImport gives every workout a finish, so only a hand-made merge reaches this.
    active: 'This CSV has an unfinished workout, and a different workout is active here. Nothing was saved. ' +
      'Finish or discard the active workout, then import the CSV again.',
    stale: 'The library changed after the preview. Choose the CSV again.' },
  // Records copied in once share their IDs with the guest originals, so a later guest edit meets its earlier copy.
  // Signing out of the account panel opens the guest library, where the guest version can be changed.
  guest: { record: ({ open, differs }, active) => 'This account and the guest records hold different versions of ' +
      `${open}${differs ? ` (${differs} in the guest records)` : ''}. Nothing was copied, ` +
      "and this account's records were kept. " + (active.open || active.incoming
      ? 'Remove one of the two versions: discard an active workout with Discard workout on the Workout tab, or delete a finished one ' +
        'in History. Then preview the guest copy again.'
      : 'Delete one of the two versions, then preview the guest copy again.') + ' Signing out opens the guest library.',
    active: 'This account and the guest records each have a different active workout. Nothing was copied. ' +
      'Finish or discard one of them, then preview the guest copy again.',
    stale: 'Workouts changed after the preview. Preview the guest copy again.' },
  // The offer calls the library "the workouts open now"; a conflict can also be a routine, goal or body entry.
  // A renamed or redated version is named before the comparison, so nothing comes between it and "open now".
  'safety-copy': { record: ({ open, incoming, differs }, active) => (differs
      ? `The safety copy's ${incoming} is a different version of ${open} in the records open now`
      : `The safety copy holds a different version of ${open} than the records open now`) + ', so it ' +
      `cannot be restored. Nothing was changed. To restore the safety copy's version, first ${active.open ? discard : 'delete the version open now'}.`,
    active: 'The safety copy holds a different active workout from the one open now, so it cannot be restored. ' +
      'Nothing was changed. Finish or discard the open workout, then restore the safety copy.',
    stale: 'The records open now changed while the safety copy was checked. Restore from the safety copy again.' },
};
/** The refusal when the library moved on after a merge preview, worded for where the records came from. */
export function stalePreviewMessage(source: MergeSource = 'backup'): string { return conflictMessages[source].stale; }
type MergeRecord = Workout | WorkoutRoutine | WorkoutGoal | BodyEntry;
// Workouts started from one routine share its name, so a workout's date tells them apart. History lists a workout
// by its finish day; an active workout has no finish yet.
const recordDay = (record: MergeRecord) => 'startedAt' in record ? localDay(record.finishedAt ?? record.startedAt)
  : 'date' in record ? localDay(record.date) : undefined;
const recordName = (name: string | undefined, day: string | undefined, label: string) =>
  (name === undefined ? label : `${label} "${name}"`) + (day === undefined ? '' : ` dated ${day}`);
/** Names the version open here; a renamed or redated incoming version is named too, so either one can be found. */
function conflictNames(existing: MergeRecord, item: MergeRecord, label: string): ConflictNames {
  const name = 'name' in existing ? existing.name : undefined, day = recordDay(existing);
  const otherName = 'name' in item ? item.name : undefined, otherDay = recordDay(item);
  const differences = [...(otherName !== name ? [`named "${otherName}"`] : []), ...(otherDay !== day ? [`dated ${otherDay}`] : [])];
  return { open: (name === undefined ? 'a ' : '') + recordName(name, day, label), incoming: recordName(otherName, otherDay, label),
    ...(differences.length ? { differs: differences.join(' and ') } : {}) };
}
function mergeRecords<T extends MergeRecord>(current: readonly T[], incoming: readonly T[], label: string,
  source: MergeSource): T[] {
  const records = new Map(current.map(item => [item.id, item]));
  for (const item of incoming) {
    const existing = records.get(item.id);
    if (existing && JSON.stringify(existing, recordFields) !== JSON.stringify(item, recordFields)) {
      const active = { open: 'finishedAt' in existing && existing.finishedAt === null, incoming: 'finishedAt' in item && item.finishedAt === null };
      throw new WorkoutError('validation', conflictMessages[source].record(conflictNames(existing, item, label), active));
    }
    if (!existing) records.set(item.id, item);
  }
  return [...records.values()];
}

/** `mine` plus the answers only `theirs` has. A value and its unit move together, so neither is ever paired with the other's. */
function fillDetails<T extends object>(mine: T | undefined, theirs: T | undefined, pairs: readonly (readonly [string, string])[]): T | undefined {
  const units = new Map(pairs.map(([value, unit]) => [unit, value]));
  const missing = Object.entries(theirs ?? {}).filter(([key]) => !Object.prototype.hasOwnProperty.call(mine ?? {}, units.get(key) ?? key));
  return missing.length ? { ...mine, ...Object.fromEntries(missing) } as T : mine;
}

export function mergeWorkoutBackup(current: WorkoutData, backup: WorkoutBackup, source: MergeSource = 'backup'): BackupMerge {
  const destination = validateWorkoutData(current);
  const incoming = validateBackup(backup, source).data;
  if (destination.active && incoming.active && destination.active.id !== incoming.active.id) {
    throw new WorkoutError('validation', conflictMessages[source].active);
  }
  const workouts = mergeRecords(
    [...destination.history, ...(destination.active ? [destination.active] : [])],
    [...incoming.history, ...(incoming.active ? [incoming.active] : [])], 'workout', source);
  const routines = mergeRecords(destination.routines ?? [], incoming.routines ?? [], 'routine', source);
  // One goal per exercise: keep the destination's goal and report skipped incoming ones.
  const goalKey = (goal: WorkoutGoal) => JSON.stringify([goal.name, goal.unit, goal.bodyweight === true]);
  const ownKeys = new Map((destination.goals ?? []).map(goal => [goalKey(goal), goal.id]));
  const incomingGoals = (incoming.goals ?? []).filter(goal => (ownKeys.get(goalKey(goal)) ?? goal.id) === goal.id);
  const skippedGoals = (incoming.goals?.length ?? 0) - incomingGoals.length;
  const goals = mergeRecords(destination.goals ?? [], incomingGoals, 'goal', source);
  const bodyLog = mergeRecords(destination.bodyLog ?? [], incoming.bodyLog ?? [], 'body log entry', source);
  // Exact-name notes: an identical note is a duplicate; a different one keeps the saved note and is reported.
  const ownNotes = destination.exerciseNotes ?? {}, has = (notes: object, name: string) => Object.prototype.hasOwnProperty.call(notes, name);
  const incomingNotes = Object.entries(incoming.exerciseNotes ?? {});
  const newNotes = incomingNotes.filter(([name]) => !has(ownNotes, name));
  const skippedExerciseNotes = incomingNotes.filter(([name, note]) => has(ownNotes, name) && ownNotes[name] !== note).length;
  const exerciseNotes = Object.fromEntries([...Object.entries(ownNotes), ...newNotes]);
  const addedBodyEntries = bodyLog.length - (destination.bodyLog?.length ?? 0);
  const addedExerciseNotes = newNotes.length;
  // Answers this library already has win; a restore only fills in the missing ones.
  const training = fillDetails(destination.training, incoming.training, []);
  const about = fillDetails(destination.about, incoming.about, [['height', 'lengthUnit'], ['weight', 'unit']]);
  const addedDetails = training !== destination.training || about !== destination.about;
  const active = workouts.find(item => item.finishedAt === null) ?? null;
  const history = workouts.filter(item => item.finishedAt !== null);
  const addedWorkouts = history.length - destination.history.length;
  const addedRoutines = routines.length - (destination.routines?.length ?? 0);
  const addedGoals = goals.length - (destination.goals?.length ?? 0);
  const addedActive = destination.active === null && active !== null;
  const duplicates = incoming.history.length + (incoming.routines?.length ?? 0) + incomingGoals.length +
    Number(incoming.active !== null) - addedWorkouts - addedRoutines - addedGoals - Number(addedActive) +
    (incoming.bodyLog?.length ?? 0) - addedBodyEntries + incomingNotes.length - addedExerciseNotes - skippedExerciseNotes;
  requireMergeLimits(bodyLog.length, Object.keys(exerciseNotes).length);
  // An existing empty body log or notes field is kept so a restore never changes its saved shape.
  const data = addedWorkouts || addedRoutines || addedGoals || addedActive || addedBodyEntries || addedExerciseNotes || addedDetails ? validateMergedLibrary({
    ...destination, active, history, ...(routines.length ? { routines } : {}), ...(goals.length ? { goals } : {}),
    ...(bodyLog.length || destination.bodyLog ? { bodyLog } : {}),
    ...(addedExerciseNotes || destination.exerciseNotes ? { exerciseNotes } : {}),
    ...(training ? { training } : {}), ...(about ? { about } : {}),
  }) : destination;
  return { data, addedWorkouts, addedRoutines, addedGoals, skippedGoals, addedBodyEntries, addedExerciseNotes, skippedExerciseNotes,
    addedActive, addedDetails, duplicates };
}
