import type { TrainingSetup } from '@/types/training';
import type { Workout, WorkoutData, WorkoutExercise, WorkoutGoal, WorkoutRoutine, WorkoutSet } from '@/types/workout';
import { emptyWorkoutData, MAX_AVOIDED_EXERCISES, requireMergeLimits, validateMergedLibrary, validateWorkoutData, WorkoutError } from './workouts';

export interface SharedWorkoutSnapshot { readonly revision: number; readonly data: WorkoutData }
/**
 * A write whose answer may never arrive: the server can save it and the phone lose the signal. Kept until the baseline
 * records the write, so a later pass can tell that this device's own records came back, not another device's.
 */
export interface PendingWrite {
  /** What the cloud holds, at this revision, if the write was saved. */
  readonly sent: SharedWorkoutSnapshot;
  /** This device's library at the time: the ancestor of anything changed here since. */
  readonly local: WorkoutData;
}
export function validatePendingWrite(value: unknown): PendingWrite {
  const item = (value ?? {}) as Partial<PendingWrite>;
  return { sent: validateSharedSnapshot(item.sent), local: syncSnapshot(item.local as WorkoutData) };
}
/** Why the cloud refused, so the sync engine can wait, retry or ask for a sign-in. */
export type CloudProblem = 'offline' | 'stale' | 'signed-out' | 'busy' | 'full' | 'other';
export class CloudError extends WorkoutError {
  constructor(readonly problem: CloudProblem, message: string) { super('validation', message); this.name = 'CloudError'; }
}
export interface WorkoutCloud {
  /** Returns null when the cloud is still at `knownRevision`, so an unchanged library is not downloaded again. */
  read: (knownRevision?: number) => Promise<SharedWorkoutSnapshot | null>;
  /** Saves over exactly `expectedRevision` and returns the new revision; a 'stale' CloudError means another device saved first. */
  write: (expectedRevision: number, data: WorkoutData) => Promise<number>;
}
export interface WorkoutSyncMerge {
  readonly data: WorkoutData;
  /** An unfinished workout that gave way to a newer one from another device. Its logged sets are in History. */
  readonly movedToHistory: Workout | null;
}

function canonical(value: unknown): string {
  return JSON.stringify(value, (_key, item: unknown) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return item;
    // Code-unit order: collation can rank two distinct user-typed note names as equal,
    // which would make the order (and so the comparison) depend on insertion order.
    return Object.fromEntries(Object.entries(item).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0));
  });
}
const same = (a: unknown, b: unknown) => a === b || canonical(a ?? null) === canonical(b ?? null);

/**
 * A NUL or half an emoji is a valid string here, but Postgres refuses the whole library for one of them, which would
 * stop every later workout from syncing. JSON.stringify writes both as escapes.
 */
const UNSTORABLE = /\\u(?:0000|d[89a-f])/;
function storable(text: string): string {
  return text.replace(/\\(?:u(?:0000|d[89a-f][0-9a-f]{2})|[^])/g, escape => escape.length > 2 ? '\uFFFD' : escape);
}
/**
 * The part of a library that may leave this device. The body log and personal details stay here, so they are removed
 * before anything is compared, stored as a baseline or sent.
 */
export function syncSnapshot(data: WorkoutData): WorkoutData {
  // Stringifying drops undefined fields.
  const text = JSON.stringify({ ...validateWorkoutData(data), bodyLog: undefined, about: undefined, revision: 0 });
  return validateWorkoutData(JSON.parse(UNSTORABLE.test(text) ? storable(text) : text));
}
export function sameSyncData(a: WorkoutData, b: WorkoutData): boolean {
  return canonical(syncSnapshot(a)) === canonical(syncSnapshot(b));
}
export function validateSharedSnapshot(value: unknown): SharedWorkoutSnapshot {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new WorkoutError('validation', 'The sync snapshot is invalid.');
  const item = value as Record<string, unknown>;
  if (Object.keys(item).length !== 2 || !Number.isSafeInteger(item.revision) || (item.revision as number) < 0) {
    throw new WorkoutError('validation', 'The sync snapshot revision is invalid.');
  }
  return { revision: item.revision as number, data: syncSnapshot(validateWorkoutData(item.data)) };
}

