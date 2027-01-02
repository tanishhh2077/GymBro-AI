import type { MuscleGroup } from '@/types/training';
import type { RoutineExerciseInput, SetKind, WeightUnit, Workout, WorkoutData, WorkoutExercise, WorkoutRoutine, WorkoutSet } from '@/types/workout';
import { BUILT_IN_EXERCISES } from './exerciseCatalog';

/** A workout being arranged before it starts. Nothing is saved until Start workout. */
export interface WorkoutDraft { readonly name: string; readonly unit: WeightUnit; readonly exercises: readonly DraftExercise[]; /** Why this list differs from the usual one. */ readonly note?: string;
  /** On a lighter day: the sets each exercise has otherwise, by its id here. */ readonly usualSets?: Readonly<Record<string, number>>;
  /** On a shorter day: the exercises left out of it. */ readonly leftOut?: readonly RoutineExerciseInput[] }
export interface DraftExercise extends RoutineExerciseInput { readonly id: string }

export const GROUPS: readonly MuscleGroup[] = ['legs', 'chest', 'back', 'shoulders', 'arms', 'core'];
export const GROUP_NAMES: Record<MuscleGroup, string> = { legs: 'Legs', chest: 'Chest', back: 'Back', shoulders: 'Shoulders', arms: 'Arms', core: 'Core' };
const GROUP_OF: Record<string, MuscleGroup> = { Legs: 'legs', Glutes: 'legs', Calves: 'legs', Chest: 'chest', Back: 'back', Shoulders: 'shoulders', Arms: 'arms', Core: 'core' };

// The figure's muscle numbers: 1 front of the thighs, 2 glutes, 3 back of the thighs, 4 calves, 5 chest, 6 back, 7 shoulders, 8 arms, 9 core.
export const GROUP_LIGHTS: Record<MuscleGroup, readonly number[]> = { legs: [1, 2, 3, 4], chest: [5], back: [6], shoulders: [7], arms: [8], core: [9] };
const LABEL_LIGHTS: Record<string, readonly number[]> = { Legs: [1], Glutes: [2], Calves: [4], Chest: [5], Back: [6], Shoulders: [7], Arms: [8], Core: [9] };
/** Exercises that clearly train more than the one muscle the catalog names. */
const MORE_LIGHTS: Record<string, readonly number[]> = {
  'Back squat': [1, 2], 'Front squat': [1, 2], 'Goblet squat': [1, 2], 'Hack squat': [1, 2], 'Bulgarian split squat': [1, 2], Lunge: [1, 2], 'Leg press': [1, 2],
  'Romanian deadlift': [2, 3], 'Seated leg curl': [3], 'Lying leg curl': [3], 'Hip thrust': [2, 3], 'Glute bridge': [2, 3], Deadlift: [2, 3, 6], 'Back extension': [2, 3, 6],
  'Bench press': [5, 8], 'Dumbbell bench press': [5, 8], 'Incline bench press': [5, 7, 8], 'Incline dumbbell press': [5, 7, 8], 'Decline bench press': [5, 8],
  'Chest press': [5, 8], 'Push-up': [5, 8], Dip: [5, 8], 'Pull-up': [6, 8], 'Chin-up': [6, 8], 'Lat pulldown': [6, 8], 'Seated cable row': [6, 8], 'Bent-over row': [6, 8],
  'One-arm dumbbell row': [6, 8], 'Chest-supported row': [6, 8], 'Machine row': [6, 8], 'Overhead press': [7, 8], 'Dumbbell shoulder press': [7, 8], 'Face pull': [6, 7], 'Reverse dumbbell fly': [6, 7],
};
const CATALOG = new Map(BUILT_IN_EXERCISES.map(exercise => [exercise.name, exercise]));
const NONE: readonly number[] = [];
/** A name as people type it: any case, with or without hyphens. */
const plain = (name: string) => name.toLowerCase().replace(/[\s-]+/g, ' ').trim();
const PLAIN_NAMES = new Map(BUILT_IN_EXERCISES.map(exercise => [plain(exercise.name), exercise.name]));
/**
 * Names people type themselves, by the plain word in them, and the catalog exercise that trains the same muscles.
 * The first match wins, so the word for the movement comes before a word for the bench, grip or position: a chest
 * supported row is a row, and a Nordic curl is a leg curl.
 */
