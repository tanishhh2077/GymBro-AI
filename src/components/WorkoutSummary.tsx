import type { WorkoutData } from '@/types/workout';
import { summarizeWorkout, workoutDuration } from '@/core/workoutSummary';
import { setAmount, supersetNames, unbroken, weightParts } from './trainingDetailText';
import { dayTimeText } from '@/core/dateText';
import { ReadMore } from './ReadMore';

export function WorkoutSummary({ data, id, available, finished = false, onHome, onHistory }:
  { data: WorkoutData; id?: string; available: boolean; /** Opened by finishing it, not from History. */ finished?: boolean; onHome: () => void; onHistory: (id: string) => void }) {
  const workout = available ? data.history.find(value => value.id === id) : undefined;
  if (!workout) return <div className="space-y-4"><h1 className="text-3xl font-bold text-white">Workout summary</h1>
    <p className="text-slate-400">{available ? 'This saved workout is no longer available.' : 'Reload saved workouts to open the summary.'}</p>
    <button type="button" className="btn-ghost" onClick={onHome}>Back to Home</button></div>;
  const summary = summarizeWorkout(workout);
  const groups = supersetNames(workout.exercises);
  // No-break spaces keep "1 h 30 min" and "9,200 kg" whole; Larger text on a 320 px phone split them across lines.
  const stats = [
    ['Elapsed time', unbroken(workoutDuration(summary.durationMs))], ['Exercises', summary.exercises],
    ['Logged sets', summary.sets], ...(summary.warmups ? [['Regular sets', summary.regular], ['Warm-up sets', summary.warmups]] : []),
    ['Logged volume', unbroken(`${summary.volume.toLocaleString(undefined, { maximumSignificantDigits: 12 })} ${summary.unit}`)],
    ...(summary.bodyweightSets ? [['Bodyweight sets', summary.bodyweightSets]] : []),
    ...(summary.timedSets ? [['Timed sets', summary.timedSets]] : []),
  ];
  return <div className="max-w-2xl space-y-6">
    <div><h1>{finished ? 'Workout complete' : 'Workout summary'}</h1>
      <h2 className="mt-3 break-words text-xl font-semibold text-slate-300">{workout.name}</h2>
      <p className="mt-1 text-sm text-slate-400">{dayTimeText(workout.finishedAt!)}</p></div>
    {workout.note && <section aria-labelledby="summary-workout-note" className="page-note">
      <h2 id="summary-workout-note">Workout note</h2>
      <p className="whitespace-pre-wrap break-words">{workout.note}</p>
    </section>}
    {/* A wrapping row rather than a grid: a stat whose whole value is wider than half the row moves to a row of its own.
      Without min-w-0 a stat cannot shrink below its value; max-w-full caps that at the row, so a value longer than the
      screen still wraps inside its own line instead of running off it. */}
    <dl className="flex flex-wrap gap-x-5 gap-y-6 border-y border-white/10 py-6">
      {stats.map(([label, value]) => <div className="max-w-full grow basis-[calc(50%_-_0.625rem)]" key={label}>
        <dt className="text-sm text-slate-400">{label}</dt><dd className="mt-1 break-words text-2xl font-semibold text-white">{value}</dd>
      </div>)}
    </dl>
    <ReadMore title="How these are counted">
      <p>Logged volume sums reps × entered load, including warm-ups, in this workout’s original unit.</p>
      <p>Bodyweight exercises are left out of volume because their sets record only added or assisted load, not your body mass; they are counted as bodyweight sets instead. Timed sets have no reps, so they are left out as well. RPE never changes these totals.</p>
      <p>Elapsed time includes rests and time away from the app.</p>
      <p>Converted weights (≈) are rounded to the nearest 0.5 for reading only; saved values stay in {workout.unit}.</p>
    </ReadMore>
    <section aria-labelledby="summary-sets" className="space-y-3">
      <h2 id="summary-sets" className="text-lg font-semibold text-white">Logged sets</h2>
      {workout.exercises.map(exercise => <div key={exercise.id} className="page-record">
        <h3 className="break-words">{exercise.name}</h3>
        {(exercise.superset !== undefined || exercise.bodyweight) && <p className="text-xs text-accent">
          {[exercise.superset !== undefined ? groups.get(exercise.superset) : '', exercise.bodyweight ? 'Bodyweight exercise' : ''].filter(Boolean).join(' · ')}</p>}
        <ol role="list" className="mt-2 space-y-1 text-sm text-slate-300">{exercise.sets.map((set, index) => {
          const [weight, alternate] = weightParts(set.weight, workout.unit, exercise.bodyweight, { inSentence: true });
          // Lines break only between values: "(≈" was left alone at a line end, and "22045" apart from its "lb".
          return <li key={set.id}>{index + 1}. {unbroken(setAmount(set))} × {unbroken(weight)}{alternate && <span className="text-xs text-slate-500"> {unbroken(`(≈ ${alternate})`)}</span>}
            {set.rpe !== undefined && ` · ${unbroken(`RPE ${set.rpe}`)}`}{set.kind === 'warmup' && ' · Warm-up'}</li>;
        })}</ol>
      </div>)}
    </section>
    <div className="flex flex-wrap gap-3"><button type="button" className="btn-primary" onClick={onHome}>Back to Home</button>
      <button type="button" className="btn-ghost" onClick={() => onHistory(workout.id)}>View saved workout</button></div>
  </div>;
}
