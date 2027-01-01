import type { BodyMeasurementName } from '@/types/body';
import type { CoachVoice, MuscleGroup, TrainingGoal } from '@/types/training';
import type { SetKind, WorkoutData } from '@/types/workout';
import { fitsLibrary, fitWithAddedDigits, measureLibraryFit, MAX_COMPLETED_WORKOUTS, type LibraryFit } from './librarySize';
import { APP_NAME } from './names';

export const WORKOUT_SCHEMA_VERSION = 8;
export const MAX_BODY_ENTRIES = 1000;
export const MAX_EXERCISE_NOTES = 200;
export const MAX_AVOIDED_EXERCISES = 200;
/** The tape measurements, in display order. */
export const BODY_MEASUREMENT_NAMES: readonly BodyMeasurementName[] =
  ['neck', 'shoulders', 'chest', 'waist', 'hips', 'leftArm', 'rightArm', 'leftThigh', 'rightThigh', 'leftCalf', 'rightCalf'];
/** Added in schema7; a schema6 entry that holds one is damaged. */
const schema7Measurements: readonly string[] = ['shoulders', 'leftCalf', 'rightCalf'];
/** Ten hours, far beyond any held set, still catches minutes typed as milliseconds. */
export const MAX_SET_SECONDS = 36_000;
export const MUSCLE_GROUPS: readonly MuscleGroup[] = ['chest', 'back', 'shoulders', 'arms', 'core', 'legs'];
const trainingGoals: readonly TrainingGoal[] = ['strength', 'muscle', 'fitness', 'event'];
const coachVoices: readonly CoachVoice[] = ['calm', 'friend', 'tough', 'brief'];

export class WorkoutError extends Error {
  constructor(readonly kind: 'validation' | 'storage' | 'conflict', message: string) {
    super(message); this.name = 'WorkoutError';
  }
}
export function emptyWorkoutData(): WorkoutData { return { version: 8, revision: 0, active: null, history: [] }; }
export const WORKOUT_LIMIT_MESSAGE = `Your workout log is full: it holds ${MAX_COMPLETED_WORKOUTS} finished workouts. ` +
  'This change was not saved and nothing was deleted. Export a backup, then delete old workouts to make room.';
export const STORAGE_LIMIT_MESSAGE = 'Your workout log is full: it has reached its storage limit. ' +
  'This change was not saved and nothing was deleted. Export a backup, then delete old workouts or body log entries to make room.';
/** Restore, guest copy and sync explain that combining two libraries, not one save, crossed a limit. */
export function requireMergeLimits(bodyEntries: number, exerciseNotes: number): void {
  if (bodyEntries > MAX_BODY_ENTRIES) {
    throw new WorkoutError('validation', `Merging these would exceed the limit of ${MAX_BODY_ENTRIES} body log entries. Delete some entries first.`);
  }
  if (exerciseNotes > MAX_EXERCISE_NOTES) {
    throw new WorkoutError('validation', `Merging these would exceed the limit of ${MAX_EXERCISE_NOTES} exercise notes. Remove some notes first.`);
  }
}