/** One value changed on one side takes that side; changed on both, this device's. */
function pick<T>(base: T, device: T, cloud: T): T {
  return same(device, base) ? cloud : device;
}
type Combine<T> = (base: T | undefined, device: T, cloud: T) => T;
/** Three-way merge of keyed values. An edit beats a deletion, so nobody loses a change they made. */
function mergeMaps<T>(base: ReadonlyMap<string, T>, device: ReadonlyMap<string, T>, cloud: ReadonlyMap<string, T>,
  combine: Combine<T>): Map<string, T> {
  const result = new Map<string, T>();
  for (const key of new Set([...cloud.keys(), ...device.keys()])) {
    const before = base.get(key), mine = device.get(key), theirs = cloud.get(key);
    if (mine !== undefined && theirs !== undefined) {
      result.set(key, same(mine, theirs) || same(theirs, before) ? mine : same(mine, before) ? theirs : combine(before, mine, theirs));
    } else {
      const only = (mine ?? theirs)!;
      if (before === undefined || !same(only, before)) result.set(key, only);
    }
  }
  return result;
}
type Identified = { readonly id: string };
const byId = <T extends Identified>(values: readonly T[] | undefined) => new Map((values ?? []).map(value => [value.id, value]));
function mergeRecords<T extends Identified>(base: readonly T[] | undefined, device: readonly T[] | undefined, cloud: readonly T[] | undefined,
  combine: Combine<T> = (_before, mine) => mine): T[] {
  return [...mergeMaps(byId(base), byId(device), byId(cloud), combine).values()];
}
/** As mergeRecords, for lists whose order the person chose: the side that reordered wins, and additions stay by their neighbour. */
function mergeOrdered<T extends Identified>(base: readonly T[], device: readonly T[], cloud: readonly T[], combine: Combine<T>): T[] {
  const kept = byId(mergeRecords(base, device, cloud, combine));
  const ids = (values: readonly T[]) => values.map(value => value.id);
  const stillThere = new Set(ids(device));
  const moved = !same(ids(base).filter(id => stillThere.has(id)), ids(device).filter(id => base.some(value => value.id === id)));
  const [first, second] = moved ? [device, cloud] : [cloud, device];
  const order = ids(first);
  ids(second).forEach((id, index, all) => {
    if (!order.includes(id)) order.splice(index === 0 ? 0 : order.indexOf(all[index - 1]) + 1, 0, id);
  });
  return order.flatMap(id => kept.has(id) ? [kept.get(id)!] : []);
}
/** Merges each named field; a field absent from the result is left out rather than stored as undefined. */
function mergeFields<T extends object>(base: T | undefined, device: T, cloud: T): T {
  const keys = new Set([...Object.keys(cloud), ...Object.keys(device)]) as Set<keyof T>;
  return Object.fromEntries([...keys].map(key => [key, pick(base?.[key], device[key], cloud[key])])
    .filter(([, value]) => value !== undefined)) as T;
}

/** Superset members must stay neighbours, two or more; merging two edits can break that, which only undoes the grouping. */
function repairSupersets(exercises: readonly WorkoutExercise[]): WorkoutExercise[] {
  const places = new Map<string, number[]>();
  exercises.forEach((exercise, index) => {
    if (exercise.superset !== undefined) places.set(exercise.superset, [...(places.get(exercise.superset) ?? []), index]);
  });
  return exercises.map(exercise => {
    const at = exercise.superset === undefined ? undefined : places.get(exercise.superset);
    if (!at || (at.length > 1 && at[at.length - 1] - at[0] === at.length - 1)) return exercise;
    const plain = { ...exercise }; delete plain.superset; return plain;
  });
}
const mergeExercise: Combine<WorkoutExercise> = (base, device, cloud) => {
  // Reps and seconds never convert. splitTimed has separated two sides that both hold sets, so the side with sets is the real one.
  if (device.timed !== cloud.timed) return device.sets.length || !cloud.sets.length ? device : cloud;
  // A set is one observation: mixing one device's reps with the other's weight would record a set nobody did.
  const sets = mergeOrdered<WorkoutSet>(base?.sets ?? [], device.sets, cloud.sets, (_before, mine) => mine);
  const merged = { ...mergeFields<WorkoutExercise>(base, device, cloud), sets };
  return sets.some(set => set.weight < 0) ? { ...merged, bodyweight: true } : merged;
};
/**
 * One device can switch an exercise to timed while the other logs reps on it. Its sets cannot share one exercise, so the
 * timed one becomes a second exercise, under an ID that every device derives alike.
 */
