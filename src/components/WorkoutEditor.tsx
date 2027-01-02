import { useCallback, useId, useLayoutEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { useStore } from 'zustand';
import type { SetKind, WeightUnit, Workout, WorkoutExercise, WorkoutSet } from '@/types/workout';
import type { AddResult, WorkoutStore } from '@/store/useWorkoutStore';
import { findPreviousExercise } from '@/core/previousWorkout';
import { heaviestWeight } from '@/core/warmupRamp';
import { MAX_SET_SECONDS } from '@/core/workouts';
import { formatWeight, plainNumber } from '@/core/weightDisplay';
import { SetAnalysisButton, type SetAnalysisActions } from './SetAnalysisButton';
import { ExerciseNoteField } from './ExerciseNoteField';
import { ExercisePicker } from './ExercisePicker';
import { LiveStatus } from './LiveStatus';
import { ExerciseHistory } from './ExerciseHistory';
import { PlateCalculator } from './PlateCalculator';
import { WarmupSuggestion } from './WarmupSuggestion';
import { WorkoutElapsed } from './WorkoutElapsed';
import { REST_DURATIONS, type ExerciseRestSettings } from '@/store/useExerciseRest';
import { confirmDiscard, useConfirmLeave, useUnsavedChanges } from './unsavedChanges';
import { plannedTargetParts } from './plannedTarget';
import { AlternateWeightHint, RpeText, WeightText } from './trainingDetail';
import { BODYWEIGHT_HELP, countOf, durationText, setAmount, exerciseBlocks, RPE_HELP, supersetNames, unbroken } from './trainingDetailText';
import { DROPPED_TEXT, useDroppedInput } from './useDroppedInput';
import { REPS_DROPPED_TEXT } from './repsDroppedText';
import { useAfterReload, useClearRefusalOnReload } from './useClearRefusalOnReload';
import { fullDayText } from '@/core/dateText';

const inputClass = 'mt-1 w-full rounded-lg border border-white/15 bg-ink-900 px-3 py-2 text-base text-white';
function numeric(value: string) { return value.trim() ? Number(value) : NaN; }
const NOTE_LIMIT = 1000;

/** Distinct finished-workout names, most recently finished first. */
function previousNames(history: readonly Workout[]) {
  return [...new Set([...history].sort((a, b) => b.finishedAt! - a.finishedAt!).map(w => w.name))].slice(0, 20);
}

/** Shared labelled note input with a visible character count. */
export function WorkoutNoteField({ id, value, onChange, dirty }: { id: string; value: string; onChange: (value: string) => void; dirty?: boolean }) {
  return <div>
    <label htmlFor={id} className="text-sm text-slate-300">Workout note</label>
    <textarea id={id} rows={3} maxLength={NOTE_LIMIT} aria-describedby={`${id}-count`} className={inputClass} value={value}
      onChange={event => onChange(event.target.value)} />
    <p id={`${id}-count`} className="mt-1 text-xs text-slate-500">{value.length} / {NOTE_LIMIT} characters{dirty ? ' · Not saved yet' : ''}</p>
  </div>;
}

export function WorkoutEditor({ store, onFinished, onSetLogged, analysis, restSettings, onRest }: {
  store: WorkoutStore; onFinished: (workoutId: string) => void;
  onSetLogged?: (workoutId: string, name: string, seconds: number) => void; analysis?: SetAnalysisActions;
  restSettings?: ExerciseRestSettings; onRest?: (name: string, seconds: number) => void;
}) {
  const state = useStore(store);
  const [name, setName] = useState('Workout');
  const [unit, setUnit] = useState<WeightUnit>('lb');
  const [exerciseName, setExerciseName] = useState('');
  // One ID per new exercise. A confirmed add, or a reload that finds a landed one, takes a new ID: the same name twice
  // in one workout is allowed.
  const [newExerciseId, setNewExerciseId] = useState(() => store.getState().newId());
  const [exerciseNotice, setExerciseNotice] = useState({ text: '' });
  // An add whose save failed may have landed. When a reload succeeds and shows it, the add is done: clear the field,
  // say so and take a new ID. If it is not there, the write never landed and the retry adds under the same ID.
  const pendingExercise = useRef<string | null>(null);
  useAfterReload(store, next => {
    const pending = pendingExercise.current;
    pendingExercise.current = null;
    const added = pending === null ? undefined : next.data.active?.exercises.find(e => e.id === pending);
    if (!added) return;
    setExerciseName(''); setNewExerciseId(store.getState().newId()); setExerciseNotice({ text: `${added.name} was added.` });
  });
  const [selected, setSelected] = useState<readonly string[]>([]);
  const disabled = state.busy || state.needsReload || !state.loaded;
  const workout = state.data.active;
  const names = useMemo(() => previousNames(state.data.history), [state.data.history]);
  const nameListId = useId();
  const confirmLeave = useConfirmLeave();
  useUnsavedChanges(state.loaded && !workout && (name !== 'Workout' || unit !== 'lb'));
  useUnsavedChanges(state.loaded && !!workout && exerciseName.trim() !== '');
  // Discard and Start workout swap the session and the start form inside this screen, which unmounts the pressed button
  // and drops focus to the page; App only moves focus when the screen changes, as to the summary's heading after Finish.
  // Focus the heading that replaces it the same way. Only those taps ask, so opening this screen leaves App's focus alone.
  const view = useRef<HTMLDivElement>(null);
  const focusHeading = useRef<'start' | 'session' | null>(null);
  // Removing, grouping or ungrouping exercises unmounts or re-nests the pressed button's section. Focus the exercise
  // that takes its place (by ID), or the session heading when none is left.
  const focusExercise = useRef<{ id?: string } | null>(null);
  // Both are asked for before the save, because the new screen can render before its await resumes; a failed save
  // withdraws the request. The saving render leaves `workout` unchanged, so only the saved one runs this effect.
  useLayoutEffect(() => {
    const exercise = workout ? focusExercise.current : null;
    if (!exercise && focusHeading.current !== (workout ? 'session' : 'start')) return;
    focusHeading.current = null; focusExercise.current = null;
    (exercise?.id ? document.getElementById(`exercise-heading-${exercise.id}`) : view.current?.querySelector<HTMLElement>('h1'))?.focus();
  }, [workout]);
  async function saveThenFocus(exerciseId: string | undefined, save: () => Promise<{ ok: boolean }>) {
    focusExercise.current = { id: exerciseId };
    const ok = (await save()).ok;
    if (!ok) focusExercise.current = null;
    return ok;
  }
  if (!state.loaded) return <div><h1 className="text-3xl font-bold text-white">Workout</h1><p className="mt-3 text-slate-400">Open saved workouts to begin.</p></div>;
  if (!workout) return <div ref={view} className="max-w-lg space-y-5">
    <div><h1 tabIndex={-1} className="text-3xl font-bold text-white outline-none">Start a workout</h1><p className="mt-2 text-sm text-slate-400">Choose your weight unit before logging. Each workout keeps its original unit.</p></div>
    <form aria-label="Start a workout" onSubmit={async (event: FormEvent) => {
      event.preventDefault(); focusHeading.current = 'session';
      if (!(await state.startWorkout(name, unit)).ok) focusHeading.current = null;
    }}>
      <fieldset disabled={disabled} className="min-w-0 space-y-4">
        <div><label htmlFor="workout-name" className="text-sm text-slate-300">Workout name</label>
          <input id="workout-name" required maxLength={80} className={inputClass} value={name} onChange={e => setName(e.target.value)}
            list={names.length ? nameListId : undefined} autoComplete="off" />
          {names.length > 0 && <><datalist id={nameListId}>{names.map(value => <option key={value} value={value} />)}</datalist>
            <p className="mt-1 text-xs text-slate-500">Choose a previous name or type a new one.</p></>}</div>
        <div><label htmlFor="workout-unit" className="text-sm text-slate-300">Weight unit</label>
          <select id="workout-unit" className={inputClass} value={unit} onChange={e => setUnit(e.target.value as WeightUnit)}><option value="lb">Pounds (lb)</option><option value="kg">Kilograms (kg)</option></select></div>
        <button className="btn-primary" type="submit">Start workout</button>
      </fieldset>
    </form>
    <p className="text-xs text-slate-500">Saved on this device as you log. Deleting the app or its data removes your workouts from this device.</p>
  </div>;
  // Only still-present, ungrouped exercises count; a stale selection never reaches the store.
  const choosable = selected.filter(id => workout.exercises.some(e => e.id === id && e.superset === undefined));
  const groups = supersetNames(workout.exercises);
  return <div ref={view} className="workout-session space-y-6">
    <header className="session-header">
      <div className="min-w-0 flex-1"><h1 tabIndex={-1} className="session-title break-words text-white outline-none">{workout.name}</h1><p className="mt-1 text-xs text-slate-400">Weights in {workout.unit}</p>
        <WorkoutElapsed startedAt={workout.startedAt} /></div>
      <FinishWorkout store={store} workout={workout} disabled={disabled} confirmLeave={confirmLeave} onFinished={onFinished} />
    </header>
    <fieldset disabled={disabled} className="min-w-0 space-y-6">
      {exerciseBlocks(workout.exercises).map(block => {
        const label = block.group === undefined ? undefined : groups.get(block.group);
        const editors = block.items.map((exercise, offset) => <ExerciseEditor key={exercise.id} workoutId={workout.id} exercise={exercise}
          unit={workout.unit} index={block.start + offset} count={workout.exercises.length}
          first={block.start === 0} last={block.start + block.items.length === workout.exercises.length} groupName={label}
          groupSize={block.group === undefined ? undefined : block.items.length}
          selected={label === undefined ? choosable.includes(exercise.id) : undefined}
          onSelect={label === undefined ? checked => setSelected(current => checked ? [...current, exercise.id] : current.filter(id => id !== exercise.id)) : undefined}
          store={store} analysis={analysis} onSetLogged={onSetLogged} restSettings={restSettings} onRest={onRest}
          onRemove={() => {
            const at = workout.exercises.findIndex(e => e.id === exercise.id);
            const neighbour = workout.exercises[at + 1] ?? workout.exercises[at - 1];
            return saveThenFocus(neighbour?.id, () => state.removeExercise(exercise.id));
          }} />);
        // A lone exercise is returned bare, not in an array, so React keeps its exercise-ID key across moves.
        if (label === undefined) return editors[0];
        return <div key={block.group} role="group" aria-label={label} className="space-y-4 border-l-4 border-accent/60 pl-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-semibold text-accent">{label} · {block.items.length} exercises. Alternate sets between them.</p>
            <button type="button" className="btn-ghost" aria-label={`Ungroup ${label}`} onClick={async () => {
              if (confirmLeave()) await saveThenFocus(block.items[0].id, () => state.ungroupSuperset(block.group!));
            }}>Ungroup superset</button>
          </div>
          {editors}
        </div>;
      })}
      {workout.exercises.length > 1 && <div className="flex flex-wrap items-center gap-3 rounded-lg bg-white/5 p-3">
        <button type="button" className="btn-ghost" disabled={choosable.length < 2} onClick={async () => {
          // Grouping re-nests the exercise sections, which resets their typed set entries.
          if (!confirmLeave()) return;
          const first = workout.exercises.find(e => choosable.includes(e.id));
          if (await saveThenFocus(first?.id, () => state.groupSuperset(choosable))) setSelected([]);
        }}>Group as superset</button>
        <p className="min-w-0 flex-[1_1_12rem] text-xs text-slate-400">Select two or more neighbouring exercises to group them. A superset moves as one block.</p>
      </div>}
      <form aria-label="Add an exercise" className="border-t border-white/10 pt-5" onSubmit={async event => {
        event.preventDefault(); setExerciseNotice({ text: '' });
        // A failed add follows the ID it was written under, which may have landed (see AddResult).
        const result = await state.addExercise(exerciseName, newExerciseId);
        pendingExercise.current = result.ok ? null : result.id ?? newExerciseId;
        if (result.ok) { setExerciseName(''); setNewExerciseId(store.getState().newId()); } else if (result.id) setNewExerciseId(result.id);
      }}>
        <ExercisePicker id="exercise-name" label="Exercise name" value={exerciseName} data={state.data}
          onChange={value => { setExerciseName(value); setExerciseNotice({ text: '' }); }}>
          <button type="submit" className="btn-ghost">Add exercise</button>
        </ExercisePicker>
        <LiveStatus message={exerciseNotice.text} repeat={exerciseNotice} className="mt-2 text-sm text-accent" />
      </form>
      <ActiveWorkoutNote key={`note:${workout.id}`} store={store} workoutId={workout.id} note={workout.note} />
      <PlateCalculator key={`calculator:${workout.id}`} unit={workout.unit} />
      <button type="button" className="btn-ghost text-danger" onClick={async () => {
        if (!window.confirm('Discard this workout and its logged sets?')) return;
        // Ask before the save: the start form can render before this await resumes. A failed discard withdraws the request.
        focusHeading.current = 'start';
        if (!(await state.discardWorkout()).ok) focusHeading.current = null;
      }}>Discard workout</button>
    </fieldset>
  </div>;
}

/**
 * The store refuses to finish with an empty exercise, and its error banner sits at the top of a
 * long page. Name the empty exercises beside the button and offer to remove them, so the tap
 * never appears to do nothing. A warning describes the library revision it was raised at; any
 * later save (such as a set logged for a named exercise) withdraws it rather than leaving a
 * claim and a cleanup offer that no longer match the workout.
 */
function FinishWorkout({ store, workout, disabled, confirmLeave, onFinished }: {
  store: WorkoutStore; workout: Workout; disabled: boolean; confirmLeave: () => boolean; onFinished: (workoutId: string) => void;
}) {
  const revision = useStore(store, s => s.data.revision);
  const storeError = useStore(store, s => s.error);
  const [raised, setRaised] = useState<{ text: string; revision: number } | null>(null);
  const [cleanup, setCleanup] = useState<{ workoutId: string; revision: number; empty: readonly WorkoutExercise[] } | null>(null);
  const empty = cleanup?.revision === revision ? cleanup.empty : [];
  // A failed save already shows in the page alert above; repeat it here only with a cleanup offer.
  const current = raised?.revision === revision ? raised.text : '';
  const problem = current && (current !== storeError || empty.length > 0) ? current : '';
  const setProblem = (text: string) => setRaised(text ? { text, revision: store.getState().data.revision } : null);
  // A reload that leaves the revision unchanged (a write that never landed) would otherwise show the refusal again.
  const refused = useClearRefusalOnReload(store, message => setRaised(current => current?.text === message ? null : current));
  const finish = async () => {
    const result = await store.getState().finishWorkout();
    if (result.ok) onFinished(workout.id); else setProblem(refused(result.message));
  };
  const removeEmptyAndFinish = async () => {
    if (!cleanup || !confirmLeave()) return;
    const result = await store.getState().finishWorkoutRemovingEmptyExercises(cleanup.workoutId, cleanup.revision);
    setCleanup(null);
    if (result.ok) { setProblem(''); onFinished(cleanup.workoutId); }
    else setProblem(refused(result.message));
  };
  return <fieldset disabled={disabled} className="finish-panel space-y-3">
    {/* Only the problem is the alert, so the button that fixes it is not read out as part of the message. */}
    {problem && <div className="rounded-xl border border-warn/30 bg-warn/10 p-4 text-sm text-warn">
      <p role="alert">{problem}</p>
      {empty.length > 0 && <button type="button" className="btn-ghost mt-3" onClick={() => { void removeEmptyAndFinish(); }}>
        {empty.length === 1 ? 'Remove empty exercise and finish' : `Remove ${empty.length} empty exercises and finish`}
      </button>}
    </div>}
    <button type="button" className="btn-ghost finish-workout-button" onClick={async () => {
      if (!confirmLeave()) return;
      const current = store.getState().data;
      if (current.active?.id !== workout.id) { setProblem('This workout changed. Reopen the active workout before finishing.'); setCleanup(null); return; }
      const missing = current.active.exercises.filter(exercise => !exercise.sets.length);
      setCleanup(missing.length ? { workoutId: workout.id, revision: current.revision, empty: missing } : null);
      if (!workout.exercises.length) { setProblem('Add an exercise and log a set before finishing.'); return; }
      if (missing.length) {
        const names = missing.map(exercise => exercise.name).join(', ');
        setProblem(`${names} ${missing.length === 1 ? 'has' : 'have'} no logged sets. Log a set or remove ${missing.length === 1 ? 'it' : 'them'} to finish.`);
        return;
      }
      setProblem('');
      await finish();
    }}>Finish workout</button>
  </fieldset>;
}

/**
 * Explicit Save keeps a failed note in the field. The save carries the revision at which this editor last saw the
 * stored note: unrelated active-workout saves (logged sets) advance it, but a note changed underneath a dirty draft
 * (sync, restore, reload) does not, so the store refuses to overwrite it.
 */
function ActiveWorkoutNote({ store, workoutId, note }: { store: WorkoutStore; workoutId: string; note?: string }) {
  const id = useId();
  const storeError = useStore(store, s => s.error);
  const revision = useStore(store, s => s.data.revision);
  const saved = note ?? '';
  const [draft, setDraft] = useState(saved);
  const [base, setBase] = useState(saved);
  const [opened, setOpened] = useState(revision);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [conflict, setConflict] = useState(false);
  // Hidden beside the page's own copy of a store message, which a reload removes; this copy must go with it.
  const refused = useClearRefusalOnReload(store, message => setError(current => current === message ? '' : current));
  if (saved !== base && draft.trim() === base) { setBase(saved); setDraft(saved); setOpened(revision); }
  else if (saved === base && opened !== revision) setOpened(revision);
  const dirty = draft.trim() !== saved;
  useUnsavedChanges(dirty);
  function reopen() { setDraft(saved); setBase(saved); setOpened(revision); setConflict(false); setError(''); setStatus(''); }
  // A saved note disables Save note until the note changes, which drops focus to the page. Focus the message in its
  // place, so a screen reader confirms the save and Tab carries on from here.
  const statusText = useRef<HTMLSpanElement>(null);
  const focusStatus = useRef(false);
  useLayoutEffect(() => {
    if (!focusStatus.current || !status) return;
    focusStatus.current = false;
    statusText.current?.focus();
  }, [status]);
  return <form aria-label="Active workout note" className="space-y-2" onSubmit={async event => {
    event.preventDefault(); setStatus(''); setError(''); setConflict(false);
    const result = await store.getState().setWorkoutNote(workoutId, draft, opened);
    if (result.ok) {
      const stored = store.getState().data.active?.note ?? '';
      setBase(stored); setOpened(store.getState().data.revision);
      focusStatus.current = true; setStatus(stored ? 'Note saved.' : 'Note removed.');
    } else { setError(refused(result.message)); setConflict(saved !== base); }
  }}>
    <WorkoutNoteField id={id} value={draft} dirty={dirty} onChange={value => { setDraft(value); setStatus(''); }} />
    <div className="flex flex-wrap items-center gap-3"><button type="submit" className="btn-ghost" disabled={!dirty}>Save note</button>
      <span ref={statusText} role="status" tabIndex={-1} className="text-sm text-accent outline-none">{status}</span></div>
    {error && error !== storeError && <p role="alert" className="text-sm text-warn">{error}</p>}
    {conflict && <div className="text-sm text-slate-300">
      <p>Your typed note is still in the field. Copy anything you need, then load the saved note.</p>
      <button type="button" className="mt-1 text-accent underline underline-offset-4" onClick={reopen}>Load current note</button>
    </div>}
  </form>;
}

function ExerciseEditor({ workoutId, exercise, unit, store, analysis, onSetLogged, restSettings, onRest, index, count, first, last,
  groupName, groupSize, selected, onSelect, onRemove }: {
  workoutId: string; exercise: WorkoutExercise; unit: WeightUnit; store: WorkoutStore; analysis?: SetAnalysisActions; index: number; count: number;
  /** Removes this exercise; the parent places focus, since this section goes with it. */
  onRemove: () => Promise<boolean>;
  /** Whether this exercise's block (itself, or its whole superset) is first or last; Move steps whole blocks. */
  first: boolean; last: boolean; groupName?: string; groupSize?: number; selected?: boolean; onSelect?: (checked: boolean) => void;
  onSetLogged?: (workoutId: string, name: string, seconds: number) => void;
  restSettings?: ExerciseRestSettings; onRest?: (name: string, seconds: number) => void;
}) {
  const id = useId();
  const confirmLeave = useConfirmLeave();
  const [reps, setTypedReps] = useState('');
  const [weight, setTypedWeight] = useState('');
  const dropped = useDroppedInput();
  // Values the app fills in replace whatever the field dropped.
  function setReps(value: string) { setTypedReps(value); dropped.clear('reps'); }
  function setWeight(value: string) { setTypedWeight(value); dropped.clear('weight'); }
  const [rpe, setRpe] = useState('');
  const [editing, setEditing] = useState<string | null>(null);
  const [kind, setKind] = useState<SetKind>('regular');
  // One set ID per new set. Any confirmed write to this exercise's sets, or a reload that finds a landed set, takes a
  // new ID, because logging the same values again (3 x 8 at 60 kg) is a new set.
  const [newSetId, setNewSetId] = useState(() => store.getState().newId());
  const [bodyweightError, setBodyweightError] = useState('');
  const [pendingTimed, setPendingTimed] = useState<boolean | null>(null);
  const [pendingBodyweight, setPendingBodyweight] = useState<boolean | null>(null);
  const [feedback, setFeedback] = useState<{ kind: 'saving' | 'saved' | 'error'; text: string } | null>(null);
  const refusedSet = useClearRefusalOnReload(store, message => setFeedback(current => current?.kind === 'error' && current.text === message ? null : current));
  const refusedBodyweight = useClearRefusalOnReload(store, message => setBodyweightError(current => current === message ? '' : current));
  // Values last saved or loaded into the entry form; typing away from them is unsaved input.
  const [base, setBase] = useState({ reps: '', weight: '', rpe: '', kind: 'regular' as SetKind });
  const entryDirty = reps !== base.reps || weight !== base.weight || rpe !== base.rpe || kind !== base.kind;
  useUnsavedChanges(entryDirty);
  // A Log set whose save failed may have landed. Identical values cannot tell a retry from the next set (3 x 8 at
  // 60 kg), so settle it when a reload succeeds: if the set is stored, say so and take a new ID, and any later press
  // is the next set. If it is not, the write never landed and the retry adds under the same ID.
  const pendingSet = useRef<{ id: string; values: { reps: string; weight: string; rpe: string; kind: SetKind } } | null>(null);
  useAfterReload(store, next => {
    const pending = pendingSet.current;
    pendingSet.current = null;
    const current = next.data.active?.exercises.find(item => item.id === exercise.id);
    const at = pending === null ? -1 : current?.sets.findIndex(set => set.id === pending.id) ?? -1;
    if (at < 0) return;
    setNewSetId(store.getState().newId()); setBase(pending!.values);
    setFeedback({ kind: 'saved', text: `Set ${at + 1} was saved: ${setText(current!.sets[at], current!.bodyweight === true)}.` });
  });
  const repsInput = useRef<HTMLInputElement | null>(null);
  // A dropped comma or space turns a rep range "8,12" into 812 reps, which passes the limit, so reps are watched like
  // the weight. The ref must stay stable, or each render would detach the watch's listeners mid-keystroke.
  const watchReps = dropped.watch('reps');
  const repsRef = useCallback((element: HTMLInputElement | null) => { repsInput.current = element; watchReps(element); }, [watchReps]);
  const repsFlagged = dropped.flagged('reps');
  useLayoutEffect(() => {
    if (feedback?.kind !== 'saved') return;
    // Blur after React re-enables the form and restores its selection.
    const focused = document.activeElement;
    if (focused instanceof HTMLElement && ['INPUT', 'SELECT'].includes(focused.tagName) && repsInput.current?.form?.contains(focused)) focused.blur();
  }, [feedback]);
  const moveUp = useRef<HTMLButtonElement>(null);
  const moveDown = useRef<HTMLButtonElement>(null);
  const movedFocus = useRef<'up' | 'down' | null>(null);
  // React re-inserts the moved section, which drops focus; restore it on the same exercise.
  useLayoutEffect(() => {
    const direction = movedFocus.current;
    if (!direction) return;
    movedFocus.current = null;
    const preferred = direction === 'up' ? moveUp.current : moveDown.current;
    (preferred && !preferred.disabled ? preferred : direction === 'up' ? moveDown.current : moveUp.current)?.focus();
  }, [index, count]);
  // Remove set takes its row and button away. Focus the set now in that place, the one before it, or this exercise's
  // heading once none is left. Asked before the save, which can render before its await resumes; a failure withdraws it.
  const heading = useRef<HTMLHeadingElement>(null);
  const removedSetAt = useRef<number | null>(null);
  useLayoutEffect(() => {
    const at = removedSetAt.current;
    if (at === null) return;
    removedSetAt.current = null;
    const next = exercise.sets[at] ?? exercise.sets[at - 1];
    (next ? document.getElementById(`set-row-${next.id}`) : heading.current)?.focus();
  }, [exercise.sets]);
  const state = useStore(store);
  const bodyweight = exercise.bodyweight === true;
  // On a timed exercise the count field and `reps` hold seconds.
  const timed = exercise.timed === true;
  const previous = state.data.active ? findPreviousExercise(state.data.history, state.data.active, exercise.name, kind, bodyweight, timed) : null;
  const lastSet = exercise.sets[exercise.sets.length - 1];
  const restSeconds = restSettings?.getDuration(exercise.name) ?? 90;
  function focusReps() { repsInput.current?.focus(); repsInput.current?.select(); }
  function setText(set: WorkoutSet, onBodyweight: boolean) {
    return `${setAmount(set)} at ${formatWeight(set.weight, unit, { bodyweight: onBodyweight, inSentence: true })}`;
  }
  // Any confirmed write that adds or changes this exercise's sets takes a new Log set ID, so a set ID is never reused
  // after its set could have changed.
  function confirmSavedSet(setId?: string) {
    setNewSetId(store.getState().newId());
    const current = store.getState().data.active?.exercises.find(item => item.id === exercise.id);
    const index = setId ? current?.sets.findIndex(set => set.id === setId) : (current?.sets.length ?? 0) - 1;
    const saved = index !== undefined && index >= 0 ? current?.sets[index] : undefined;
    setFeedback({ kind: 'saved', text: saved ? `Set ${index! + 1} saved: ${setText(saved, current?.bodyweight === true)}.` : 'Set saved.' });
  }
  return <section className="exercise-workspace" aria-label={exercise.name}>
    <div className="mb-3 flex items-start justify-between gap-3"><div className="min-w-0">
      <h2 ref={heading} id={`exercise-heading-${exercise.id}`} tabIndex={-1} className="break-words text-xl font-semibold text-white outline-none">{exercise.name}</h2>
      {groupName && <p className="text-xs text-accent">In {groupName}</p>}
    </div>
      <button type="button" className="shrink-0 text-sm text-slate-400 underline underline-offset-4" aria-label={`Remove exercise ${exercise.name}`} onClick={async () => {
        if (groupSize === 2 && !confirmLeave()) return;
        if (window.confirm(`Remove ${exercise.name} and its logged sets?`)) await onRemove();
      }}>Remove</button></div>
    {(exercise.targetSets !== undefined || exercise.targetReps !== undefined || exercise.targetWeight !== undefined || exercise.targetSeconds !== undefined) && <p className="mb-4 text-sm text-slate-400">
      {/* Each value stays whole (320 px broke "10000" from "kg."); plannedTarget's shared and exported text keeps plain spaces. */}
      <span className="text-accent">Planned target: {plannedTargetParts(exercise, unit).map(unbroken).join(' · ')}.</span> Log actual sets below.
    </p>}
    <form aria-label={`Log a set for ${exercise.name}`} aria-busy={feedback?.kind === 'saving'} className="set-entry space-y-3" onSubmit={async event => {
      event.preventDefault();
      const flagged = (['reps', 'weight'] as const).find(field => dropped.blocked(field));
      if (flagged) { setFeedback({ kind: 'error', text: `Set not saved. Retype the ${flagged === 'reps' && timed ? 'seconds' : flagged} first.` }); return; }
      setFeedback({ kind: 'saving', text: 'Saving set…' });
      // Blank RPE means none: omitted on a new set, cleared (null) when editing.
      const rating = rpe.trim() ? Number(rpe) : undefined;
      const result: AddResult = editing ? await state.updateSet(exercise.id, editing, numeric(reps), numeric(weight), kind, rating ?? null)
        : await state.addSet(exercise.id, numeric(reps), numeric(weight), kind, rating, newSetId);
      if (result.ok) {
        pendingSet.current = null;
        if (!editing) onSetLogged?.(workoutId, exercise.name, restSeconds);
        // A retry that found its landed set names that set, which may not be the last one.
        confirmSavedSet(editing ?? result.id);
        setEditing(null); setBase({ reps, weight, rpe, kind });
      } else {
        // A failed Log set follows the ID it was written under, which may have landed (see AddResult).
        if (!editing) {
          pendingSet.current = { id: result.id ?? newSetId, values: { reps, weight, rpe, kind } };
          if (result.id) setNewSetId(result.id);
        }
        setFeedback({ kind: 'error', text: refusedSet(result.message) });
      }
    }}>
      <div className="grid grid-cols-2 gap-3">
        <div><label htmlFor={`${id}-reps`} className="text-sm text-slate-300">{timed ? 'Seconds' : 'Reps'}</label><input ref={repsRef} id={`${id}-reps`} type="number" inputMode="numeric" required min={1} max={timed ? MAX_SET_SECONDS : 1000} step={1} className={inputClass}
          aria-invalid={repsFlagged || undefined} aria-describedby={repsFlagged ? `${id}-reps-dropped` : undefined}
          value={reps} onChange={e => { setTypedReps(e.target.value); setFeedback(null); }} />
          {repsFlagged && <p id={`${id}-reps-dropped`} role="alert" className="mt-1 text-xs text-warn">{REPS_DROPPED_TEXT}</p>}</div>
        <div><label htmlFor={`${id}-weight`} className="text-sm text-slate-300">{bodyweight ? `Added weight (${unit})` : `Weight (${unit})`}</label>
          <input id={`${id}-weight`} type="number" inputMode="decimal" required min={bodyweight ? -1000 : 0} max={10000} step="any" className={inputClass}
            ref={dropped.watch('weight')} aria-invalid={dropped.flagged('weight') || undefined}
            aria-describedby={dropped.flagged('weight') ? `${id}-weight-dropped ${id}-weight-help` : `${id}-weight-help`}
            value={weight} onChange={e => { setTypedWeight(e.target.value); setFeedback(null); }} />
          {dropped.flagged('weight') && <p id={`${id}-weight-dropped`} role="alert" className="mt-1 text-xs text-warn">{DROPPED_TEXT}</p>}
          <AlternateWeightHint value={weight} unit={unit} bodyweight={bodyweight} /></div>
      </div>
      {/* "Warm-up" needs about 7rem in the select with its padding and arrow. Fields that start at 7.5rem stack on a
          320 px phone with Larger text, where two columns cut the label against the arrow, and pair up elsewhere. */}
      <div className="flex flex-wrap gap-3">
        <div className="min-w-0 flex-[1_1_7.5rem]"><label htmlFor={`${id}-kind`} className="text-sm text-slate-300">Set type</label>
          <select id={`${id}-kind`} className={inputClass} value={kind} onChange={event => { setKind(event.target.value as SetKind); setFeedback(null); }}>
            <option value="regular">Regular</option><option value="warmup">Warm-up</option>
          </select></div>
        <div className="min-w-0 flex-[1_1_7.5rem]"><label htmlFor={`${id}-rpe`} className="text-sm text-slate-300">RPE</label>
          <input id={`${id}-rpe`} type="number" inputMode="decimal" min={1} max={10} step={0.5} placeholder="Optional" className={inputClass}
            aria-describedby={`${id}-rpe-help`} value={rpe} onChange={e => { setRpe(e.target.value); setFeedback(null); }} /></div>
      </div>
      <p id={`${id}-rpe-help`} className="text-xs text-slate-500">Optional effort rating: 1–10, in 0.5 steps.</p>
      <div className="set-entry-actions flex flex-wrap items-center gap-3"><button type="submit" className="btn-primary">{feedback?.kind === 'saving' ? 'Saving…' : editing ? 'Save set' : 'Log set'}</button>
        {!editing && lastSet && <button type="button" className="btn-ghost" aria-label={`Repeat last set for ${exercise.name}`} onClick={async () => {
          // Repeats reps, load and type; effort is rated fresh for each set, so RPE is not copied.
          setFeedback({ kind: 'saving', text: 'Saving set…' });
          const result = await state.addSet(exercise.id, lastSet.reps ?? lastSet.seconds, lastSet.weight, lastSet.kind ?? 'regular');
          if (result.ok) { onSetLogged?.(workoutId, exercise.name, restSeconds); confirmSavedSet(); }
          else setFeedback({ kind: 'error', text: refusedSet(result.message) });
        }}>Repeat last set</button>}
        {editing && <button type="button" className="text-sm text-slate-400 underline" onClick={() => {
          if (!confirmDiscard(entryDirty)) return;
          // The discarded values must not stay ready to log as a new set; the set's own values remain as a prefill.
          setEditing(null); setReps(base.reps); setWeight(base.weight); setRpe(base.rpe); setKind(base.kind);
          // This button goes with the edit; return focus to the Edit button that opened it, which stays in its row.
          document.getElementById(`set-row-${editing}`)?.querySelector<HTMLButtonElement>('[data-edit-set]')?.focus();
        }}>Cancel edit</button>}
        <span id={`${id}-weight-help`} className="text-xs text-slate-500">{bodyweight ? BODYWEIGHT_HELP : 'Use 0 for no added load.'}</span></div>
      <div className={`set-save-feedback${feedback ? ` set-save-feedback--${feedback.kind}` : ''}`}>
        {/* Each feedback is a new object, so saving the same set twice says its words again. */}
        <LiveStatus message={feedback?.kind === 'saved' ? feedback.text : ''} repeat={feedback} />
        {feedback?.kind === 'saving' && <p>{feedback.text}</p>}
        {feedback?.kind === 'error' && <p role="alert">{feedback.text}</p>}
      </div>
    </form>
    {previous && <details className="previous-values">
      <summary>Previous workout <span>{countOf(previous.sets.length, 'set')}</span></summary>
      <p className="mt-1 break-words text-xs text-slate-400">{previous.workoutName} · {fullDayText(previous.finishedAt)}</p>
      <ul role="list" className="mt-2 space-y-1">{previous.sets.map((set, index) => <li key={set.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <span className="text-slate-300">{index + 1}. {setAmount(set)} × {formatWeight(set.weight, unit, { bodyweight, inSentence: true })}</span>
        <button type="button" className="px-2 py-2 text-accent" aria-label={`Use values from previous set ${index + 1} for ${exercise.name}`}
          onClick={() => { setFeedback(null); setReps(String(set.reps ?? set.seconds)); setWeight(plainNumber(set.weight)); focusReps(); }}>Use values</button>
      </li>)}</ul>
      <p className="mt-2 text-xs text-slate-500">Same exercise name, unit and bodyweight setting. Review copied values before logging.</p>
    </details>}
    {/* Explicit roles retain table semantics when the phone layout uses a CSS grid. */}
    {exercise.sets.length > 0 && <div className="mb-4 overflow-x-auto"><table role="table" className="set-table w-full text-left text-sm">
      <caption className="sr-only">Logged sets for {exercise.name}</caption><thead role="rowgroup" className="text-slate-400"><tr role="row"><th role="columnheader" scope="col">Set</th><th role="columnheader" scope="col">{timed ? 'Time' : 'Reps'}</th><th role="columnheader" scope="col">{bodyweight ? 'Added weight' : 'Weight'}</th><th role="columnheader" scope="col">RPE</th><th role="columnheader" scope="col"><span className="sr-only">Actions</span></th></tr></thead>
      <tbody role="rowgroup" className="divide-y divide-white/10">{exercise.sets.map((set, index) => <tr role="row" key={set.id} id={`set-row-${set.id}`} tabIndex={-1}>
        <td role="cell">{index + 1}<span className="block whitespace-nowrap text-xs text-slate-400">{set.kind === 'warmup' ? 'Warm-up' : 'Regular'}</span></td><td role="cell">{set.reps ?? durationText(set.seconds)}</td>
        <td role="cell"><WeightText weight={set.weight} unit={unit} bodyweight={bodyweight} /></td><td role="cell"><RpeText rpe={set.rpe} /></td>
        <td role="cell"><div className="set-row-actions"><SetAnalysisButton link={{ workoutId, exerciseId: exercise.id, setId: set.id }} exerciseName={exercise.name}
          setNumber={index + 1} actions={analysis} disabled={state.busy || state.needsReload || !state.loaded} />
          <button type="button" data-edit-set className="px-2 py-2 text-accent" aria-label={`Edit set ${index + 1} for ${exercise.name}`} onClick={() => {
            if (!confirmDiscard(entryDirty)) return;
            const values = { reps: String(set.reps ?? set.seconds), weight: plainNumber(set.weight), rpe: set.rpe === undefined ? '' : String(set.rpe), kind: set.kind ?? 'regular' };
            setFeedback(null); setEditing(set.id); setReps(values.reps); setWeight(values.weight); setRpe(values.rpe); setBase(values); setKind(values.kind);
            focusReps();
          }}>Edit</button>
          <button type="button" className="px-2 py-2 text-slate-400" aria-label={`Remove set ${index + 1} for ${exercise.name}`} onClick={async () => {
            removedSetAt.current = index;
            const removed = (await state.removeSet(exercise.id, set.id)).ok;
            if (!removed) removedSetAt.current = null;
            if (removed && editing === set.id) { setEditing(null); setBase({ reps, weight, rpe, kind }); }
          }}>Remove</button></div></td>
      </tr>)}</tbody>
    </table></div>}
    <details className="exercise-settings mt-5 border-t border-white/10 pt-2">
      <summary className="text-sm font-semibold text-slate-400">Exercise settings</summary>
    <p className="mb-4 text-xs leading-relaxed text-slate-400">{RPE_HELP}</p>
    <div className="mb-4 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-slate-300">
      <label className="flex items-center gap-2" htmlFor={`${id}-bodyweight`}>
        {/* Show the clicked state while saving; the stored value takes over once the save settles. */}
        <input id={`${id}-bodyweight`} type="checkbox" checked={pendingBodyweight ?? bodyweight} onChange={async event => {
          const on = event.target.checked;
          setBodyweightError(''); setPendingBodyweight(on);
          const result = await state.setExerciseBodyweight(exercise.id, on);
          setPendingBodyweight(null);
          if (!result.ok) setBodyweightError(refusedBodyweight(result.message));
        }} />Bodyweight exercise</label>
      {/* Reps and seconds never convert, so the choice closes with the first logged set. */}
      <label className="flex items-center gap-2" htmlFor={`${id}-timed`}>
        <input id={`${id}-timed`} type="checkbox" checked={pendingTimed ?? timed} disabled={exercise.sets.length > 0} onChange={async event => {
          const on = event.target.checked;
          setBodyweightError(''); setPendingTimed(on);
          const result = await state.setExerciseTimed(exercise.id, on);
          setPendingTimed(null);
          if (result.ok) { setReps(''); setBase(current => ({ ...current, reps: '' })); } else setBodyweightError(refusedBodyweight(result.message));
        }} />Timed hold</label>
      {onSelect && <label className="flex min-w-0 items-center gap-2" htmlFor={`${id}-select`}>
        <input id={`${id}-select`} type="checkbox" className="shrink-0" checked={!!selected} onChange={event => onSelect(event.target.checked)} />
        <span className="min-w-0 [overflow-wrap:anywhere]">Select {exercise.name} for superset</span></label>}
    </div>
    {bodyweightError && <p className="mb-4 text-sm text-warn">{bodyweightError}</p>}
    {count > 1 && <div className="mb-4 flex flex-wrap gap-2">
      {(['up', 'down'] as const).map(direction => <button key={direction} type="button" className="btn-ghost"
        ref={direction === 'up' ? moveUp : moveDown} aria-label={`Move ${direction} ${exercise.name}`}
        disabled={state.busy || (direction === 'up' ? first : last)} onClick={async () => {
          movedFocus.current = direction;
          if (!(await state.moveExercise(exercise.id, direction)).ok) movedFocus.current = null;
        }}>{direction === 'up' ? 'Move up' : 'Move down'}</button>)}
      {groupName && <p className="w-full text-xs text-slate-500">Moves the whole {groupName}.</p>}
    </div>}
    {restSettings && <div className="mb-4 flex flex-wrap items-end gap-3">
      <div><label htmlFor={`${id}-rest`} className="text-sm text-slate-300">Default rest</label>
        <select id={`${id}-rest`} className={inputClass} value={restSeconds}
          onChange={event => restSettings.setDuration(exercise.name, Number(event.target.value))}>
          {REST_DURATIONS.map(seconds => <option value={seconds} key={seconds}>{seconds} seconds</option>)}
        </select></div>
      {onRest && <button type="button" className="btn-ghost" aria-label={`Start rest for ${exercise.name}`}
        onClick={() => onRest(exercise.name, restSeconds)}>Start rest</button>}
      <p className="w-full text-xs text-slate-500">Remembered on this device for this exact exercise name.</p>
    </div>}
    <ExerciseNoteField store={store} name={exercise.name} />
    {state.data.active && <ExerciseHistory history={state.data.history} name={exercise.name} unit={unit} bodyweight={bodyweight}
      startedAt={state.data.active.startedAt} />}
    {!bodyweight && !timed && <WarmupSuggestion name={exercise.name} unit={unit} disabled={state.busy || state.needsReload || !state.loaded}
      prefill={state.data.active ? heaviestWeight(findPreviousExercise(state.data.history, state.data.active, exercise.name, 'regular', false)?.sets ?? []) : undefined}
      store={store}
      addWarmup={async (warmupReps, warmupWeight, setId) => {
        const result = await state.addSet(exercise.id, warmupReps, warmupWeight, 'warmup', undefined, setId);
        if (result.ok) setNewSetId(store.getState().newId());
        return result;
      }} />}
    </details>
  </section>;
}