const TYPED: readonly (readonly [RegExp, string])[] = [
  [/\b(calf|calves)\b/, 'Standing calf raise'], [/\b(leg (raise|lift)s?|planks?|crunch(es)?|sit ?ups?|abs?|core)\b/, 'Cable crunch'],
  [/\b(leg curl|hamstring|nordic)/, 'Lying leg curl'], [/\b(leg extension|quads?)\b/, 'Leg extension'], [/\b(rdl|romanian|stiff)/, 'Romanian deadlift'],
  [/\b(glutes?|hip thrusts?)\b/, 'Hip thrust'], [/\b(squats?|leg press|lunges?|legs?|step ?ups?)\b/, 'Back squat'], [/\bdeadlifts?\b/, 'Deadlift'],
  [/\b(tricep|bicep|curls?|skull|push ?down)/, 'Barbell curl'], [/\b(upright rows?|rear delt|lat raises?)/, 'Lateral raise'],
  [/\b(rows?|pull ?ups?|chin ?ups?|pull ?downs?)\b/, 'Bent-over row'], [/\b(shoulder|overhead press|military|delts?|lateral|side raise|ohp)/, 'Overhead press'],
  [/^(?!.*\bchest\b).*\bdips?\b/, 'Dip'], [/\b(bench|chest|push ?ups?|pecs?|dips?)\b/, 'Bench press'], [/\b(lats?|back)\b/, 'Bent-over row'],
];
function knownAs(name: string): string {
  if (CATALOG.has(name)) return name;
  const typed = plain(name);
  return PLAIN_NAMES.get(typed) ?? PLAIN_NAMES.get(typed.replace(/s$/, '')) ?? TYPED.find(([word]) => word.test(typed))?.[1] ?? name;
}

/** Other names the catalog lists for one exercise only, without words that name a muscle. */
const ALIASES = new Map(BUILT_IN_EXERCISES.flatMap(exercise => (exercise.aliases ?? []).map(alias => [plain(alias), exercise.name] as const))
  .filter(([alias], _i, all) => all.filter(([other]) => other === alias).length === 1 && !/^(triceps|traps|obliques)$/.test(alias)).concat([['squat', 'Back squat']]));
/**
 * The one exercise a name stands for: "Pull ups" and "pull-up", or an imported "Bench Press (Barbell)" and "Bench press".
 * Unlike knownAs it never settles for a similar exercise; a name it does not know stands for itself.
 */
function exactLift(name: string): string {
  const typed = plain(name), known = (text: string) => [text, text.replace(/s$/, '')].map(word => PLAIN_NAMES.get(word) ?? ALIASES.get(word)).find(Boolean);
  const [, lift, equipment] = /^(.+?) \((.+)\)$/.exec(typed) ?? [];
  if (!lift) return known(typed) ?? typed;
  const bare = known(lift);
  return known(`${equipment} ${lift}`) ?? (bare && plain(CATALOG.get(bare)!.equipment) === equipment ? bare : typed);
}
export const sameLift = (a: string, b: string) => exactLift(a) === exactLift(b);

/** The exercise a sentence names, as the person's own log writes it; the longest name wins, so a front squat is not a squat. */
export function liftIn(sentence: string, logged: readonly string[] = []): string | undefined {
  const text = ` ${plain(sentence.replace(/[^\p{L}\p{N}\s-]/gu, ' '))} `;
  const names = [...logged.map(name => [plain(name), name] as const), ...PLAIN_NAMES, ...ALIASES, ['bench', 'Bench press'] as const, ['rdl', 'Romanian deadlift'] as const];
  const [found] = names.filter(([name]) => name.length > 2 && [name, `${name}s`, `${name}es`].some(word => text.includes(` ${word} `))).sort((a, b) => b[0].length - a[0].length);
  return found && (logged.find(name => sameLift(name, found[1])) ?? found[1]);
}

/** The muscles to light for an exercise; none for a name that says nothing about them. */
export function lightsFor(name: string): readonly number[] {
  const known = knownAs(name);
  return MORE_LIGHTS[known] ?? LABEL_LIGHTS[CATALOG.get(known)?.muscle ?? ''] ?? NONE;
}
export function groupFor(name: string): MuscleGroup | null { return GROUP_OF[CATALOG.get(knownAs(name))?.muscle ?? ''] ?? null; }
export function equipmentFor(name: string): string { return CATALOG.get(name)?.equipment ?? ''; }
/** Muscle groups an exercise list trains, in the usual order. */
export function groupsOf(exercises: readonly { readonly name: string }[]): MuscleGroup[] {
  const found = new Set(exercises.map(exercise => groupFor(exercise.name)));
  return GROUPS.filter(group => found.has(group));
}