function splitTimed(base: readonly WorkoutExercise[], device: readonly WorkoutExercise[], cloud: readonly WorkoutExercise[]) {
  const theirs = byId(cloud);
  const split = new Set(device.filter(({ id, timed, sets }) => {
    const other = theirs.get(id);
    return other && other.timed !== timed && sets.length > 0 && other.sets.length > 0;
  }).map(({ id }) => id));
  const separate = (exercises: readonly WorkoutExercise[]) => split.size === 0 ? exercises
    : exercises.map(exercise => exercise.timed && split.has(exercise.id) ? { ...exercise, id: `${exercise.id.slice(0, 74)}-timed` } : exercise);
  return [separate(base), separate(device), separate(cloud)] as const;
}
/** Keeps only what History may hold: exercises with logged sets. Null when nothing was logged. */
export function finishWorkout(workout: Workout, finishedAt: number): Workout | null {
  const exercises = repairSupersets(workout.exercises.filter(exercise => exercise.sets.length > 0));
  return exercises.length ? { ...workout, finishedAt, exercises } : null;
}
function isValidWorkout(workout: Workout): boolean {
  try {
    validateWorkoutData({ ...emptyWorkoutData(), ...(workout.finishedAt === null ? { active: workout } : { history: [workout] }) });
    return true;
  } catch { return false; }
}
/** The sets only the cloud's version has, as a finished workout of their own. Null when it has none. */
function onlyInCloud(base: Workout | undefined, device: Workout, cloud: Workout): Workout | null {
  const setsIn = (workout: Workout | undefined) => byId(workout?.exercises.flatMap(exercise => exercise.sets));
  const here = setsIn(device), before = setsIn(base);
  // A set that is unchanged since the baseline and missing here was removed here.
  return finishWorkout({ ...cloud, exercises: cloud.exercises.map(exercise => ({ ...exercise,
    sets: exercise.sets.filter(set => !here.has(set.id) && !same(set, before.get(set.id))) })) }, cloud.finishedAt ?? cloud.startedAt);
}
/**
 * The same workout edited on two devices keeps the sets logged on both. When they do not fit in one workout, such as
 * more than 100 sets of one exercise, `spill` receives the sets this device's version lacks.
 */