const INVALID_DATA_MESSAGE = 'Saved workout data is invalid or exceeds the supported limits.';
function requireValue(condition: unknown, message = INVALID_DATA_MESSAGE): asserts condition {
  if (!condition) throw new WorkoutError('validation', message);
}
// workoutSnapshot's copies are deep-frozen before anyone else can reach them, so a part that passed its
// checks once still passes while a later save reuses it. Caller-owned objects are never trusted this way.
const frozen = new WeakSet<object>();
/** Frozen parts that passed their own checks, keyed by the schema version and role those checks used. */
const checked = new WeakMap<object, string>();
/** Frozen current-schema documents that passed every check, with the size that check measured. */
const checkedDocuments = new WeakMap<object, LibraryFit>();
function isChecked(value: unknown, key: string) {
  return value !== null && typeof value === 'object' && checked.get(value) === key;
}
function remember(value: unknown, key: string) {
  if (value !== null && typeof value === 'object' && frozen.has(value)) checked.set(value, key);
}
/** Run a self-contained check once per frozen value; its result depends only on that value and key. */
function once(value: unknown, key: string, check: () => void) {
  if (isChecked(value, key)) return;
  check(); remember(value, key);
}
/** Own enumerable data like the former JSON round trip, but frozen parts are shared instead of copied. */
function plainCopy(value: unknown, depth = 0): unknown {
  if (typeof value === 'number') return Object.is(value, -0) ? 0 : value;
  if (value === null || typeof value !== 'object' || frozen.has(value)) return value;
  // Far deeper than the schema, so only cyclic or absurd input stops here, still as a validation error.
  requireValue(depth < 32);
  const source = value as Record<string, unknown>;
  const copy = Array.isArray(value) ? Array.from(value, item => plainCopy(item, depth + 1))
    : Object.fromEntries(Object.keys(source).map(key => [key, plainCopy(source[key], depth + 1)]));
  Object.freeze(copy); frozen.add(copy);
  return copy;
}
function record(value: unknown, keys: string[], optional: string[] = []): Record<string, unknown> {
  requireValue(value !== null && typeof value === 'object' && !Array.isArray(value));
  const item = value as Record<string, unknown>;
  requireValue(Object.keys(item).every(key => keys.includes(key) || optional.includes(key)) &&
    keys.every(key => Object.prototype.hasOwnProperty.call(item, key)));
  return item;
}
function name(value: unknown) {
  requireValue(typeof value === 'string' && value.trim() === value && value.length > 0 && value.length <= 80);
}
function identifier(value: unknown, seen: Set<string>) {
  requireValue(typeof value === 'string' && /^[A-Za-z0-9_-]{1,80}$/.test(value) && !seen.has(value));
  seen.add(value);
}
function timestamp(value: unknown) { requireValue(typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && value <= 8.64e15); }
/** On a bodyweight exercise the weight is added load; a negative value records assistance. */
export function validateSetValues(reps: number, weight: number, bodyweight = false): void {
  requireValue(Number.isInteger(reps) && reps >= 1 && reps <= 1000, 'Enter whole-number reps from 1 to 1000.');
  setWeight(weight, bodyweight);
}
/** A set held for time: whole seconds instead of reps, with the same weight rules. */
export function validateTimedSetValues(seconds: number, weight: number, bodyweight = false): void {
  requireValue(Number.isInteger(seconds) && seconds >= 1 && seconds <= MAX_SET_SECONDS,
    `Enter whole seconds from 1 to ${MAX_SET_SECONDS}.`);
  setWeight(weight, bodyweight);
}
function setWeight(weight: number, bodyweight: boolean): void {
  if (bodyweight) {
    requireValue(Number.isFinite(weight) && weight >= -1000 && weight <= 10000,
      'Enter added weight from -1000 to 10000. Use 0 for bodyweight only and a negative number for assistance.');
  } else requireValue(Number.isFinite(weight) && weight >= 0 && weight <= 10000, 'Enter a weight from 0 to 10000. Use 0 for no added load.');
}
export function validateRpe(rpe: unknown): asserts rpe is number {
  requireValue(typeof rpe === 'number' && Number.isInteger(rpe * 2) && rpe >= 1 && rpe <= 10,
    'Enter an RPE from 1 to 10 in steps of 0.5, or leave it blank.');
}
export function validateGroupId(value: unknown): asserts value is string {
  requireValue(typeof value === 'string' && /^[A-Za-z0-9_-]{1,80}$/.test(value), 'This superset label is invalid. Ungroup and group the exercises again.');
}
const supersetMessage = 'Keep each superset to two or more neighbouring exercises.';
/** A group ID must be shared by two or more exercises that sit next to each other. */
function supersets(exercises: readonly Record<string, unknown>[]) {
  const closed = new Set<string>();
  let current: string | null = null, size = 0;
  for (const exercise of [...exercises, {} as Record<string, unknown>]) {
    const group = Object.prototype.hasOwnProperty.call(exercise, 'superset') ? exercise.superset as string : null;
    if (group !== null && group === current) { size += 1; continue; }
    if (current !== null) { requireValue(size >= 2, supersetMessage); closed.add(current); }
    requireValue(group === null || !closed.has(group), supersetMessage);
    current = group; size = 1;
  }
}
function exerciseDetail(exercise: Record<string, unknown>) {
  if (Object.prototype.hasOwnProperty.call(exercise, 'superset')) validateGroupId(exercise.superset);
  if (Object.prototype.hasOwnProperty.call(exercise, 'bodyweight')) requireValue(exercise.bodyweight === true);
  if (Object.prototype.hasOwnProperty.call(exercise, 'timed')) requireValue(exercise.timed === true);
}
export function validateSetKind(kind: unknown): asserts kind is SetKind {
  requireValue(kind === 'regular' || kind === 'warmup', 'Choose Regular or Warm-up for this set.');
}
// Newline and tab are the only control characters a multi-line note needs.
const noteControl = /(?![\n\t])\p{Cc}/u;
function noteText(value: unknown, label: string, max: number): asserts value is string {
  requireValue(typeof value === 'string' && value.length > 0 && value.trim() === value);
  requireValue(value.length <= max, `Keep the ${label} to ${max} characters or fewer.`);
  requireValue(!noteControl.test(value), `Remove control characters from the ${label}. Line breaks and tabs are allowed.`);
  // An unpaired surrogate is valid in a JS string but rejected by the sync database.
  requireValue(!/\p{Cs}/u.test(value), `Remove unsupported characters from the ${label}.`);
}
export function validateWorkoutNote(value: unknown): asserts value is string { noteText(value, 'workout note', 1000); }
export function validateExerciseNote(value: unknown): asserts value is string { noteText(value, 'exercise note', 500); }
export function validateBodyNote(value: unknown): asserts value is string { noteText(value, 'body log note', 500); }
const own = (item: object, key: string) => Object.prototype.hasOwnProperty.call(item, key);
const bodyFields = ['weight', 'unit', 'measurements', 'lengthUnit', 'note'];
/** A unit appears exactly when its values do, so a stored unit never describes a missing value. */
function bodyValues(item: Record<string, unknown>, version: number) {
  requireValue(typeof item.date === 'number' && Number.isSafeInteger(item.date) && item.date >= 0 && item.date <= 8.64e15,
    'Choose a valid date for this body log entry.');
  requireValue(own(item, 'weight') || own(item, 'measurements'), 'Enter a body weight or at least one measurement for this entry.');
  if (own(item, 'weight')) {
    requireValue(typeof item.weight === 'number' && Number.isFinite(item.weight) && item.weight > 0 && item.weight <= 1000,
      'Enter a body weight greater than 0 and at most 1000.');
    requireValue(item.unit === 'kg' || item.unit === 'lb', 'Choose kg or lb for the body weight.');
  } else requireValue(!own(item, 'unit'), 'Choose kg or lb only with a body weight.');
  if (own(item, 'measurements')) {
    const values = item.measurements;
    requireValue(values !== null && typeof values === 'object' && !Array.isArray(values), 'Enter the measurements as named values.');
    const names = Object.keys(values);
    requireValue(names.length > 0, 'Enter at least one measurement, or leave measurements out.');
    for (const name of names) {
      requireValue((BODY_MEASUREMENT_NAMES as readonly string[]).includes(name) && (version >= 7 || !schema7Measurements.includes(name)),
        `Unknown body measurement "${name.slice(0, 40)}". Use ${BODY_MEASUREMENT_NAMES.join(', ')}.`);
      const value = (values as Record<string, unknown>)[name];
      requireValue(typeof value === 'number' && Number.isFinite(value) && value > 0 && value <= 500,
        'Enter each measurement greater than 0 and at most 500.');
    }
    requireValue(item.lengthUnit === 'cm' || item.lengthUnit === 'in', 'Choose cm or in for the measurements.');
  } else requireValue(!own(item, 'lengthUnit'), 'Choose cm or in only with measurements.');
  if (own(item, 'note')) validateBodyNote(item.note);
}
function bodyLog(value: unknown, version: number) {
  requireValue(Array.isArray(value) && value.length <= MAX_BODY_ENTRIES, `Save up to ${MAX_BODY_ENTRIES} body log entries on this device.`);
  const ids = new Set<string>();
  for (const entry of value) {
    const item = record(entry, ['id', 'date'], bodyFields);
    identifier(item.id, ids); bodyValues(item, version);
  }
}
/** Keys are exact exercise names, so a note follows only that spelling, like Progress groups. */
function exerciseNotes(value: unknown) {
  requireValue(value !== null && typeof value === 'object' && !Array.isArray(value), 'Save exercise notes as exercise names with notes.');
  const entries = Object.entries(value);
  requireValue(entries.length <= MAX_EXERCISE_NOTES, `Save notes for up to ${MAX_EXERCISE_NOTES} exercises on this device.`);
  for (const [key, note] of entries) {
    requireValue(key.length > 0 && key.length <= 80 && key.trim() === key, 'Each exercise note needs an exercise name with 1 to 80 characters.');
    requireValue(!/\p{Cs}/u.test(key), 'Remove unsupported characters from the exercise name.');
    validateExerciseNote(note);
  }
}
function choice(item: Record<string, unknown>, key: string, allowed: readonly unknown[]) {
  if (own(item, key)) requireValue(allowed.includes(item[key]));
}
function training(value: unknown, version: number) {
  const item = record(value, [], ['goal', 'daysPerWeek', 'plan', 'coachVoice', ...(version >= 8 ? ['avoid'] : [])]);
  choice(item, 'goal', trainingGoals); choice(item, 'coachVoice', coachVoices);
  choice(item, 'daysPerWeek', [1, 2, 3, 4, 5, 6, 7]);
  if (own(item, 'avoid')) {
    const { avoid } = item;
    requireValue(Array.isArray(avoid) && avoid.length >= 1 && avoid.length <= MAX_AVOIDED_EXERCISES && new Set(avoid).size === avoid.length,
      `Up to ${MAX_AVOIDED_EXERCISES} exercises can be left out of suggestions.`);
    avoid.forEach(name);
  }
  if (!own(item, 'plan')) return;
  const plan = record(item.plan, ['name', 'days']);
  name(plan.name);
  requireValue(Array.isArray(plan.days) && plan.days.length >= 1 && plan.days.length <= 7, 'Plan 1 to 7 days.');
  for (const value of plan.days) {
    const day = record(value, ['muscles'], ['exercises']);
    requireValue(Array.isArray(day.muscles) && day.muscles.length >= 1 && new Set(day.muscles).size === day.muscles.length &&
      day.muscles.every(muscle => MUSCLE_GROUPS.includes(muscle as MuscleGroup)), 'Choose at least one muscle for each day.');
    if (!own(day, 'exercises')) continue;
    requireValue(Array.isArray(day.exercises) && day.exercises.length >= 1 && day.exercises.length <= 100 &&
      new Set(day.exercises).size === day.exercises.length);
    day.exercises.forEach(name);
  }
}
function about(value: unknown) {
  const item = record(value, [], ['name', 'height', 'lengthUnit', 'weight', 'unit', 'birthYear', 'figure', 'injuries']);
  const amount = (key: string, max: number, message: string) => requireValue(typeof item[key] === 'number' &&
    Number.isFinite(item[key]) && (item[key] as number) > 0 && (item[key] as number) <= max, message);
  if (own(item, 'name')) name(item.name);
  if (own(item, 'height')) amount('height', 300, 'Enter a height greater than 0 and at most 300.');
  if (own(item, 'weight')) amount('weight', 1000, 'Enter a body weight greater than 0 and at most 1000.');
  requireValue(own(item, 'height') === own(item, 'lengthUnit') && own(item, 'weight') === own(item, 'unit'));
  choice(item, 'lengthUnit', ['cm', 'in']); choice(item, 'unit', ['kg', 'lb']); choice(item, 'figure', ['man', 'woman']);
  if (own(item, 'birthYear')) requireValue(Number.isInteger(item.birthYear) && (item.birthYear as number) >= 1900 &&
    (item.birthYear as number) <= 2200, 'Enter a valid birth year.');
  if (own(item, 'injuries')) {
    requireValue(Array.isArray(item.injuries) && item.injuries.length >= 1 && item.injuries.length <= 20, 'Save up to 20 injuries.');
    item.injuries.forEach(name);
  }
}
function targets(item: Record<string, unknown>) {
  // A bodyweight target is added load, so a negative value plans assistance.
  if (Object.prototype.hasOwnProperty.call(item, 'targetWeight')) requireValue(typeof item.targetWeight === 'number' &&
    Number.isFinite(item.targetWeight) && item.targetWeight >= (item.bodyweight === true ? -1000 : 0) && item.targetWeight <= 10000,
  item.bodyweight === true ? 'Enter a target added weight from -1000 to 10000, or leave it blank.'
    : 'Enter a target weight from 0 to 10000, or leave it blank.');
  if (own(item, 'targetSeconds')) requireValue(item.timed === true && typeof item.targetSeconds === 'number' &&
    Number.isInteger(item.targetSeconds) && item.targetSeconds >= 1 && item.targetSeconds <= MAX_SET_SECONDS,
  `Enter a whole-second target from 1 to ${MAX_SET_SECONDS}, or leave it blank.`);
  requireValue(!own(item, 'targetReps') || item.timed !== true, 'Set a time target, not a rep target, for a timed exercise.');
  for (const [key, max] of [['targetSets', 100], ['targetReps', 1000]] as const) {
    if (Object.prototype.hasOwnProperty.call(item, key)) requireValue(typeof item[key] === 'number' &&
      Number.isInteger(item[key]) && item[key] >= 1 && item[key] <= max,
    `Enter a whole-number ${key === 'targetSets' ? 'set' : 'rep'} target from 1 to ${max}, or leave it blank.`);
  }
}
function targetFields(version: number) {
  return [...(version >= 4 ? ['targetSets', 'targetReps', 'targetWeight'] : version >= 2 ? ['targetSets', 'targetReps'] : []),
    ...(version >= 5 ? ['superset', 'bodyweight'] : []), ...(version >= 7 ? ['timed', 'targetSeconds'] : [])];
}
function goals(value: unknown) {
  requireValue(Array.isArray(value) && value.length <= 100, 'Save up to 100 goals on this device.');
  const ids = new Set<string>(), keys = new Set<string>();
  for (const entry of value) {
    const goal = record(entry, ['id', 'name', 'unit', 'weight', 'reps', 'createdAt'], ['bodyweight']);
    identifier(goal.id, ids); name(goal.name); timestamp(goal.createdAt);
    requireValue(goal.unit === 'lb' || goal.unit === 'kg');
    if (Object.prototype.hasOwnProperty.call(goal, 'bodyweight')) requireValue(goal.bodyweight === true);
    requireValue(typeof goal.reps === 'number' && typeof goal.weight === 'number');
    validateSetValues(goal.reps, goal.weight, goal.bodyweight === true);
    const key = JSON.stringify([goal.name, goal.unit, goal.bodyweight === true]);
    requireValue(!keys.has(key), `There are two goals for "${goal.name as string}" (${goal.unit}${goal.bodyweight ? ', bodyweight' : ''}). ` +
      'Keep one goal for each exercise, unit and bodyweight setting.');
    keys.add(key);
  }
}
function workout(value: unknown, complete: boolean, ids: Set<string>, version: number) {
  // Workout IDs are unique across the whole document, so a reused workout still claims its ID here.
  const key = `workout:${version}:${complete}`;
  if (isChecked(value, key)) { identifier((value as Record<string, unknown>).id, ids); return; }
  const item = record(value, ['id', 'name', 'unit', 'startedAt', 'finishedAt', 'exercises'], version >= 4 ? ['note'] : []);
  identifier(item.id, ids); name(item.name); timestamp(item.startedAt);
  if (Object.prototype.hasOwnProperty.call(item, 'note')) validateWorkoutNote(item.note);
  requireValue(item.unit === 'lb' || item.unit === 'kg');
  if (complete) {
    timestamp(item.finishedAt);
    requireValue((item.finishedAt as number) >= (item.startedAt as number));
  } else requireValue(item.finishedAt === null);
  requireValue(Array.isArray(item.exercises) && item.exercises.length <= 100 && (!complete || item.exercises.length > 0));
  const entries = new Set<string>();
  for (const value of item.exercises) {
    const exercise = record(value, ['id', 'name', 'sets'], targetFields(version));
    identifier(exercise.id, entries); name(exercise.name);
    targets(exercise); exerciseDetail(exercise);
    requireValue(Array.isArray(exercise.sets) && exercise.sets.length <= 100 && (!complete || exercise.sets.length > 0));
    for (const value of exercise.sets) {
      const amount = exercise.timed === true ? 'seconds' : 'reps';
      const set = record(value, ['id', amount, 'weight'], [...(version >= 3 ? ['kind'] : []), ...(version >= 5 ? ['rpe'] : [])]);
      identifier(set.id, entries);
      const count = set[amount];
      requireValue(typeof count === 'number' && typeof set.weight === 'number');
      (exercise.timed === true ? validateTimedSetValues : validateSetValues)(count, set.weight, exercise.bodyweight === true);
      if (Object.prototype.hasOwnProperty.call(set, 'kind')) validateSetKind(set.kind);
      if (Object.prototype.hasOwnProperty.call(set, 'rpe')) validateRpe(set.rpe);
    }
  }
  supersets(item.exercises as Record<string, unknown>[]);
  remember(value, key);
}
/** Reject unknown fields as well as bad values; media/pose objects never cross this boundary. */
export function validateWorkoutData(value: unknown): WorkoutData {
  if (value !== null && typeof value === 'object' && checkedDocuments.has(value)) return value as WorkoutData;
  const version = value !== null && typeof value === 'object' ? (value as Record<string, unknown>).version : undefined;
  const known = version === 1 || version === 2 || version === 3 || version === 4 || version === 5 || version === 6 || version === 7 || version === 8;
  const item = record(value, ['version', 'revision', 'active', 'history'],
    version === 7 || version === 8 ? ['routines', 'goals', 'bodyLog', 'exerciseNotes', 'training', 'about']
      : version === 6 ? ['routines', 'goals', 'bodyLog', 'exerciseNotes'] : version === 5 ? ['routines', 'goals']
      : known && version !== 1 ? ['routines'] : []);
  requireValue(known && typeof item.revision === 'number' && Number.isSafeInteger(item.revision) && item.revision >= 0);
  requireValue(Array.isArray(item.history));
  requireValue(item.history.length <= MAX_COMPLETED_WORKOUTS, WORKOUT_LIMIT_MESSAGE);
  const ids = new Set<string>();
  if (item.active !== null) workout(item.active, false, ids, version);
  for (const value of item.history) workout(value, true, ids, version);
  if (Object.prototype.hasOwnProperty.call(item, 'routines')) once(item.routines, `routines:${version}`, () => {
    requireValue(Array.isArray(item.routines) && item.routines.length <= 100, 'Save up to 100 routines on this device.');
    const routineIds = new Set<string>();
    for (const value of item.routines) {
      const routine = record(value, ['id', 'name', 'unit', 'exercises']);
      identifier(routine.id, routineIds); name(routine.name);
      requireValue(routine.unit === 'lb' || routine.unit === 'kg');
      requireValue(Array.isArray(routine.exercises) && routine.exercises.length >= 1 && routine.exercises.length <= 100,
        'Add 1 to 100 named exercises to each routine.');
      const exerciseIds = new Set<string>();
      for (const value of routine.exercises) {
        const exercise = record(value, ['id', 'name'], targetFields(version));
        identifier(exercise.id, exerciseIds); name(exercise.name); targets(exercise); exerciseDetail(exercise);
      }
      supersets(routine.exercises as Record<string, unknown>[]);
    }
  });
  if (Object.prototype.hasOwnProperty.call(item, 'goals')) once(item.goals, 'goals', () => goals(item.goals));
  if (own(item, 'bodyLog')) once(item.bodyLog, `bodyLog:${version}`, () => bodyLog(item.bodyLog, version));
  if (own(item, 'exerciseNotes')) once(item.exerciseNotes, 'exerciseNotes', () => exerciseNotes(item.exerciseNotes));
  if (own(item, 'training')) once(item.training, `training:${version}`, () => training(item.training, version as number));
  if (own(item, 'about')) once(item.about, 'about', () => about(item.about));
  // Measured against the backup file and cloud limits; every record within the old cap stays valid.
  const fit = measureLibraryFit(JSON.stringify(value));
  requireValue(fitsLibrary(fit), STORAGE_LIMIT_MESSAGE);
  if (version === WORKOUT_SCHEMA_VERSION && frozen.has(item)) checkedDocuments.set(item, fit);
  // No defaults or writes: a valid legacy record at the size cap stays readable.
  return (version === WORKOUT_SCHEMA_VERSION ? value : { ...item, version: WORKOUT_SCHEMA_VERSION }) as WorkoutData;
}
/**
 * Validate a deep-frozen plain-data copy of `value`. Parts of earlier snapshots are shared, not copied, and
 * skip their already-passed checks; document-wide rules (IDs, counts, total size) are always checked again.
 */