/** What people call a day that trains these muscles. */
export function dayName(groups: readonly MuscleGroup[]): string {
  const names = GROUPS.filter(group => groups.includes(group)), key = names.join();
  if (!names.length) return '';
  const known: Record<string, string> = { legs: 'Leg Day', 'legs,core': 'Lower Body', 'back,arms': 'Pull Day', 'chest,shoulders,arms': 'Push Day' };
  if (known[key]) return known[key];
  if (names.length === 1) return `${GROUP_NAMES[names[0]]} Day`;
  if (names.length === 2) return `${GROUP_NAMES[names[0]]} and ${GROUP_NAMES[names[1]].toLowerCase()}`;
  return names.includes('legs') ? 'Full Body' : 'Upper Body';
}

type Row = readonly [name: string, sets: number, reps: number];
const ROWS: Record<Exclude<MuscleGroup, 'arms'>, readonly Row[]> = {
  legs: [['Back squat', 4, 5], ['Romanian deadlift', 3, 8], ['Leg press', 3, 10], ['Standing calf raise', 3, 15]],
  chest: [['Bench press', 4, 6], ['Incline dumbbell press', 3, 10], ['Cable fly', 3, 12], ['Push-up', 3, 12]],
  back: [['Bent-over row', 4, 8], ['Lat pulldown', 3, 10], ['Face pull', 3, 15], ['Seated cable row', 3, 10]],
  shoulders: [['Overhead press', 4, 6], ['Lateral raise', 3, 12], ['Reverse dumbbell fly', 3, 15]],
  core: [['Cable crunch', 3, 12], ['Plank', 3, 45], ['Leg raise', 3, 10]],
};
const TRICEPS: readonly Row[] = [['Triceps pushdown', 3, 12], ['Overhead triceps extension', 3, 12]];
const BICEPS: readonly Row[] = [['Barbell curl', 3, 10], ['Hammer curl', 3, 12]];

/** Pressing already works the triceps and pulling the biceps, so each day trains the arm muscle that belongs to it. */
function armRows(groups: readonly MuscleGroup[]): readonly Row[] {
  const pushing = groups.includes('chest') || groups.includes('shoulders'), pulling = groups.includes('back');
  if (pushing && !pulling) return TRICEPS;
  if (pulling && !pushing) return BICEPS;
  return [BICEPS[0], TRICEPS[0], BICEPS[1], TRICEPS[1]];
}

/** The latest finished entry of an exact exercise name, whatever its unit. */
function latest(history: readonly Workout[], name: string): WorkoutExercise | undefined {
  let found: WorkoutExercise | undefined, at = -Infinity;
  for (const workout of history) {
    if (workout.finishedAt === null || workout.finishedAt <= at) continue;
    const exercise = workout.exercises.find(item => item.name === name && item.sets.length);
    if (exercise) { found = exercise; at = workout.finishedAt; }
  }
  return found;
}

/**
 * A plan row for a name: how the person logged it last (bodyweight, timed), or how the catalog describes it, with
 * three sets of ten unless a row says otherwise.
 */
export function plannedExercise(name: string, history: readonly Workout[], sets = 3, amount?: number): RoutineExerciseInput {
  const last = latest(history, name), known = CATALOG.get(name);
  const bodyweight = last ? last.bodyweight === true : known?.equipment === 'Bodyweight';
  const timed = last ? last.timed === true : known?.timed === true;
  return { name, targetSets: sets, ...(timed ? { targetSeconds: known?.timed && amount ? amount : 45 } : { targetReps: known?.timed ? 10 : amount ?? 10 }),
    ...(bodyweight ? { bodyweight: true as const } : {}), ...(timed ? { timed: true as const } : {}) };
}

/** A workout for the chosen muscles: the main lift of each first, then the smaller ones. Arms and core wait until the lifts that need them fresh are done. */
export function draftFromMuscles(groups: readonly MuscleGroup[], unit: WeightUnit, history: readonly Workout[], newId: () => string): WorkoutDraft {
  const chosen = GROUPS.filter(group => groups.includes(group));
  const rows = chosen.map(group => group === 'arms' ? armRows(chosen) : ROWS[group]);
  const count = chosen.length === 1 ? 4 : chosen.length === 2 ? 5 : 6, picked: Row[] = [];
  for (let rank = 0; rank < 4 && picked.length < count; rank++) for (const row of rows) if (row[rank] && picked.length < count) picked.push(row[rank]);
  const late = ([name]: Row) => { const group = groupFor(name); return group === 'core' ? 2 : group === 'arms' ? 1 : 0; };
  picked.sort((a, b) => late(a) - late(b));
  // Someone with nothing logged learns the lifts first: three lighter sets, no heavy sets of five.
  const fresh = !history.length;
  return { name: dayName(chosen), unit, exercises: picked.map(([name, sets, amount]) => ({ ...plannedExercise(name, history, fresh ? 3 : sets, fresh ? Math.max(8, amount) : amount), id: newId() })) };
}

