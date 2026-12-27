import { useId, useRef, useState, type FormEvent } from 'react';
import { useStore } from 'zustand';
import type { WorkoutStore } from '@/store/useWorkoutStore';
import type { SetKind, Workout } from '@/types/workout';
import { formatDurationLine } from '@/core/workoutClock';
import { MAX_SET_SECONDS } from '@/core/workouts';
import { plainNumber } from '@/core/weightDisplay';
import { WorkoutNoteField } from './WorkoutEditor';
import { confirmDiscard, useHoldSync, useUnsavedChanges } from './unsavedChanges';
import { AlternateWeightHint } from './trainingDetail';
import { BODYWEIGHT_HELP, RPE_HELP } from './trainingDetailText';
import { DROPPED_TEXT, useDroppedInput } from './useDroppedInput';
import { REPS_DROPPED_TEXT } from './repsDroppedText';

const inputClass = 'mt-1 w-full min-w-0 rounded-lg border border-white/15 bg-ink-900 px-3 py-2 text-base text-white';
export function CompletedWorkoutEditor({ store, workout, expectedRevision, onClose }: {
  store: WorkoutStore; workout: Workout; expectedRevision: number; onClose: () => void;
}) {
  const state = useStore(store);
  const id = useId();
  const duration = formatDurationLine(workout.startedAt, workout.finishedAt);
  const [name, setName] = useState(workout.name);
  // A draft set's `reps` holds the seconds of a timed exercise.
  const [exercises, setExercises] = useState(() => workout.exercises.map(exercise => ({ ...exercise,
    sets: exercise.sets.map(set => ({ id: set.id, reps: String(set.reps ?? set.seconds), weight: plainNumber(set.weight), kind: set.kind ?? 'regular',
      rpe: set.rpe === undefined ? '' : String(set.rpe) })) })));
  const [note, setNote] = useState(workout.note ?? '');
  // Opening values; the draft is unsaved while it differs from them.
  const [opened] = useState(() => JSON.stringify({ name, note: note.trim(), exercises }));
  const dirty = JSON.stringify({ name, note: note.trim(), exercises }) !== opened;
  useUnsavedChanges(dirty);
  useHoldSync();
  const [error, setError] = useState('');
  const dropped = useDroppedInput();
  // This editor's own save raises the revision, and the store shows that before the save's result arrives and the
  // editor closes; while it runs and once it succeeds, only another tab's change is a conflict.
  const [saving, setSaving] = useState(false);
  const [savedRevision, setSavedRevision] = useState(expectedRevision);
  const stale = !saving && state.data.revision !== savedRevision;
  const disabled = state.busy || !state.loaded || state.needsReload || stale;
  function change(exerciseId: string, setId: string, field: 'reps' | 'weight' | 'kind' | 'rpe', value: string) {
    setExercises(current => current.map(exercise => exercise.id === exerciseId ? { ...exercise,
      sets: exercise.sets.map(set => set.id === setId ? { ...set, [field]: value } : set) } : exercise));
  }
  async function save(event: FormEvent) {
    event.preventDefault(); setError('');
    // A dropped comma or space turns a rep range "8,12" into 812 reps, which passes the limit, so reps are watched
    // like the weight. The weight keeps the key it has always used.
    const flagged = exercises.flatMap(e => e.sets.flatMap(set => (['reps', 'weight'] as const).map(field => ({ key: `${e.id}-${set.id}`, field }))))
      .find(({ key, field }) => dropped.blocked(field === 'weight' ? key : `${key}-reps`));
    if (flagged) {
      // The alert sits under the field, which may be far below the top of a long workout.
      setError(`Corrections not saved. Retype the flagged ${flagged.field} first.`);
      document.getElementById(`${id}-${flagged.key}-${flagged.field}`)?.focus();
      return;
    }
    if (exercises.some(e => e.sets.some(set => !set.reps.trim() || !set.weight.trim()))) {
      setError(`Enter ${exercises.some(e => e.timed) ? 'reps or seconds,' : 'reps'} and weight for every set. Use 0 for no added load.`); return;
    }
    setSaving(true);
    const result = await state.correctCompletedWorkout(workout.id, savedRevision, { name, note,
      exercises: exercises.map(e => ({ id: e.id, sets: e.sets.map(set => ({ id: set.id,
        [e.timed ? 'seconds' : 'reps']: Number(set.reps), weight: Number(set.weight), kind: set.kind as SetKind,
        // Blank clears a saved rating; the store rejects anything outside 1-10 in 0.5 steps.
        rpe: set.rpe.trim() ? Number(set.rpe) : null })) })) });
    if (result.ok) setSavedRevision(store.getState().data.revision);
    setSaving(false);
    // App's page alert already shows a store failure; keep only refusals it does not show (busy or not loaded).
    if (!result.ok) {
      setError(result.message === store.getState().error ? '' : result.message);
      // Both messages sit above the form, far above Save on a long workout, and an unconfirmed save keeps the form
      // disabled, which drops focus to the page. Return to the top so the message is on screen and focus is kept.
      heading.current?.focus({ preventScroll: true });
      (document.scrollingElement ?? document.documentElement).scrollTop = 0;
      return;
    }
    onClose();
  }
  const heading = useRef<HTMLHeadingElement>(null);
  return <div className="space-y-5">
    <h1 ref={heading} tabIndex={-1} className="text-3xl font-bold text-white outline-none">Edit completed workout</h1>
    <p className="text-sm text-slate-400">Correct the name, note and logged set values. Weights in {workout.unit}. Progress and summaries use the saved corrections.</p>
    {duration && <p className="text-sm text-slate-400">{duration} <span className="text-xs text-slate-500">(includes rests and time away)</span></p>}
    {stale && <p role="alert" className="text-sm text-warn">Saved workouts changed. Cancel and reopen this workout before saving your edits.</p>}
    {error && <p role="alert" className="text-sm text-warn">{error}</p>}
    <form aria-label="Correct completed workout" onSubmit={save}>
      <fieldset disabled={disabled} className="min-w-0 space-y-5">
        <div><label htmlFor={`${id}-name`} className="text-sm text-slate-300">Workout name</label>
          <input id={`${id}-name`} required maxLength={80} className={inputClass} value={name} onChange={e => setName(e.target.value)} /></div>
        <WorkoutNoteField id={`${id}-note`} value={note} onChange={setNote} />
        <p id={`${id}-rpe-help`} className="text-xs text-slate-500">RPE: {RPE_HELP}</p>
        {exercises.map((exercise, exerciseIndex) => <fieldset key={exercise.id} className="min-w-0 space-y-4 border-t border-white/10 pt-4">
          {/* A legend is as wide as its longest word; anywhere (unlike break-words) lets that word break to fit. */}
          <legend className="text-lg font-semibold text-white [overflow-wrap:anywhere]">{exercise.name}</legend>
          {exercise.bodyweight && <p id={`${id}-${exercise.id}-bodyweight`} className="text-xs text-slate-400">Bodyweight exercise: weight is added load. {BODYWEIGHT_HELP}</p>}
          {exercise.sets.map((set, index) => {
            const prefix = `${id}-${exercise.id}-${set.id}`;
            const label = `Exercise ${exerciseIndex + 1} set ${index + 1}`;
            const key = `${exercise.id}-${set.id}`;
            const flagged = dropped.flagged(key);
            const repsFlagged = dropped.flagged(`${key}-reps`);
            return <div key={set.id} className="min-w-0 rounded-lg border border-white/10 p-3">
              <p className="text-sm text-slate-300">Set {index + 1}</p>
              {/* Each field starts wide enough for its longest usual value ("1000" reps, "0.0000001" kg) with the number
                  arrows; a row too narrow for both, such as 360 px with Larger text, gives each field its own line.
                  Side by side the labels can wrap to different line counts, so the fields align at the bottom to keep
                  the inputs level. The notes under the weight input therefore sit in a second row whose columns repeat
                  the first row's: under the weight field side by side, straight below it when the fields stack. */}
              <div className="mt-2 flex min-w-0 flex-wrap items-end gap-3">
                <div className="min-w-0 flex-[1_1_5rem]"><label htmlFor={`${prefix}-reps`} className="block text-xs text-slate-400">{label} {exercise.timed ? 'seconds' : 'reps'}</label>
                  <input id={`${prefix}-reps`} required type="number" inputMode="numeric" min={1} max={exercise.timed ? MAX_SET_SECONDS : 1000} step={1} className={inputClass}
                    ref={dropped.watch(`${key}-reps`)} aria-invalid={repsFlagged || undefined} aria-describedby={repsFlagged ? `${prefix}-reps-dropped` : undefined}
                    value={set.reps} onChange={e => change(exercise.id, set.id, 'reps', e.target.value)} /></div>
                <div className="min-w-0 flex-[2_1_9rem]"><label htmlFor={`${prefix}-weight`} className="block text-xs text-slate-400">{label} {exercise.bodyweight ? 'added weight' : 'weight'} ({workout.unit})</label>
                  <input id={`${prefix}-weight`} required type="number" inputMode="decimal" min={exercise.bodyweight ? -1000 : 0} max={10000} step="any"
                    className={inputClass} ref={dropped.watch(key)} aria-invalid={flagged || undefined}
                    aria-describedby={[flagged && `${prefix}-weight-dropped`, exercise.bodyweight && `${id}-${exercise.id}-bodyweight`].filter(Boolean).join(' ') || undefined}
                    value={set.weight} onChange={e => change(exercise.id, set.id, 'weight', e.target.value)} /></div>
              </div>
              {/* Full width: the reps column is too narrow for the advice, and the fields stay level. */}
              {repsFlagged && <p id={`${prefix}-reps-dropped`} role="alert" className="mt-1 text-xs text-warn">{REPS_DROPPED_TEXT}</p>}
              <div className="flex min-w-0 flex-wrap gap-x-3">
                <div aria-hidden="true" className="min-w-0 flex-[1_1_5rem]" />
                <div className="min-w-0 flex-[2_1_9rem]">
                  {flagged && <p id={`${prefix}-weight-dropped`} role="alert" className="mt-1 text-xs text-warn">{DROPPED_TEXT}</p>}
                  <AlternateWeightHint value={set.weight} unit={workout.unit} bodyweight={exercise.bodyweight} /></div>
              </div>
              <label htmlFor={`${prefix}-rpe`} className="mt-3 block text-xs text-slate-400">{label} RPE</label>
              <input id={`${prefix}-rpe`} type="number" inputMode="decimal" min={1} max={10} step={0.5} placeholder="Optional" className={inputClass}
                aria-describedby={`${id}-rpe-help`} value={set.rpe} onChange={e => change(exercise.id, set.id, 'rpe', e.target.value)} />
              <label htmlFor={`${prefix}-kind`} className="mt-3 block text-xs text-slate-400">{label} kind</label>
              <select id={`${prefix}-kind`} className={inputClass} value={set.kind} onChange={e => change(exercise.id, set.id, 'kind', e.target.value)}>
                <option value="regular">Regular</option><option value="warmup">Warm-up</option>
              </select>
            </div>;
          })}
        </fieldset>)}
        <button type="submit" className="btn-primary">Save corrections</button>
      </fieldset>
    </form>
    <button type="button" className="btn-ghost" disabled={state.busy} onClick={() => { if (confirmDiscard(dirty)) onClose(); }}>Cancel workout edit</button>
  </div>;
}