export function workoutSnapshot(value: unknown): WorkoutData {
  const valid = validateWorkoutData(plainCopy(value));
  // A legacy record comes back as a new top-level object with the current version; freeze that too.
  return (Object.isFrozen(valid) ? valid : plainCopy(valid)) as WorkoutData;
}
/**
 * The same result as `workoutSnapshot({ ...valid, revision: valid.revision + 1 })`. The spread keeps the key
 * order, so the JSON differs only in the revision's digits: a document this module checked keeps every
 * other check, and its recorded size moves by the added digits instead of being serialized and measured again.
 */
export function nextRevisionSnapshot(valid: WorkoutData): WorkoutData {
  const revision = valid.revision + 1;
  const fit = checkedDocuments.get(valid);
  const next = fit && Number.isSafeInteger(revision)
    ? fitWithAddedDigits(fit, String(revision).length - String(valid.revision).length) : undefined;
  if (!next) return workoutSnapshot({ ...valid, revision });
  requireValue(fitsLibrary(next), STORAGE_LIMIT_MESSAGE);
  const copy = Object.freeze({ ...valid, revision });
  frozen.add(copy); checkedDocuments.set(copy, next);
  return copy;
}
/**
 * The size check recorded for a document this module checked, equal to `measureLibraryFit(JSON.stringify(data))`
 * because the document is deep-frozen. Undefined for any other object, which the caller must measure itself.
 */
