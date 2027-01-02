import type { BodyEntry } from '@/types/body';
import type { Workout, WorkoutData, WorkoutGoal, WorkoutRoutine } from '@/types/workout';
import { RESCUE_FORMAT } from './libraryRescue';
import { APP_NAME } from './names';
import { ROUTINE_SHARE_FORMAT } from './routineShare';
import { combineWorkouts } from './workoutSync';
import { BODY_MEASUREMENT_NAMES, MAX_AVOIDED_EXERCISES, requireMergeLimits, validateFileLibrary, validateMergedLibrary, validateWorkoutData, WorkoutError,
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
  /**
   * Saved records that the incoming library has another version of, named for the person. A backup leaves each as it is
   * here; a safety copy also adds the sets only it has.
   */
  readonly differing: readonly string[];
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
/** The open version's name, the incoming version's name after a possessive, and what differs in the incoming one, if anything. */
interface ConflictNames { open: string; incoming: string; differs?: string }
const conflictMessages: Record<MergeSource, { record?: (names: ConflictNames) => string; active: string; stale: string }> = {
  backup: { active: 'The backup contains a different active workout. Finish or discard the current workout before restoring it.',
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
  // moveLibrary leaves out whatever the account already has, so only a defect or another tab reaches these.
  guest: { record: ({ open }) => `Your account already has a different version of ${open}. Nothing was changed.`,
    active: 'Your account already has a workout open. Finish it, then try again. Nothing was changed.',
    stale: 'Your workouts changed in the meantime. Try again.' },
  'safety-copy': {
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
interface Merged<T> { readonly records: T[]; readonly same: number; /** Saved records with another version coming in, and those versions. */ readonly differing: readonly (readonly [T, T])[] }
/** Adds what is new. A record both sides have in different versions stays as saved, unless `source` must stop there. */
function mergeRecords<T extends MergeRecord>(current: readonly T[], incoming: readonly T[], label: string, source: MergeSource): Merged<T> {
  const records = new Map(current.map(item => [item.id, item])), differing: [T, T][] = [], refuse = conflictMessages[source].record;
  let same = 0;
  for (const item of incoming) {
    const existing = records.get(item.id);
    if (!existing) records.set(item.id, item);
    else if (JSON.stringify(existing, recordFields) === JSON.stringify(item, recordFields)) same += 1;
    else if (refuse) throw new WorkoutError('validation', refuse(conflictNames(existing, item, label)));
    else differing.push([existing, item]);
  }
  return { records: [...records.values()], same, differing };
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
  const allOf = ({ history, active }: WorkoutData): readonly Workout[] => [...history, ...(active ? [active] : [])];
  const merged = mergeRecords(allOf(destination), allOf(incoming), 'workout', source);
  // The safety copy is this phone's own library at another moment, so a set only it has was logged here and then lost.
  const combined = new Map(source === 'safety-copy' && merged.differing.length
    ? combineWorkouts(allOf(destination), allOf(incoming)).map(item => [item.id, item]) : []);
  const inPlace = merged.records.map(item => combined.get(item.id) ?? item), known = new Set(inPlace.map(item => item.id));
  const workouts = [...inPlace, ...[...combined.values()].filter(item => !known.has(item.id))];
  const addedSets = JSON.stringify(workouts, recordFields) !== JSON.stringify(merged.records, recordFields);
  const mergedRoutines = mergeRecords(destination.routines ?? [], incoming.routines ?? [], 'routine', source), routines = mergedRoutines.records;
  // One goal per exercise: keep the destination's goal and report skipped incoming ones.
  const goalKey = (goal: WorkoutGoal) => JSON.stringify([goal.name, goal.unit, goal.bodyweight === true]);
  const ownKeys = new Map((destination.goals ?? []).map(goal => [goalKey(goal), goal.id]));
  const incomingGoals = (incoming.goals ?? []).filter(goal => (ownKeys.get(goalKey(goal)) ?? goal.id) === goal.id);
  const skippedGoals = (incoming.goals?.length ?? 0) - incomingGoals.length;
  const mergedGoals = mergeRecords(destination.goals ?? [], incomingGoals, 'goal', source), goals = mergedGoals.records;
  const mergedBody = mergeRecords(destination.bodyLog ?? [], incoming.bodyLog ?? [], 'body log entry', source), bodyLog = mergedBody.records;
  // Exact-name notes: an identical note is a duplicate; a different one keeps the saved note and is reported.
  const ownNotes = destination.exerciseNotes ?? {}, has = (notes: object, name: string) => Object.prototype.hasOwnProperty.call(notes, name);
  const incomingNotes = Object.entries(incoming.exerciseNotes ?? {});
  const newNotes = incomingNotes.filter(([name]) => !has(ownNotes, name));
  const skippedExerciseNotes = incomingNotes.filter(([name, note]) => has(ownNotes, name) && ownNotes[name] !== note).length;
  const exerciseNotes = Object.fromEntries([...Object.entries(ownNotes), ...newNotes]);
  const addedBodyEntries = bodyLog.length - (destination.bodyLog?.length ?? 0);
  const addedExerciseNotes = newNotes.length;
  // Answers this library already has win; a restore only fills in the missing ones.
  const answers = fillDetails(destination.training, incoming.training, []);
  const ownMarks = destination.training?.avoid ?? [];
  const avoid = [...new Set([...ownMarks, ...(incoming.training?.avoid ?? [])])].slice(0, MAX_AVOIDED_EXERCISES);
  const training = avoid.length > ownMarks.length ? { ...answers, avoid } : answers;
  const about = fillDetails(destination.about, incoming.about, [['height', 'lengthUnit'], ['weight', 'unit']]);
  const addedDetails = training !== destination.training || about !== destination.about;
  const active = workouts.find(item => item.finishedAt === null) ?? null;
  const history = workouts.filter(item => item.finishedAt !== null);
  const addedWorkouts = history.length - destination.history.length;
  const addedRoutines = routines.length - (destination.routines?.length ?? 0);
  const addedGoals = goals.length - (destination.goals?.length ?? 0);
  const addedActive = destination.active === null && active !== null;
  const duplicates = merged.same + mergedRoutines.same + mergedGoals.same + mergedBody.same +
    incomingNotes.length - addedExerciseNotes - skippedExerciseNotes;
  const named = (label: string, list: readonly (readonly [MergeRecord, MergeRecord])[]) => list.map(([mine, theirs]) => conflictNames(mine, theirs, label).open);
  const differing = [...named('workout', merged.differing), ...named('routine', mergedRoutines.differing),
    ...named('goal', mergedGoals.differing), ...named('body log entry', mergedBody.differing)];
  requireMergeLimits(bodyLog.length, Object.keys(exerciseNotes).length);
  // An existing empty body log or notes field is kept so a restore never changes its saved shape.
  const data = addedWorkouts || addedRoutines || addedGoals || addedActive || addedBodyEntries || addedExerciseNotes || addedDetails || addedSets ? validateMergedLibrary({
    ...destination, active, history, ...(routines.length ? { routines } : {}), ...(goals.length ? { goals } : {}),
    ...(bodyLog.length || destination.bodyLog ? { bodyLog } : {}),
    ...(addedExerciseNotes || destination.exerciseNotes ? { exerciseNotes } : {}),
    ...(training ? { training } : {}), ...(about ? { about } : {}),
  }) : destination;
  return { data, addedWorkouts, addedRoutines, addedGoals, skippedGoals, addedBodyEntries, addedExerciseNotes, skippedExerciseNotes,
    addedActive, addedDetails, duplicates, differing };
}
