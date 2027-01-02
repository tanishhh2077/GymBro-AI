import { useEffect, useId, useState } from 'react';
import { useStore } from 'zustand';
import { ChevronRightIcon, DotsHorizontalIcon } from '@radix-ui/react-icons';
import type { Workout, WorkoutExercise, WorkoutSet } from '@/types/workout';
import type { WorkoutStore } from '@/store/useWorkoutStore';
import { REST_DURATIONS, type ExerciseRestSettings } from '@/store/useExerciseRest';
import { barWeight, equipmentFor, groupsOf, nameInSentence, plannedExercise, suggestedSet, usualRest, warmupWeight, weightStep } from '@/core/liftPlan';
import { isAvoided, withAvoided } from '@/core/trainingPlan';
import { calculatePlates } from '@/core/plateCalculator';
import { plainNumber } from '@/core/weightDisplay';
import { useUnsavedChanges } from '@/components/unsavedChanges';
import { ExerciseChooser } from './ExerciseChooser';
import { LiftSheet, Stepper, Switch } from './LiftSheet';
import type { Entry } from './liftPlace';
import { clockText } from './liftText';

/** Plates for one side of a bar, heaviest first; empty when standard plates cannot load the weight evenly. */
function platesText(weight: number, unit: Workout['unit']): string {
  const sizes = unit === 'kg' ? [25, 20, 15, 10, 5, 2.5, 1.25] : [45, 35, 25, 10, 5, 2.5];
  const result = calculatePlates(plainNumber(weight), String(barWeight(unit)), sizes.map(size => ({ weight: String(size), pairs: '10' })));
  if (result.status !== 'exact') return '';
  return result.plates.flatMap(plate => Array<number>(plate.count).fill(plate.weight)).join(' + ') || 'Just the bar';
}

