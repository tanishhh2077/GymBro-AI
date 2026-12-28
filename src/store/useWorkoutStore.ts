import { createStore } from 'zustand/vanilla';
import { BODY_MEASUREMENT_NAMES, emptyWorkoutData, MAX_BODY_ENTRIES, MAX_EXERCISE_NOTES, validateBodyNote, validateExerciseNote, validateGroupId, validateRpe, validateSetKind, validateSetValues, validateTimedSetValues, validateWorkoutData, validateWorkoutNote, WORKOUT_LIMIT_MESSAGE, workoutSnapshot, WorkoutError } from '@/core/workouts';
import type { RoutineExerciseInput, RoutineInput, SetKind, WeightUnit, Workout, WorkoutData, WorkoutExercise, WorkoutGoal, WorkoutGoalInput, WorkoutResult, WorkoutRoutine, WorkoutSet } from '@/types/workout';
import { createWorkoutRepository, type WorkoutRepository } from './workoutRepository';
import { createSyncPass, type SyncOutcome } from './syncPass';
import { mergeWorkoutBackup, stalePreviewMessage, type MergeSource, type WorkoutBackup } from '@/core/workoutBackup';
import type { PersonalDetails, TrainingSetup } from '@/types/training';
import type { BodyEntry, BodyEntryInput } from '@/types/body';
import type { WorkoutCloud } from '@/core/workoutSync';
interface WorkoutDeps { id: () => string; now: () => number }
/**
 * The result of adding a record under the ID its form took from `newId`. A save can land although the app was told
 * it failed (an IndexedDB commit that finishes after the repository's 10 s bound), so that ID may already be stored:
 * - stored with identical values: it is this form's earlier save, and nothing is written;
 * - stored with other values, or taken by another record: a stored record is never replaced, so the input is added
 *   under a fresh ID;
 * - not stored: the input is added under the form's ID.
 * `id` is present when the form passed an ID and the store got as far as choosing one. It names the record the form's
 * values are stored under, or were being written under when the save failed.
 */