export function draftFromRoutine(routine: WorkoutRoutine, newId: () => string): WorkoutDraft {
  return { name: routine.name, unit: routine.unit, exercises: routine.exercises.map(exercise => ({ ...exercise, id: newId() })) };
}

const regular = (sets: readonly WorkoutSet[]) => sets.filter(set => set.kind !== 'warmup');
export const amountOf = (set: WorkoutSet) => set.reps ?? set.seconds;

/** The plan to repeat an exercise: its own targets where it has them, otherwise what was done. */
export function planOf(exercise: WorkoutExercise): RoutineExerciseInput {
  const done = regular(exercise.sets), { name, superset, bodyweight, timed, targetWeight } = exercise;
  const amount = (timed ? exercise.targetSeconds : exercise.targetReps) ?? (done.length ? amountOf(done[0]) : undefined);
  const sets = exercise.targetSets ?? (done.length || undefined);
  return { name, ...(superset !== undefined ? { superset } : {}), ...(bodyweight ? { bodyweight } : {}), ...(timed ? { timed } : {}),
    ...(targetWeight !== undefined ? { targetWeight } : {}), ...(sets !== undefined ? { targetSets: sets } : {}),
    ...(amount !== undefined ? timed ? { targetSeconds: amount } : { targetReps: amount } : {}) };
}
export function draftFromWorkout(workout: Workout, newId: () => string): WorkoutDraft {
  return { name: workout.name, unit: workout.unit, exercises: workout.exercises.map(exercise => ({ ...planOf(exercise), id: newId() })) };
}

/** Takes one exercise out. A superset needs two, so a partner left alone becomes a plain exercise. */
export function withoutExercise(exercises: readonly DraftExercise[], id: string): DraftExercise[] {
  const kept = exercises.filter(exercise => exercise.id !== id);
  return kept.map(exercise => {
    if (exercise.superset === undefined || kept.filter(other => other.superset === exercise.superset).length > 1) return exercise;
    const alone = { ...exercise }; delete (alone as { superset?: string }).superset;
    return alone;
  });
}

/** Whole calendar days from one moment to another, on this device's clock. */
export function daysBetween(then: number, now: number): number {
  const day = (time: number) => { const d = new Date(time); return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()); };
  return Math.max(0, Math.round((day(now) - day(then)) / 86_400_000));
}

const RECENT_DAYS = 42;
/** The latest workout of each name done lately, newest first. */
export function recentWorkouts(history: readonly Workout[], now: number): readonly Workout[] {
  const newest = new Map<string, Workout>();
  const done = history.filter(workout => workout.finishedAt !== null).sort((a, b) => b.finishedAt! - a.finishedAt!);
  for (const workout of done) if (!newest.has(workout.name) && daysBetween(workout.finishedAt!, now) <= RECENT_DAYS) newest.set(workout.name, workout);
  return [...newest.values()];
}
/**
 * What to offer on Lift. `last` is the latest workout. `next` is the one they did longest ago among those they have
 * been doing lately, which in any repeating split is the one that comes round next.
 */
export function workoutOffers(history: readonly Workout[], now: number): { last?: Workout; next?: Workout } {
  const done = history.filter(workout => workout.finishedAt !== null).sort((a, b) => b.finishedAt! - a.finishedAt!);
  const last = done[0], next = recentWorkouts(history, now).filter(workout => workout.name !== last?.name).at(-1);
  return { ...(last ? { last } : {}), ...(next ? { next } : {}) };
}

export const regularCount = (exercise: WorkoutExercise) => regular(exercise.sets).length;
/** All planned sets are logged. Without a planned number an exercise is never full. */
export const isFull = (exercise: WorkoutExercise) => exercise.targetSets !== undefined && regularCount(exercise) >= exercise.targetSets;
/** Nothing more is expected here: full, or begun when no number was planned. */
export const isDone = (exercise: WorkoutExercise) => exercise.targetSets === undefined ? regularCount(exercise) > 0 : isFull(exercise);
/** The exercise to carry on with: one already begun, or else the first with sets left. */
export function nextExercise(workout: Workout): WorkoutExercise | undefined {
  return workout.exercises.find(exercise => exercise.sets.length > 0 && !isDone(exercise)) ?? workout.exercises.find(exercise => !isDone(exercise));
}