const mergeWorkout = (spill: (workout: Workout) => void): Combine<Workout> => (base, device, cloud) => {
  const apart = () => { const rest = onlyInCloud(base, device, cloud); if (rest) spill(rest); return device; };
  // Weights are entered in the workout's unit, so two units cannot share one list of sets.
  if (device.unit !== cloud.unit) return apart();
  const finishedAt = device.finishedAt === null ? cloud.finishedAt : cloud.finishedAt === null ? device.finishedAt
    : pick(base?.finishedAt ?? null, device.finishedAt, cloud.finishedAt);
  const exercises = repairSupersets(mergeOrdered(...splitTimed(base?.exercises ?? [], device.exercises, cloud.exercises), mergeExercise));
  const open = { ...mergeFields<Workout>(base, device, cloud), finishedAt: null, exercises };
  const merged = finishedAt === null ? open : finishWorkout(open, finishedAt);
  return merged && isValidWorkout(merged) ? merged : apart();
};
/** A workout of sets that did not fit in `id` is named after it. */
const apartId = (id: string, n: number) => `${id.slice(0, 70)}-more${n}`;
const APART = /^(.*)-more(\d+)$/s;
function freeId(id: string, taken: Set<string>): string {
  let n = 1;
  while (taken.has(apartId(id, n))) n += 1;
  taken.add(apartId(id, n)); return apartId(id, n);
}
/** The sets of `workout` that no other listed workout of the same origin holds. */
function setsNotIn(others: readonly Workout[], workout: Workout): Workout | null {
  const held = new Set(others.flatMap(other => other.exercises.flatMap(exercise => exercise.sets.map(set => set.id))));
  if (!workout.exercises.some(exercise => exercise.sets.some(set => held.has(set.id)))) return workout;
  return finishWorkout({ ...workout, exercises: workout.exercises.map(exercise => ({ ...exercise, sets: exercise.sets.filter(set => !held.has(set.id)) })) },
    workout.finishedAt ?? workout.startedAt);
}
/** A set corrected on one device while another moved it into a workout of its own would otherwise count twice. */
function countOnce(workouts: readonly Workout[]): Workout[] {
  const result = new Map(workouts.map(workout => [workout.id, workout]));
  const apart = workouts.flatMap(workout => { const match = APART.exec(workout.id); return match ? [{ workout, origin: match[1], n: Number(match[2]) }] : []; });
  for (const { workout, origin, n } of apart.sort((a, b) => a.n - b.n)) {
    // With a long ID the moved workout begins with the same 70 characters, so it must never be compared with itself.
    const earlier = [...result.values()].filter(other => {
      const moved = apart.find(item => item.workout.id === other.id && item.origin === origin);
      return moved ? moved.n < n : other.id.slice(0, 70) === origin;
    });
    const rest = setsNotIn(earlier, workout);
    if (rest) result.set(workout.id, rest); else result.delete(workout.id);
  }
  return [...result.values()];
}
/** Merges two libraries' workouts. Sets that do not fit beside the others become a workout with an ID nothing here uses. */
function mergeWorkouts(base: readonly Workout[], device: readonly Workout[], cloud: readonly Workout[]): Workout[] {
  const spilled: Workout[] = [];
  const merged = mergeRecords(base, device, cloud, mergeWorkout(workout => { spilled.push(workout); }));
  const taken = new Set([...base, ...device, ...cloud].map(workout => workout.id));
  return countOnce([...merged, ...spilled.map(workout => ({ ...workout, id: freeId(workout.id, taken) }))]);
}
/** For workouts both sides have: the sets only `theirs` holds, as finished workouts of their own. */
export function missingSets(mine: readonly Workout[], theirs: readonly Workout[]): Workout[] {
  const taken = new Set([...mine, ...theirs].map(workout => workout.id));
  return theirs.flatMap(workout => {
    const family = mine.filter(other => other.id === workout.id || APART.exec(other.id)?.[1] === workout.id.slice(0, 70));
    const rest = family.length ? setsNotIn(family, workout) : null;
    const closed = rest && finishWorkout(rest, rest.finishedAt ?? rest.startedAt);
    return closed ? [{ ...closed, id: freeId(workout.id, taken) }] : [];
  });
}
/**
 * `mine` with the sets that only `theirs`, an earlier copy of the same library, still has. Everything else about a
 * workout stays as it is in `mine`: a copy cannot tell a setting that was turned off from one that was lost.
 */
export function withSetsOf(mine: readonly Workout[], theirs: readonly Workout[]): Workout[] {
  const own = byId(mine);
  return mergeWorkouts([], mine, theirs).map(workout => {
    const saved = own.get(workout.id);
    if (!saved) return workout;
    const kept = saved.exercises.map(exercise => {
      const sets = workout.exercises.find(other => other.id === exercise.id && other.timed === exercise.timed)?.sets ?? exercise.sets;
      return { ...exercise, sets, ...(sets.some(set => set.weight < 0) ? { bodyweight: true as const } : {}) };
    });
    // What is left belongs to an exercise that is gone here, or that counted seconds on one side and reps on the other.
    const known = byId(saved.exercises), held = new Set(kept.flatMap(exercise => exercise.sets.map(set => set.id)));
    const added = workout.exercises.flatMap(exercise => {
      const plain = { ...exercise, id: known.has(exercise.id) ? `${exercise.id.slice(0, 74)}-copy` : exercise.id, sets: exercise.sets.filter(set => !held.has(set.id)) };
      delete plain.superset; return plain.sets.length ? [plain] : [];
    });
    return { ...saved, exercises: [...kept, ...added] };
  });
}
/** Each device can create its own goal for one exercise, unit and bodyweight setting; the newer one is the current intention. */
function onePerExercise(goals: readonly WorkoutGoal[]): WorkoutGoal[] {
  const kept = new Map<string, WorkoutGoal>();
  for (const goal of goals) {
    const key = JSON.stringify([goal.name, goal.unit, goal.bodyweight === true]), other = kept.get(key);
    const newer = !other || goal.createdAt > other.createdAt || (goal.createdAt === other.createdAt && goal.id > other.id);
    if (newer) kept.set(key, goal);
  }
  return goals.filter(goal => [...kept.values()].includes(goal));
}

