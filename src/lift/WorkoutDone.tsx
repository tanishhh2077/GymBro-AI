import { useState, type RefObject } from 'react';
import { useStore } from 'zustand';
import { CheckIcon } from '@radix-ui/react-icons';
import type { Workout } from '@/types/workout';
import type { WorkoutStore } from '@/store/useWorkoutStore';
import { nameInSentence, nextTime, planOf } from '@/core/liftPlan';
import { summarizeWorkout } from '@/core/workoutSummary';
import { plainNumber } from '@/core/weightDisplay';
import { BodySlot } from './LiftBody';

const minutesText = (ms: number) => { const minutes = Math.max(1, Math.round(ms / 60_000)); return minutes < 60 ? [`${minutes}`, 'min'] : [`${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')}`, 'h']; };

/** What was done, shown before the workout is closed, so an early tap on Finish can be taken back. */
export function WorkoutDone({ store, workout, disabled, heading, onFinished }: {
  store: WorkoutStore; workout: Workout; disabled: boolean; heading: RefObject<HTMLHeadingElement>; onFinished: () => void;
}) {
  const routines = useStore(store, state => state.data.routines);
  const [until] = useState(() => Math.max(Date.now(), workout.startedAt));
  const [routineId] = useState(() => store.getState().newId());
  const done = workout.exercises.filter(exercise => exercise.sets.length);
  const totals = summarizeWorkout({ ...workout, finishedAt: until, exercises: done.map(alone(done.map(exercise => exercise.superset))) });
  const reps = done.reduce((sum, exercise) => sum + exercise.sets.reduce((n, set) => n + (set.reps ?? 0), 0), 0);
  const [time, timeUnit] = minutesText(totals.durationMs), next = nextTime(workout), left = workout.exercises.length - done.length;
  const saved = routines?.some(routine => routine.id === routineId), known = routines?.some(routine => routine.name === workout.name);
  const stats: [string, string, string][] = [[String(totals.sets), '', totals.sets === 1 ? 'Set' : 'Sets'],
    totals.volume ? [Math.round(totals.volume).toLocaleString(), workout.unit, 'Lifted in total'] : [String(reps), '', reps === 1 ? 'Rep' : 'Reps'], [time, timeUnit, 'Time']];
  return <>
    <h1 ref={heading} tabIndex={-1}>{workout.name} done</h1>
    <BodySlot />
    <div className="lift-foot">
      <dl className="lift-totals">{stats.map(([value, unit, label]) => <div key={label}><dd>{value}{unit && <> <small>{unit}</small></>}</dd><dt>{label}</dt></div>)}</dl>
      {next && <p className="lift-word"><span>Next time</span><b>{next.more ? `Try ${plainNumber(next.weight)} ${workout.unit} on ${nameInSentence(next.exercise)}` : next.reps ? `Try ${next.reps} reps at ${plainNumber(next.weight)} ${workout.unit} on ${nameInSentence(next.exercise)}` : `Stay at ${plainNumber(next.weight)} ${workout.unit} on ${nameInSentence(next.exercise)}`}</b></p>}
      {left > 0 && <p className="lift-dim">{left === 1 ? 'The exercise' : `The ${left} exercises`} you didn’t start won’t be saved.</p>}
      {(saved || !known) && (saved ? <p role="status" className="lift-kept"><CheckIcon aria-hidden="true" width="20" height="20" />In My workouts</p>
        : <button type="button" className="lift-row lift-keep" disabled={disabled} onClick={() => {
          void store.getState().createRoutine({ name: workout.name, unit: workout.unit, exercises: done.map(planOf).map(alone(done.map(exercise => exercise.superset))) }, routineId);
        }}><span>Save to My workouts</span></button>)}
      <button type="button" className="lift-go" disabled={disabled} onClick={async () => {
        const state = store.getState();
        if ((await state.finishWorkoutRemovingEmptyExercises(workout.id, state.data.revision)).ok) onFinished();
      }}>Finish</button>
    </div>
  </>;
}

/** Drops a superset whose partner was not done, since a superset needs two. */
function alone(groups: readonly (string | undefined)[]) {
  return <T extends { readonly superset?: string }>(exercise: T): T => {
    if (exercise.superset === undefined || groups.filter(group => group === exercise.superset).length > 1) return exercise;
    const copy = { ...exercise }; delete (copy as { superset?: string }).superset;
    return copy;
  };
}