export function checkedLibraryFit(data: WorkoutData): LibraryFit | undefined {
  return checkedDocuments.get(data);
}
/** Validates a library that is not the saved log, replacing the full-log explanations with ones that fit the source. */
function validateWithLimitMessages(value: unknown, count: string, storage: string, invalid = INVALID_DATA_MESSAGE): WorkoutData {
  try { return validateWorkoutData(value); }
  catch (error) {
    if (error instanceof WorkoutError && error.message === WORKOUT_LIMIT_MESSAGE) throw new WorkoutError('validation', count);
    if (error instanceof WorkoutError && error.message === STORAGE_LIMIT_MESSAGE) throw new WorkoutError('validation', storage);
    if (error instanceof WorkoutError && error.message === INVALID_DATA_MESSAGE) throw new WorkoutError('validation', invalid);
    throw error;
  }
}
/** Restore, guest copy and sync report a combined library that crosses a limit as a merge, not as a full save. */
export function validateMergedLibrary(value: unknown): WorkoutData {
  return validateWithLimitMessages(value,
    `Merging these would exceed the limit of ${MAX_COMPLETED_WORKOUTS} finished workouts. Nothing was changed. Delete old workouts first, then try again.`,
    "Merging these would exceed the workout log's storage limit. Nothing was changed. Delete old workouts or body log entries first, then try again.");
}
/**
 * Where a library that is not the saved log came from, so a refusal names it: a backup or CSV the person chose, this
 * device's saved workouts being exported or copied to the safety copy, the safety copy itself, or the guest records.
 */