/**
 * Merges this device's library with the cloud's, given the last library both agreed on, without asking anything.
 * Records changed on one side take that change. A workout changed on both keeps every logged set; any other value
 * changed on both keeps this device's. The body log and personal details are always this device's own.
 */
export function mergeWorkoutSync(base: WorkoutData, device: WorkoutData, cloud: WorkoutData): WorkoutSyncMerge {
  const mine = validateWorkoutData(device);
  base = syncSnapshot(base); device = syncSnapshot(device); cloud = syncSnapshot(cloud);
  // Active and finished workouts share one ID space, so finishing on another device is an edit, not a deletion.
  const workouts = (data: WorkoutData) => [...data.history, ...(data.active ? [data.active] : [])];
  const merged = mergeWorkouts(workouts(base), workouts(device), workouts(cloud));
  const open = merged.filter(workout => workout.finishedAt === null)
    .sort((a, b) => b.startedAt - a.startedAt || (a.id < b.id ? 1 : -1));
  // The end of a workout left open elsewhere is unknown, so it closes at its start rather than with an invented length.
  const closed = open.slice(1).flatMap(workout => finishWorkout(workout, workout.startedAt) ?? []);
  const history = [...merged.filter(workout => workout.finishedAt !== null), ...closed]
    .sort((a, b) => b.finishedAt! - a.finishedAt! || (a.id < b.id ? -1 : 1));
  const routines = mergeRecords<WorkoutRoutine>(base.routines, device.routines, cloud.routines);
  const goals = onePerExercise(mergeRecords(base.goals, device.goals, cloud.goals));
  // fromEntries keeps exercise names such as "__proto__" as own keys.
  const notes = (data: WorkoutData) => new Map(Object.entries(data.exerciseNotes ?? {}));
  const exerciseNotes = Object.fromEntries(mergeMaps(notes(base), notes(device), notes(cloud), (_before, note) => note));
  const answers = mergeFields<TrainingSetup>(base.training, device.training ?? {}, cloud.training ?? {});
  // Marked and unmarked one exercise at a time, so each device's changes count.
  const marks = (data: WorkoutData) => new Map((data.training?.avoid ?? []).map(name => [name, true]));
  const avoid = [...mergeMaps(marks(base), marks(device), marks(cloud), () => true).keys()].slice(0, MAX_AVOIDED_EXERCISES);
  const training = Object.fromEntries(Object.entries({ ...answers, avoid }).filter(([key]) => key !== 'avoid' || avoid.length)) as TrainingSetup;
  requireMergeLimits(0, Object.keys(exerciseNotes).length);
  const data = validateMergedLibrary({ version: mine.version, revision: mine.revision, active: open[0] ?? null, history,
    ...(routines.length || device.routines || cloud.routines ? { routines } : {}),
    ...(goals.length || device.goals || cloud.goals ? { goals } : {}),
    ...(mine.bodyLog ? { bodyLog: mine.bodyLog } : {}),
    ...(Object.keys(exerciseNotes).length || device.exerciseNotes || cloud.exerciseNotes ? { exerciseNotes } : {}),
    ...(Object.keys(training).length ? { training } : {}),
    ...(mine.about ? { about: mine.about } : {}) });
  return { data, movedToHistory: closed[0] ?? null };
}