/** Where to go once a set is saved: which exercise, or the list, and whether to rest first. */
export function afterSet(workout: Workout, exerciseId: string, kind: SetKind): { exerciseId?: string; rest: boolean } {
  const at = workout.exercises.findIndex(exercise => exercise.id === exerciseId), exercise = workout.exercises[at];
  if (!exercise) return { rest: false };
  if (kind === 'warmup') return { exerciseId, rest: true };
  if (exercise.superset !== undefined) {
    const group = workout.exercises.filter(other => other.superset === exercise.superset), from = group.indexOf(exercise);
    const others = [...group.slice(from + 1), ...group.slice(0, from)];
    const behind = others.find(other => !isFull(other) && regularCount(other) < regularCount(exercise));
    if (behind) return { exerciseId: behind.id, rest: false };
    const next = group.find(other => !isFull(other));
    if (next) return { exerciseId: next.id, rest: true };
  } else if (!isFull(exercise)) return { exerciseId, rest: true };
  return { rest: workout.exercises.some(other => !isDone(other)) };
}

export const weightStep = (unit: WeightUnit) => unit === 'kg' ? 2.5 : 5;
export const barWeight = (unit: WeightUnit) => unit === 'kg' ? 20 : 45;
export interface SetValues { readonly weight: number; readonly amount: number }

/**
 * The values to show for the next working set: this workout's last set, else the same set last time, else the plan.
 * With nothing to go on it starts light, at an empty bar or a small weight.
 */
export function suggestedSet(exercise: WorkoutExercise, previous: readonly WorkoutSet[], unit: WeightUnit): SetValues {
  const now = regular(exercise.sets), today = now.at(-1), before = previous[Math.min(now.length, previous.length - 1)];
  const light = exercise.bodyweight ? 0 : equipmentFor(exercise.name) === 'Barbell' ? barWeight(unit) : unit === 'kg' ? 10 : 20;
  const planned = exercise.timed ? exercise.targetSeconds : exercise.targetReps;
  return { weight: today?.weight ?? before?.weight ?? exercise.targetWeight ?? light,
    amount: planned ?? (before && amountOf(before)) ?? (today && amountOf(today)) ?? (exercise.timed ? 45 : 10) };
}
/** Half the working weight, rounded to what the plates allow. */
export function warmupWeight(weight: number, unit: WeightUnit): number {
  const step = weightStep(unit);
  return weight <= 0 ? weight : Math.round(weight / 2 / step) * step;
}

/** How long to rest when the person has not chosen: longer after heavy sets of few reps. */
export function usualRest(exercise: WorkoutExercise): number {
  const reps = exercise.timed ? undefined : exercise.targetReps ?? exercise.sets.at(-1)?.reps;
  return reps === undefined ? 60 : reps <= 6 ? 120 : 90;
}

/** The heaviest working set of an exercise in finished workouts that used this unit. */
export function bestWeight(data: WorkoutData, exercise: RoutineExerciseInput, unit: WeightUnit): number | undefined {
  let best: number | undefined;
  for (const workout of data.history) if (workout.unit === unit) for (const item of workout.exercises) {
    if (item.name !== exercise.name || item.bodyweight || item.timed) continue;
    for (const set of regular(item.sets)) if (set.weight > 0 && (best === undefined || set.weight > best)) best = set.weight;
  }
  return best;
}

/** An exercise name inside a sentence. Names people typed, and names from places, keep their capitals. */
export function nameInSentence(name: string): string {
  return CATALOG.has(name) && !/^(Romanian|Bulgarian|Russian)/.test(name) ? name[0].toLowerCase() + name.slice(1) : name;
}

/** The largest jump in weight worth making at once: the top of the American College of Sports Medicine's 2 to 10%. */
const MOST_JUMP = .1;
/**
 * One plain rule for the main lift: every planned rep done means a little more next time, otherwise the same weight.
 * Where the next plate is a big jump for a light lift, two more reps in every set come first.
 */
export function nextTime(workout: Workout): { exercise: string; weight: number; more: boolean; /** Reps to try first, at the same weight. */ reps?: number } | null {
  const main = workout.exercises.find(exercise => regularCount(exercise) > 0);
  if (!main || main.timed || main.bodyweight || main.targetReps === undefined || main.targetSets === undefined) return null;
  const sets = regular(main.sets), top = Math.max(...sets.map(set => set.weight));
  if (top <= 0) return null;
  const least = Math.min(...sets.map(amountOf)), ready = sets.length >= main.targetSets && sets.every(set => set.weight === top) && least >= main.targetReps, step = weightStep(workout.unit);
  const more = ready && (step <= top * MOST_JUMP || least >= main.targetReps + 2);
  return { exercise: main.name, weight: more ? top + step : top, more, ...(ready && !more ? { reps: least + 1 } : {}) };
}