export type LibrarySource = 'backup' | 'csv' | 'device' | 'safety-copy' | 'guest';
const fileCount = `This file has more than ${MAX_COMPLETED_WORKOUTS} finished workouts, the most a workout log holds. Nothing was changed.`;
const fileStorage = "This file is larger than the workout log's storage limit. Nothing was changed.";
// Device, safety-copy and guest records passed these checks when they were saved, so only a defect in the app reaches
// their messages, and one message per source names what was refused. Only a backup or the safety copy can come from a
// newer app; for the other sources validateWorkoutData refuses an unknown version with the invalid-data message.
const libraryMessages: Record<LibrarySource, { newer?: string; count: string; storage: string; invalid: string }> = {
  backup: { newer: `This backup comes from a newer version of ${APP_NAME}. Update the app on this device, then restore it. Nothing was changed.`,
    count: fileCount, storage: fileStorage,
    invalid: 'This file has workout data that is not valid, so nothing was changed. Choose another file, such as an unedited backup.' },
  // The CSV parser checks each row; what is left is a workout too large or too early for the log, not a damaged backup.
  csv: { count: fileCount, storage: fileStorage,
    invalid: 'This CSV has a workout the workout log cannot hold, for example more than 100 sets of one exercise, ' +
      'more than 100 exercises, or a start before 1970 in UTC. Nothing was saved. Correct it in the source app and export again, ' +
      'or check the UTC offset.' },
  device: sameMessage('The workouts saved on this device did not pass the backup checks, so no backup was made. Nothing on this device was changed.'),
  'safety-copy': { newer: `The safety copy on this phone was saved by a newer version of ${APP_NAME}. Update the app on this phone, then restore it. ` +
    'Nothing was changed.', ...sameMessage("The safety copy on this phone did not pass the workout log's checks, so it cannot be restored. Nothing was changed.") },
  guest: sameMessage("The workouts saved here before you signed in did not pass the workout log's checks, so they cannot be added. " +
    'Nothing was changed.'),
};
function sameMessage(message: string) { return { count: message, storage: message, invalid: message }; }
/** A backup or import file that is over a limit by itself says so, whatever the saved log holds. */
export function validateFileLibrary(value: unknown, source: LibrarySource = 'backup'): WorkoutData {
  const messages = libraryMessages[source];
  // Two devices can run different app versions; a newer schema is not damage, and updating fixes it.
  const version = value !== null && typeof value === 'object' ? (value as Record<string, unknown>).version : undefined;
  if (messages.newer && Number.isSafeInteger(version) && (version as number) > WORKOUT_SCHEMA_VERSION) {
    throw new WorkoutError('validation', messages.newer);
  }
  return validateWithLimitMessages(value, messages.count, messages.storage, messages.invalid);
}