export type AddResult = WorkoutResult & { readonly id?: string };
export interface CompletedWorkoutCorrection {
  name: string;
  /** Omitted keeps the saved note; blank text removes it in the same correction save. */
  note?: string;
  /** Send `seconds` for a timed exercise's sets and `reps` for all others. rpe: omitted keeps the saved rating, null clears it, a number replaces it. */
  exercises: readonly { id: string; sets: readonly { id: string; reps?: number; seconds?: number; weight: number; kind?: SetKind; rpe?: number | null }[] }[];
}
export interface WorkoutState {
  data: WorkoutData; loaded: boolean; busy: boolean; needsReload: boolean; error: string | null;
  /** The last load failed, so the stored library may be unreadable and a rescue file is offered. */
  loadFailed: boolean;
  /** The stored record exactly as read, unvalidated, for that rescue file. Never writes. */
  readStoredRecord: () => Promise<unknown>;
  load: () => Promise<WorkoutResult>;
  /**
   * Withdraws the message about a refused action. A save that could not be confirmed, or a failed load,
   * keeps its message until a reload or a later save succeeds, because editing on would risk lost workouts.
   */
  dismissError: () => void;
  startWorkout: (name: string, unit: WeightUnit) => Promise<WorkoutResult>;
  /** Pass the ID the Add exercise form took from `newId`; take a new one after a confirmed add or a reload that shows it. */
  addExercise: (name: string, id?: string) => Promise<AddResult>;
  /** Starts a workout with a whole plan in one save, so a failure never leaves half of it. No set is logged. */
  startPlanned: (plan: RoutineInput) => Promise<WorkoutResult>;
  /** Adds an exercise with its targets, in one save. `replaces` names an exercise without sets whose place it takes. */
  placeExercise: (input: RoutineExerciseInput, replaces?: string) => Promise<WorkoutResult>;
  /** Puts the active exercises in this order. It must name each of them once and keep supersets together. */
  orderExercises: (exerciseIds: readonly string[]) => Promise<WorkoutResult>;
  removeExercise: (id: string) => Promise<WorkoutResult>;
  /** Moves a superset as one unit and steps over a neighbouring superset as one unit. */
  moveExercise: (exerciseId: string, direction: 'up' | 'down') => Promise<WorkoutResult>;
  /** Groups two or more neighbouring, ungrouped active exercises under a fresh superset ID. */
  groupSuperset: (exerciseIds: readonly string[]) => Promise<WorkoutResult>;
  ungroupSuperset: (groupId: string) => Promise<WorkoutResult>;
  /** Bodyweight sets store added load; negative weight is assistance. Switching off is refused while a set is negative. */
  setExerciseBodyweight: (exerciseId: string, on: boolean) => Promise<WorkoutResult>;
  /** A timed exercise logs seconds instead of reps. Refused once a set is logged, because neither converts to the other. */
  setExerciseTimed: (exerciseId: string, on: boolean) => Promise<WorkoutResult>;
  /**
   * `amount` is reps, or seconds when the exercise is timed. rpe is optional; omitted means no rating. Pass the ID the Log set form took from `newId`, and take a new one after
   * each confirmed save and after a reload that shows the set stored: two identical sets in a row are normal, so only
   * a retry under the same ID can be skipped. See `AddResult` for what happens when that ID is already stored.
   */
  addSet: (exerciseId: string, amount: number, weight: number, kind?: SetKind, rpe?: number, id?: string) => Promise<AddResult>;
  /** `amount` as in addSet. Omitted kind or rpe keeps the saved value; rpe null clears the rating. */
  updateSet: (exerciseId: string, setId: string, amount: number, weight: number, kind?: SetKind, rpe?: number | null) => Promise<WorkoutResult>;
  removeSet: (exerciseId: string, setId: string) => Promise<WorkoutResult>;
  finishWorkout: () => Promise<WorkoutResult>;
  /** Remove empty exercises and finish in one save, only for the reviewed workout/revision. */
  finishWorkoutRemovingEmptyExercises: (workoutId: string, expectedRevision: number) => Promise<WorkoutResult>;
  discardWorkout: () => Promise<WorkoutResult>;
  deleteWorkout: (id: string) => Promise<WorkoutResult>;
  /** Sets the note on the active or a finished workout; blank text removes it. */
  /** Pass the revision the editor opened with so a newer note is never overwritten. */
  setWorkoutNote: (workoutId: string, note: string, expectedRevision?: number) => Promise<WorkoutResult>;
  /** Starts a fresh active workout with a finished workout's exercises and targets but no sets. */
  repeatWorkout: (workoutId: string) => Promise<WorkoutResult>;
  correctCompletedWorkout: (id: string, expectedRevision: number, input: CompletedWorkoutCorrection) => Promise<WorkoutResult>;
  /** Pass the ID the new-routine form took from `newId` when it opened; see `AddResult`. Routines may share a name. */
  createRoutine: (input: RoutineInput, id?: string) => Promise<AddResult>;
  duplicateRoutine: (id: string) => Promise<WorkoutResult>;
  updateRoutine: (id: string, expectedRevision: number, input: RoutineInput) => Promise<WorkoutResult>;
  deleteRoutine: (id: string) => Promise<WorkoutResult>;
  startRoutine: (id: string) => Promise<WorkoutResult>;
  createGoal: (input: WorkoutGoalInput) => Promise<WorkoutResult>;
  /** Pass the revision the goal editor opened with so a newer goal is never overwritten. */
  updateGoal: (id: string, expectedRevision: number, input: WorkoutGoalInput) => Promise<WorkoutResult>;
  deleteGoal: (id: string) => Promise<WorkoutResult>;
  /**
   * Blank weight or measurements drop their unit selector; at most 1000 entries. Pass the ID the add form took from
   * `newId` when it opened: after a save that could not be confirmed but did land, saving the same values again then
   * writes nothing. A stored entry is never replaced; changed values are added under a fresh ID (see `AddResult`).
   */
  addBodyEntry: (input: BodyEntryInput, id?: string) => Promise<AddResult>;
  /** Replaces every field but the ID. Pass the revision the editor opened with. */
  updateBodyEntry: (id: string, expectedRevision: number, input: BodyEntryInput) => Promise<WorkoutResult>;
  deleteBodyEntry: (id: string) => Promise<WorkoutResult>;
  /** A fresh record ID, so a form can keep one identity for its new record across retried saves. */
  newId: () => string;
  /** Note for one exact (trimmed) exercise name; blank removes it, same text is a no-op. */
  setExerciseNote: (name: string, note: string, expectedRevision?: number) => Promise<WorkoutResult>;
  /** Replaces the training answers; an empty object removes them. */
  saveTraining: (training: TrainingSetup) => Promise<WorkoutResult>;
  /** Replaces the personal details, which never leave this device; an empty object removes them. */
  savePersonalDetails: (about: PersonalDetails) => Promise<WorkoutResult>;
  /** `source` names where the records came from in a refusal; a chosen backup file by default. */
  restoreBackup: (backup: WorkoutBackup, expectedRevision: number, source?: MergeSource) => Promise<WorkoutResult>;
  /**
   * Brings this library and its cloud copy together. Saves made meanwhile are kept, and a failure leaves this device's
   * records and messages alone. `canApply` says whether the library may change under the open screen right now.
   */
  sync: (cloud: WorkoutCloud, canApply: () => boolean) => Promise<SyncOutcome>;
}
const browserDeps: WorkoutDeps = {
  // getRandomValues also works on the trusted HTTP LAN used for phone testing.
  id: () => Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join(''),
  now: () => Date.now(),
};
function invalid(message: string): never { throw new WorkoutError('validation', message); }
function cleanName(value: string) {
  const name = value.trim();
  if (!name || name.length > 80) invalid('Enter a name with 1 to 80 characters.');
  return name;
}
function noteInput(note: unknown, label: string): string {
  if (typeof note !== 'string') invalid(`Enter the ${label} as text.`);
  return note.replace(/\r\n?/g, '\n').trim();
}
/** Store-side input cleanup; validateWorkoutData then checks the stored entry strictly. */
function preparedBodyEntry(id: string, input: BodyEntryInput): BodyEntry {
  if (!input || typeof input !== 'object') invalid('Enter a date and a body weight or measurement for this entry.');
  const measurements = input.measurements !== undefined && input.measurements !== null && typeof input.measurements === 'object'
    ? Object.fromEntries(Object.entries(input.measurements).filter(([, value]) => value !== undefined)) : input.measurements;
  const hasMeasurements = measurements !== undefined && !(typeof measurements === 'object' && measurements !== null && !Object.keys(measurements).length);
  if (hasMeasurements && typeof measurements === 'object' && measurements !== null) {
    for (const [name, value] of Object.entries(measurements)) {
      if (!(BODY_MEASUREMENT_NAMES as readonly string[]).includes(name)) invalid(`Unknown body measurement "${name.slice(0, 40)}". Use ${BODY_MEASUREMENT_NAMES.join(', ')}.`);
      if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0 || value > 500) invalid('Enter each measurement greater than 0 and at most 500.');
    }
  }
  const note = input.note === undefined ? '' : noteInput(input.note, 'body log note');
  if (note) validateBodyNote(note);
  return { id, date: input.date,
    ...(input.weight !== undefined ? { weight: input.weight, ...(input.unit !== undefined ? { unit: input.unit } : {}) } : {}),
    ...(hasMeasurements ? { measurements: measurements as BodyEntry['measurements'], ...(input.lengthUnit !== undefined ? { lengthUnit: input.lengthUnit } : {}) } : {}),
    ...(note ? { note } : {}) };
}
/** A routine's values without the IDs `preparedRoutine` draws afresh: exercise IDs, and superset IDs by first appearance. */
function routineValues(routine: WorkoutRoutine): string {
  const groups = new Map<string, number>();
  return JSON.stringify({ ...routine, exercises: routine.exercises.map(exercise => {
    const { superset, ...rest } = without(exercise, 'id');
    if (superset !== undefined && !groups.has(superset)) groups.set(superset, groups.size);
    return { ...rest, ...(superset !== undefined ? { superset: groups.get(superset) } : {}) };
  }) });
}
/** An empty record is stored as absent, so "nothing answered" has one form. */
function withDetails<K extends 'training' | 'about'>(data: WorkoutData, key: K, value: NonNullable<WorkoutData[K]>): WorkoutData {
  if (!value || typeof value !== 'object') invalid('These details could not be read. Reopen them and try again.');
  const given = Object.fromEntries(Object.entries(value).filter(([, item]) => item !== undefined));
  if (JSON.stringify(given) === JSON.stringify(data[key] ?? {})) return data;
  return Object.keys(given).length ? { ...data, [key]: given } : without(data, key) as WorkoutData;
}
function active(data: WorkoutData): Workout {
  if (!data.active) invalid('Start a workout first.');
  return data.active;
}
function without<T extends object, K extends keyof T>(value: T, key: K): Omit<T, K> {
  const copy = { ...value }; delete copy[key]; return copy;
}
/** The set's own count under its exercise's field, with the values checked: seconds when timed, reps otherwise. */
function counted(exercise: WorkoutExercise, amount: number, weight: number): { reps: number } | { seconds: number } {
  if (!exercise.timed) { validateSetValues(amount, weight, exercise.bodyweight === true); return { reps: amount }; }
  validateTimedSetValues(amount, weight, exercise.bodyweight === true);
  return { seconds: amount };
}
function setRpe(set: WorkoutSet, rpe: number | null | undefined): WorkoutSet {
  if (rpe === undefined) return set;
  if (rpe === null) return without(set, 'rpe') as WorkoutSet;
  validateRpe(rpe);
  return { ...set, rpe };
}
/** The index range of the superset containing `index`, or just that exercise when it is not grouped. */
function unit(exercises: readonly WorkoutExercise[], index: number): [number, number] {
  const group = exercises[index].superset;
  let start = index, end = index;
  if (group === undefined) return [start, end];
  while (start > 0 && exercises[start - 1].superset === group) start -= 1;
  while (end < exercises.length - 1 && exercises[end + 1].superset === group) end += 1;
  return [start, end];
}
function editExercise(data: WorkoutData, id: string, change: (value: WorkoutExercise) => WorkoutExercise): WorkoutData {
  const draft = active(data);
  if (!draft.exercises.some(e => e.id === id)) invalid('This exercise is no longer in the active workout.');
  return { ...data, active: { ...draft, exercises: draft.exercises.map(e => e.id === id ? change(e) : e) } };
}
export function createWorkoutStore(repository: WorkoutRepository, deps: WorkoutDeps = browserDeps) {
  /** Copies give every superset a fresh ID so later edits never touch the source's group. */
  function freshGroups() {
    const groups = new Map<string, string>();
    return <T extends { readonly superset?: string; readonly bodyweight?: boolean }>(value: T) => {
      const { superset, bodyweight, ...rest } = value;
      if (bodyweight !== undefined && typeof bodyweight !== 'boolean') invalid('Choose whether this exercise is bodyweight.');
      if (superset !== undefined) validateGroupId(superset);
      if (superset !== undefined && !groups.has(superset)) groups.set(superset, deps.id());
      return { ...rest, ...(superset !== undefined ? { superset: groups.get(superset)! } : {}), ...(bodyweight ? { bodyweight: true as const } : {}) };
    };
  }
  function preparedRoutine(id: string, input: RoutineInput): WorkoutRoutine {
    if (!Array.isArray(input.exercises) || !input.exercises.length || input.exercises.length > 100) invalid('Add 1 to 100 named exercises to each routine.');
    const copy = freshGroups();
    return { ...input, id, name: cleanName(input.name),
      exercises: input.exercises.map((e: RoutineExerciseInput) => ({ ...copy(e), id: deps.id(), name: cleanName(e.name) })) };
  }
  function preparedGoal(data: WorkoutData, id: string, createdAt: number, input: WorkoutGoalInput): WorkoutGoal {
    if (!input || typeof input !== 'object') invalid('Enter an exercise, unit, weight and reps for this goal.');
    const name = cleanName(typeof input.name === 'string' ? input.name : '');
    if (input.unit !== 'kg' && input.unit !== 'lb') invalid('Choose kg or lb for this goal.');
    if (input.bodyweight !== undefined && typeof input.bodyweight !== 'boolean') invalid('Choose whether this goal is for a bodyweight exercise.');
    const bodyweight = input.bodyweight === true;
    validateSetValues(input.reps, input.weight, bodyweight);
    if (data.goals?.some(g => g.id !== id && g.name === name && g.unit === input.unit && (g.bodyweight === true) === bodyweight)) {
      invalid(`You already have a goal for "${name}" in ${input.unit}${bodyweight ? ' (bodyweight)' : ''}. Edit that goal instead.`);
    }
    return { id, name, unit: input.unit, ...(bodyweight ? { bodyweight: true as const } : {}), weight: input.weight, reps: input.reps, createdAt };
  }
  function goal(data: WorkoutData, id: string): WorkoutGoal {
    const found = data.goals?.find(g => g.id === id);
    if (!found) invalid('This goal is no longer available. Reopen goals to continue.');
    return found;
  }
  function routine(data: WorkoutData, id: string): WorkoutRoutine {
    const found = data.routines?.find(r => r.id === id);
    if (!found) invalid('This routine is no longer available. Reopen routines to continue.');
    return found;
  }
  function finishedWorkout(data: WorkoutData, draft: Workout): WorkoutData {
    const finishedAt = deps.now();
    if (!draft.exercises.length || draft.exercises.some(e => !e.sets.length)) invalid('Log a set for each exercise, or remove empty exercises before finishing.');
    if (!Number.isSafeInteger(finishedAt) || finishedAt < draft.startedAt) invalid('The device clock is earlier than the workout start. Check the clock and try again.');
    if (data.history.length >= 1000) invalid(WORKOUT_LIMIT_MESSAGE);
    return { ...data, active: null, history: [{ ...draft, finishedAt }, ...data.history] };
  }
  return createStore<WorkoutState>()((set, get, api) => {
    let loading: Promise<WorkoutResult> | null = null;
    const blocked = (message: string): WorkoutResult => ({ ok: false, message });
    async function commit(change: (data: WorkoutData) => WorkoutData,
      save = repository.save): Promise<WorkoutResult> {
      const current = get();
      if (current.busy) return blocked('Wait for the current save or load to finish.');
      if (!current.loaded || current.needsReload) return blocked('Reload saved workouts before editing.');
      set({ busy: true, error: null });
      let writing = false;
      try {
        // A frozen snapshot lets the repository reuse this validation and the unchanged history.
        const draft = change(current.data);
        const next = draft === current.data ? validateWorkoutData(draft) : workoutSnapshot(draft);
        if (next === current.data) { set({ busy: false }); return { ok: true }; }
        writing = true;
        const saved = await save(current.data.revision, next);
        set({ data: saved, busy: false, error: null, needsReload: false });
        return { ok: true };
      } catch (error) {
        const message = error instanceof WorkoutError ? error.message :
          writing ? 'The save could not be confirmed. Reload saved workouts before trying again.' : 'The workout could not be prepared. Try again.';
        set({ busy: false, error: message, needsReload: writing && !(error instanceof WorkoutError && error.kind === 'validation') });
        return blocked(message);
      }
    }
    /**
     * Commits an add under a form's ID (see AddResult). `change` gets `choose`, which records the ID the record is
     * stored under. An ID that is not text is refused before any write.
     */
    async function commitAdd(formId: unknown, what: string,
      change: (data: WorkoutData, choose: (id: string) => string) => WorkoutData): Promise<AddResult> {
      let chosen: string | undefined;
      const result = await commit(data => {
        if (formId !== undefined && typeof formId !== 'string') invalid(`The ${what} ID is invalid. Reopen the form and try again.`);
        return change(data, id => (chosen = id));
      });
      return typeof formId === 'string' && chosen !== undefined ? { ...result, id: chosen } : result;
    }
    function load(): Promise<WorkoutResult> {
      if (loading) return loading;
      if (get().busy) return Promise.resolve(blocked('Wait for the current save to finish.'));
      set({ busy: true, error: null });
      loading = (async (): Promise<WorkoutResult> => {
        try {
          const data = validateWorkoutData(await repository.load());
          set({ data, loaded: true, busy: false, needsReload: false, loadFailed: false, error: null });
          return { ok: true };
        } catch {
          const message = 'Saved workouts could not be opened. Existing data has not been replaced. Try reloading saved workouts.';
          set({ busy: false, needsReload: true, loadFailed: true, error: message });
          return blocked(message);
        }
      })();
      void loading.then(() => { loading = null; });
      return loading;
    }
    return {
      data: emptyWorkoutData(), loaded: false, busy: false, needsReload: false, loadFailed: false, error: null, load,
      dismissError: () => { if (get().error !== null && !get().needsReload) set({ error: null }); },
      readStoredRecord: () => repository.readStored ? repository.readStored()
        : Promise.reject(new WorkoutError('storage', 'Saved data cannot be read directly on this device.')),
      sync: createSyncPass(repository, api),
      restoreBackup: (backup, expectedRevision, source) => commit(data => {
        if (data.revision !== expectedRevision) invalid(stalePreviewMessage(source));
        return mergeWorkoutBackup(data, backup, source).data;
      }),
      startWorkout: (name, unit) => commit(data => {
        if (data.active) invalid('Finish or discard the active workout before starting another.');
        return { ...data, active: { id: deps.id(), name: cleanName(name), unit, startedAt: deps.now(), finishedAt: null, exercises: [] } };
      }),
      addExercise: (name, id) => commitAdd(id, 'exercise', (data, choose) => {
        const draft = active(data);
        const prepared = (exerciseId: string): WorkoutExercise => ({ id: exerciseId, name: cleanName(name), sets: [] });
        const landed = id === undefined ? undefined : draft.exercises.find(e => e.id === id);
        if (landed && JSON.stringify(prepared(landed.id)) === JSON.stringify(landed)) { choose(landed.id); return data; }
        if (draft.exercises.length >= 100) invalid('This workout already has 100 exercises. Remove one before adding another.');
        // Exercise and set IDs share one namespace within a workout.
        const taken = id !== undefined && draft.exercises.some(e => e.id === id || e.sets.some(s => s.id === id));
        const exercise = prepared(choose(id === undefined || taken ? deps.id() : id));
        return { ...data, active: { ...draft, exercises: [...draft.exercises, exercise] } };
      }),
      startPlanned: plan => commit(data => {
        if (data.active) invalid('Finish or discard the active workout before starting another.');
        const { id, name, unit, exercises } = preparedRoutine(deps.id(), plan);
        return { ...data, active: { id, name, unit, startedAt: deps.now(), finishedAt: null, exercises: exercises.map(e => ({ ...e, sets: [] })) } };
      }),
      placeExercise: (input, replaces) => commit(data => {
        const draft = active(data), old = replaces === undefined ? undefined : draft.exercises.find(e => e.id === replaces);
        if (replaces !== undefined && !old) invalid('This exercise is no longer in the active workout.');
        if (old?.sets.length) invalid('This exercise already has logged sets. Add the other one as a new exercise.');
        if (!old && draft.exercises.length >= 100) invalid('This workout already has 100 exercises. Remove one before adding another.');
        const exercise: WorkoutExercise = { ...freshGroups()(without(input, 'superset') as RoutineExerciseInput), id: deps.id(), name: cleanName(input.name),
          ...(old?.superset !== undefined ? { superset: old.superset } : {}), sets: [] };
        return { ...data, active: { ...draft, exercises: old ? draft.exercises.map(e => e === old ? exercise : e) : [...draft.exercises, exercise] } };
      }),
      orderExercises: exerciseIds => commit(data => {
        const draft = active(data), ordered = exerciseIds.map(id => draft.exercises.find(e => e.id === id));
        if (ordered.length !== draft.exercises.length || new Set(ordered).size !== ordered.length || ordered.includes(undefined)) {
          invalid('The exercises changed while you were moving them. Try again.');
        }
        const exercises = ordered as WorkoutExercise[];
        if (exercises.every((e, i) => e === draft.exercises[i])) return data;
        if (exercises.some((e, i) => e.superset !== undefined && exercises[i - 1]?.superset !== e.superset && exercises.slice(0, i).some(o => o.superset === e.superset))) {
          invalid('Keep the exercises of a superset next to each other.');
        }
        return { ...data, active: { ...draft, exercises } };
      }),
      removeExercise: id => commit(data => {
        const draft = active(data), removed = draft.exercises.find(e => e.id === id);
        if (!removed) invalid('This exercise is no longer in the active workout.');
        let exercises = draft.exercises.filter(e => e.id !== id);
        // A superset needs two members, so the last remaining member returns to a plain exercise.
        if (removed.superset !== undefined && exercises.filter(e => e.superset === removed.superset).length === 1) {
          exercises = exercises.map(e => e.superset === removed.superset ? without(e, 'superset') : e);
        }
        return { ...data, active: { ...draft, exercises } };
      }),
      addSet: (exerciseId, amount, weight, kind = 'regular', rpe, id) => commitAdd(id, 'set', (data, choose) => {
        const exercises = active(data).exercises, exercise = exercises.find(e => e.id === exerciseId);
        if (!exercise) invalid('This exercise is no longer in the active workout.');
        const count = counted(exercise, amount, weight); validateSetKind(kind);
        const prepared = (setId: string) => setRpe({ id: setId, ...count, weight, ...(kind === 'warmup' ? { kind } : {}) }, rpe);
        const landed = id === undefined ? undefined : exercise.sets.find(s => s.id === id);
        if (landed && JSON.stringify(prepared(landed.id)) === JSON.stringify(landed)) { choose(landed.id); return data; }
        if (exercise.sets.length >= 100) invalid('This exercise already has 100 sets. Remove one before adding another.');
        // Exercise and set IDs share one namespace within a workout.
        const taken = id !== undefined && exercises.some(e => e.id === id || e.sets.some(s => s.id === id));
        const set = prepared(choose(id === undefined || taken ? deps.id() : id));
        return editExercise(data, exerciseId, e => ({ ...e, sets: [...e.sets, set] }));
      }),
      updateSet: (exerciseId, setId, amount, weight, kind, rpe) => commit(data => editExercise(data, exerciseId, exercise => {
        const count = counted(exercise, amount, weight);
        if (kind !== undefined) validateSetKind(kind);
        if (!exercise.sets.some(s => s.id === setId)) invalid('This set is no longer in the workout.');
        return { ...exercise, sets: exercise.sets.map(s => s.id === setId ? setRpe({ id: s.id, ...count, weight,
          ...((kind ?? s.kind) === 'warmup' ? { kind: 'warmup' as const } : {}), ...(s.rpe !== undefined ? { rpe: s.rpe } : {}) }, rpe) : s) };
      })),
      moveExercise: (exerciseId, direction) => commit(data => {
        const draft = active(data), index = draft.exercises.findIndex(e => e.id === exerciseId);
        if (index < 0) invalid('This exercise is no longer in the active workout.');
        if (direction !== 'up' && direction !== 'down') invalid('Choose up or down to move this exercise.');
        const exercises = draft.exercises, [start, end] = unit(exercises, index);
        if (direction === 'up' && start === 0) invalid('This exercise is already first.');
        if (direction === 'down' && end === exercises.length - 1) invalid('This exercise is already last.');
        const [before, after] = direction === 'up' ? [unit(exercises, start - 1), [start, end]] : [[start, end], unit(exercises, end + 1)];
        return { ...data, active: { ...draft, exercises: [...exercises.slice(0, before[0]), ...exercises.slice(after[0], after[1] + 1),
          ...exercises.slice(before[0], before[1] + 1), ...exercises.slice(after[1] + 1)] } };
      }),
      groupSuperset: exerciseIds => commit(data => {
        const draft = active(data);
        if (!Array.isArray(exerciseIds) || new Set(exerciseIds).size < 2 || new Set(exerciseIds).size !== exerciseIds.length) {
          invalid('Choose at least two exercises to group as a superset.');
        }
        const indexes = exerciseIds.map(id => draft.exercises.findIndex(e => e.id === id)).sort((a, b) => a - b);
        if (indexes.some(index => index < 0)) invalid('This exercise is no longer in the active workout.');
        if (indexes.some(index => draft.exercises[index].superset !== undefined)) invalid('One of these exercises is already in a superset. Ungroup it first.');
        if (indexes.some((index, position) => index !== indexes[0] + position)) {
          invalid('Choose exercises that are next to each other. Move them together first, then group them.');
        }
        const group = deps.id(), members = new Set(exerciseIds);
        return { ...data, active: { ...draft, exercises: draft.exercises.map(e => members.has(e.id) ? { ...e, superset: group } : e) } };
      }),
      ungroupSuperset: groupId => commit(data => {
        const draft = active(data);
        if (!draft.exercises.some(e => e.superset === groupId)) invalid('This superset is no longer in the active workout.');
        return { ...data, active: { ...draft, exercises: draft.exercises.map(e => e.superset === groupId ? without(e, 'superset') : e) } };
      }),
      setExerciseBodyweight: (exerciseId, on) => commit(data => {
        if (typeof on !== 'boolean') invalid('Choose whether this exercise is bodyweight.');
        const found = active(data).exercises.find(e => e.id === exerciseId);
        if (found && (found.bodyweight === true) === on) return data;
        return editExercise(data, exerciseId, exercise => {
          if (on) return { ...exercise, bodyweight: true };
          if (exercise.sets.some(s => s.weight < 0)) {
            invalid('Change assisted (negative weight) sets to 0 or more before turning off bodyweight for this exercise.');
          }
          return without(exercise, 'bodyweight');
        });
      }),
      setExerciseTimed: (exerciseId, on) => commit(data => {
        if (typeof on !== 'boolean') invalid('Choose whether this exercise is timed.');
        const found = active(data).exercises.find(e => e.id === exerciseId);
        if (found && (found.timed === true) === on) return data;
        return editExercise(data, exerciseId, exercise => {
          if (exercise.sets.length) invalid('Remove the logged sets before switching this exercise between reps and time.');
          // A target in the other measure means nothing after the switch.
          return on ? { ...without(exercise, 'targetReps'), timed: true } : without(without(exercise, 'timed'), 'targetSeconds');
        });
      }),
      removeSet: (exerciseId, setId) => commit(data => editExercise(data, exerciseId, exercise => {
        if (!exercise.sets.some(s => s.id === setId)) invalid('This set is no longer in the workout.');
        return { ...exercise, sets: exercise.sets.filter(s => s.id !== setId) };
      })),
      finishWorkout: () => commit(data => finishedWorkout(data, active(data))),
      finishWorkoutRemovingEmptyExercises: (workoutId, expectedRevision) => commit(data => {
        const draft = active(data);
        if (draft.id !== workoutId || data.revision !== expectedRevision) {
          invalid('Workouts changed after the finish warning. Tap Finish workout again to review the current exercises.');
        }
        const kept = draft.exercises.filter(exercise => exercise.sets.length > 0);
        const groupSizes = new Map<string, number>();
        for (const exercise of kept) if (exercise.superset !== undefined) {
          groupSizes.set(exercise.superset, (groupSizes.get(exercise.superset) ?? 0) + 1);
        }
        const exercises = kept.map(exercise => exercise.superset !== undefined && groupSizes.get(exercise.superset) === 1
          ? without(exercise, 'superset') : exercise);
        // Preparation and validation precede the one repository transaction: failures remove nothing.
        return finishedWorkout(data, { ...draft, exercises });
      }),
      discardWorkout: () => commit(data => { active(data); return { ...data, active: null }; }),
      deleteWorkout: id => commit(data => {
        if (!data.history.some(w => w.id === id)) invalid('This saved workout is no longer available.');
        return { ...data, history: data.history.filter(w => w.id !== id) };
      }),
      setWorkoutNote: (workoutId, note, expectedRevision) => commit(data => {
        if (expectedRevision !== undefined && data.revision !== expectedRevision) invalid('Saved workouts changed. Reopen the note before saving.');
        const source = data.active?.id === workoutId ? data.active : data.history.find(w => w.id === workoutId);
        if (!source) invalid('This workout is no longer available.');
        const text = typeof note === 'string' ? note.replace(/\r\n?/g, '\n').trim() : invalid('Enter the workout note as text.');
        if (text) validateWorkoutNote(text);
        if ((source.note ?? '') === text) return data;
        const updated: { -readonly [K in keyof Workout]: Workout[K] } = { ...source, note: text };
        // Blank removes the field so stored records never carry an empty note.
        if (!text) delete updated.note;
        return data.active === source ? { ...data, active: updated } : { ...data, history: data.history.map(w => w === source ? updated : w) };
      }),
      repeatWorkout: workoutId => commit(data => {
        if (data.active) invalid('Finish or discard the active workout before repeating another.');
        const source = data.history.find(w => w.id === workoutId);
        if (!source) invalid('This saved workout is no longer available.');
        const id = deps.id(), copy = freshGroups();
        // Copy only the plan: names, order, targets, supersets and bodyweight. Notes and actual sets stay with the source record.
        const exercises = source.exercises.map(({ name, targetSets, targetReps, targetWeight, targetSeconds, timed, superset, bodyweight }) => ({ id: deps.id(), name,
          ...(targetSets !== undefined ? { targetSets } : {}), ...(targetReps !== undefined ? { targetReps } : {}),
          ...(targetWeight !== undefined ? { targetWeight } : {}), ...(timed ? { timed } : {}),
          ...(targetSeconds !== undefined ? { targetSeconds } : {}), sets: [], ...copy({ superset, bodyweight }) }));
        return { ...data, active: { id, name: source.name, unit: source.unit, startedAt: deps.now(), finishedAt: null, exercises } };
      }),
      correctCompletedWorkout: (id, expectedRevision, input) => commit(data => {
        if (data.revision !== expectedRevision) invalid('Saved workouts changed. Cancel and reopen this workout before saving your edits.');
        const source = data.history.find(w => w.id === id);
        if (!source) invalid('This completed workout is no longer available.');
        const note = input.note === undefined ? undefined : noteInput(input.note, 'workout note');
        if (note) validateWorkoutNote(note);
        if (!Array.isArray(input.exercises) || input.exercises.length !== source.exercises.length) invalid('Keep the existing exercises when correcting a workout.');
        const updated = { ...source, name: cleanName(input.name), exercises: source.exercises.map((exercise, index) => {
          const row = input.exercises[index];
          if (row.id !== exercise.id || !Array.isArray(row.sets) || row.sets.length !== exercise.sets.length) invalid('Keep the existing exercises and sets when correcting a workout.');
          return { ...exercise, sets: exercise.sets.map((saved, setIndex) => {
            const set = row.sets[setIndex];
            if (set.id !== saved.id) invalid('Keep the existing set order when correcting a workout.');
            const count = counted(exercise, (exercise.timed ? set.seconds : set.reps) ?? NaN, set.weight);
            const kind = set.kind === undefined ? 'regular' : set.kind; validateSetKind(kind);
            return setRpe({ id: saved.id, ...count, weight: set.weight, ...(kind === 'warmup' ? { kind } : {}),
              ...(saved.rpe !== undefined ? { rpe: saved.rpe } : {}) }, set.rpe);
          }) };
        }) };
        const corrected = note === undefined ? updated : note ? { ...updated, note } : without(updated, 'note');
        return { ...data, history: data.history.map(w => w.id === id ? corrected : w) };
      }),
      createRoutine: (input, id) => commitAdd(id, 'routine', (data, choose) => {
        const landed = id === undefined ? undefined : data.routines?.find(r => r.id === id);
        if (landed && routineValues(preparedRoutine(landed.id, input)) === routineValues(landed)) { choose(landed.id); return data; }
        if ((data.routines?.length ?? 0) >= 100) invalid('You already have 100 routines. Delete one before adding another.');
        return { ...data, routines: [...(data.routines ?? []), preparedRoutine(choose(id === undefined || landed ? deps.id() : id), input)] };
      }),
      duplicateRoutine: id => commit(data => {
        const source = routine(data, id);
        if (data.routines!.length >= 100) invalid('You already have 100 routines. Delete one before adding another.');
        // Reserve seven characters for the suffix without splitting a UTF-16 pair.
        const name = source.name.slice(0, 73).replace(/[\uD800-\uDBFF]$/u, '') + ' (copy)';
        const copy = preparedRoutine(deps.id(), { ...source, name });
        return { ...data, routines: [...data.routines!, copy] };
      }),
      updateRoutine: (id, expectedRevision, input) => commit(data => {
        if (data.revision !== expectedRevision) invalid('Saved workouts or routines changed. Reopen this routine before saving your edits.');
        routine(data, id);
        const updated = preparedRoutine(id, input);
        return { ...data, routines: data.routines!.map(r => r.id === id ? updated : r) };
      }),
      deleteRoutine: id => commit(data => {
        routine(data, id);
        return { ...data, routines: data.routines!.filter(r => r.id !== id) };
      }),
      startRoutine: id => commit(data => {
        if (data.active) invalid('Finish or discard the active workout before starting another routine.');
        const source = routine(data, id), copy = freshGroups();
        return { ...data, active: { id: deps.id(), name: source.name, unit: source.unit, startedAt: deps.now(), finishedAt: null,
          exercises: source.exercises.map(e => ({ ...copy(e), id: deps.id(), sets: [] })) } };
      }),
      createGoal: input => commit(data => {
        if ((data.goals?.length ?? 0) >= 100) invalid('You already have 100 goals. Delete one before adding another.');
        return { ...data, goals: [...(data.goals ?? []), preparedGoal(data, deps.id(), deps.now(), input)] };
      }),
      updateGoal: (id, expectedRevision, input) => commit(data => {
        if (data.revision !== expectedRevision) invalid('Saved goals changed. Reopen this goal before saving your edits.');
        const source = goal(data, id), updated = preparedGoal(data, id, source.createdAt, input);
        if (JSON.stringify(updated) === JSON.stringify(source)) return data;
        return { ...data, goals: data.goals!.map(g => g.id === id ? updated : g) };
      }),
      addBodyEntry: (input, id) => commitAdd(id, 'body log entry', (data, choose) => {
        // An entry with this ID is this form's earlier save, stored although the app was told it failed. Identical
        // values are that entry already. Changed values are added as a new entry rather than replacing it, because the
        // person may have reused the open form for another day: a visible duplicate can be deleted, a lost entry cannot.
        const landed = id === undefined ? undefined : data.bodyLog?.find(e => e.id === id);
        if (landed && JSON.stringify(preparedBodyEntry(landed.id, input)) === JSON.stringify(landed)) { choose(landed.id); return data; }
        if ((data.bodyLog?.length ?? 0) >= MAX_BODY_ENTRIES) {
          invalid(`Your body log already has ${MAX_BODY_ENTRIES} entries. Delete an old entry before adding another.`);
        }
        return { ...data, bodyLog: [...(data.bodyLog ?? []), preparedBodyEntry(choose(id === undefined || landed ? deps.id() : id), input)] };
      }),
      updateBodyEntry: (id, expectedRevision, input) => commit(data => {
        if (data.revision !== expectedRevision) invalid('Body log changed. Reopen this entry before saving your edits.');
        const source = data.bodyLog?.find(e => e.id === id);
        if (!source) invalid('This body log entry is no longer available.');
        const updated = preparedBodyEntry(id, input);
        if (JSON.stringify(updated) === JSON.stringify(source)) return data;
        return { ...data, bodyLog: data.bodyLog!.map(e => e.id === id ? updated : e) };
      }),
      deleteBodyEntry: id => commit(data => {
        if (!data.bodyLog?.some(e => e.id === id)) invalid('This body log entry is no longer available.');
        return { ...data, bodyLog: data.bodyLog.filter(e => e.id !== id) };
      }),
      newId: () => deps.id(),
      setExerciseNote: (name, note, expectedRevision) => commit(data => {
        if (expectedRevision !== undefined && data.revision !== expectedRevision) invalid('Exercise notes changed. Reopen the note before saving.');
        const exercise = cleanName(typeof name === 'string' ? name : '');
        const text = noteInput(note, 'exercise note');
        if (text) validateExerciseNote(text);
        const notes = data.exerciseNotes ?? {}, saved = Object.prototype.hasOwnProperty.call(notes, exercise) ? notes[exercise] : '';
        if (saved === text) return data;
        if (!saved && Object.keys(notes).length >= MAX_EXERCISE_NOTES) {
          invalid(`You already have notes for ${MAX_EXERCISE_NOTES} exercises. Remove one before adding another.`);
        }
        // fromEntries keeps every name, including "__proto__", as an ordinary own key.
        const rest = Object.entries(notes).filter(([key]) => key !== exercise);
        return { ...data, exerciseNotes: Object.fromEntries(text ? (saved ? Object.entries(notes).map(([key, value]) => [key, key === exercise ? text : value])
          : [...rest, [exercise, text]]) : rest) };
      }),
      saveTraining: training => commit(data => withDetails(data, 'training', training)),
      savePersonalDetails: about => commit(data => withDetails(data, 'about', about)),
      deleteGoal: id => commit(data => {
        goal(data, id);
        return { ...data, goals: data.goals!.filter(g => g.id !== id) };
      }),
    };
  });
}
export const workoutStore = createWorkoutStore(createWorkoutRepository(globalThis.indexedDB));
export type WorkoutStore = ReturnType<typeof createWorkoutStore>;