/** The less common things about a set and its exercise, behind More. */
export function SetMore({ store, workout, exercise, set, entry, onChange, weight, previous, disabled, restSettings, onList }: {
  store: WorkoutStore; workout: Workout; exercise: WorkoutExercise; set?: WorkoutSet; entry: Entry; onChange: (next: Partial<Entry>) => void;
  weight: number; previous: readonly WorkoutSet[]; disabled: boolean; restSettings: ExerciseRestSettings; onList: () => void;
}) {
  const [open, setOpen] = useState<'more' | 'swap' | null>(null);
  const data = useStore(store, state => state.data), error = useStore(store, state => state.error);
  const noteId = useId(), saved = workout.note ?? '';
  const [note, setNote] = useState<string | null>(null);
  const noteChanged = note !== null && note.trim() !== saved;
  useUnsavedChanges(noteChanged);
  // Closing this sheet saves the note, and so does leaving the app, which may not come back to this sheet.
  useEffect(() => {
    if (!noteChanged) return;
    const keepNote = () => { if (document.visibilityState === 'hidden') void store.getState().setWorkoutNote(workout.id, note); };
    document.addEventListener('visibilitychange', keepNote);
    return () => document.removeEventListener('visibilitychange', keepNote);
  }, [noteChanged, note, store, workout.id]);
  const { unit } = workout, bodyweight = exercise.bodyweight === true, fresh = !exercise.sets.length;
  const all = workout.exercises, at = all.indexOf(exercise);
  const mates = exercise.superset === undefined ? [] : all.filter(other => other !== exercise && other.superset === exercise.superset);
  // The store groups neighbours only, so the partner is the next exercise, or the one before.
  const partner = mates[0] ?? [all[at + 1], all[at - 1]].find(other => other && other.superset === undefined);
  const rest = restSettings.getChosen(exercise.name) ?? usualRest(exercise), restAt = REST_DURATIONS.indexOf(rest);
  const plates = equipmentFor(exercise.name) === 'Barbell' && weight >= barWeight(unit) ? platesText(weight, unit) : '';
  const custom = !equipmentFor(exercise.name);

  async function close() {
    if (noteChanged) {
      if (!(await store.getState().setWorkoutNote(workout.id, note)).ok) return;
    }
    setNote(null); setOpen(null);
  }
  function warmup(on: boolean) {
    const working = suggestedSet(exercise, previous, unit);
    onChange({ kind: on ? 'warmup' : 'regular', weight: plainNumber(on ? warmupWeight(working.weight, unit) : working.weight) });
  }
  function effort(by: 1 | -1) {
    onChange({ rpe: entry.rpe === null ? 8 : Math.max(1, Math.min(10, entry.rpe + by)) });
  }
  return <>
    <button type="button" className="lift-more" disabled={disabled} onClick={() => setOpen('more')}>More<DotsHorizontalIcon aria-hidden="true" width="20" height="20" /></button>
    {open === 'more' && <LiftSheet title={exercise.name} onClose={() => { void close(); }}>
      {error && <p role="alert" className="lift-problem">{error}</p>}
      <div className="lift-rows">
        {!set && <Switch label="Warm-up set" on={entry.kind === 'warmup'} onChange={warmup} />}
        <Stepper label="Effort, 1 to 10" what="effort" text={entry.rpe === null ? '–' : String(entry.rpe)} atLeast={entry.rpe !== null && entry.rpe <= 1} atMost={entry.rpe !== null && entry.rpe >= 10} onStep={effort} />
        {bodyweight && <Stepper label="Added weight" what="added weight" text={!weight ? 'None' : weight > 0 ? `${plainNumber(weight)} ${unit}` : `${plainNumber(-weight)} ${unit} help`}
          onStep={by => onChange({ weight: plainNumber((Number.isFinite(weight) ? weight : 0) + by * weightStep(unit)) })} />}
        {plates && <div className="lift-row"><span>Each side of a {barWeight(unit)} {unit} bar</span><b>{plates}</b></div>}
        <Stepper label="Rest after a set" what="rest" text={clockText(rest)} atLeast={restAt <= 0} atMost={restAt === REST_DURATIONS.length - 1}
          onStep={by => restSettings.setDuration(exercise.name, REST_DURATIONS[restAt + by])} />
        {partner && <Switch label={`Superset with ${mates.length > 1 ? 'its group' : nameInSentence(partner.name)}`} on={exercise.superset !== undefined} disabled={disabled}
          onChange={on => { void (on ? store.getState().groupSuperset([exercise.id, partner.id]) : store.getState().ungroupSuperset(exercise.superset!)); }} />}
        {custom && fresh && <>
          <Switch label="Bodyweight exercise" on={bodyweight} disabled={disabled} onChange={on => { void store.getState().setExerciseBodyweight(exercise.id, on); }} />
          <Switch label="Count seconds, not reps" on={exercise.timed === true} disabled={disabled} onChange={on => { void store.getState().setExerciseTimed(exercise.id, on); }} />
        </>}
        <Switch label="Don’t suggest this" on={isAvoided(exercise.name, data.training?.avoid)} disabled={disabled}
          onChange={on => { void store.getState().saveTraining(withAvoided(store.getState().data.training, exercise.name, on)); }} />
        <div className="lift-note"><label htmlFor={noteId}>Workout note</label>
          <textarea id={noteId} className="lift-field" rows={2} maxLength={1000} value={note ?? saved} onChange={event => setNote(event.target.value)} /></div>
        {fresh && <button type="button" className="lift-row" disabled={disabled} onClick={() => setOpen('swap')}><span>Swap exercise</span><ChevronRightIcon aria-hidden="true" width="20" height="20" /></button>}
        {set && <button type="button" className="lift-row is-danger" disabled={disabled} onClick={async () => {
          if (window.confirm('Remove this set?') && (await store.getState().removeSet(exercise.id, set.id)).ok) setOpen(null);
        }}>Remove this set</button>}
        <button type="button" className="lift-row is-danger" disabled={disabled} onClick={async () => {
          if (!fresh && !window.confirm(`Remove ${exercise.name} and its logged sets?`)) return;
          if ((await store.getState().removeExercise(exercise.id)).ok) onList();
        }}>Remove exercise</button>
      </div>
    </LiftSheet>}
    {open === 'swap' && <ExerciseChooser data={data} groups={groupsOf(all)} have={all.map(other => other.name)} swapping={exercise.name} onClose={() => setOpen(null)}
      onChoose={async name => {
        const plan = plannedExercise(name, data.history, exercise.targetSets);
        if ((await store.getState().placeExercise(plan, exercise.id)).ok) setOpen(null);
      }} />}
  </>;
}
