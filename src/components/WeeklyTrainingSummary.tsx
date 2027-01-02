import { useMemo, useState } from 'react';
import type { WorkoutData } from '@/types/workout';
import { summarizeTrainingWeek } from '@/core/weeklyTrainingSummary';
import { workoutDuration } from '@/core/workoutSummary';
import { ReadMore } from './ReadMore';
import { unbroken } from './trainingDetailText';
import { dayTimeText } from '@/core/dateText';

export function WeeklyTrainingSummary({ data }: { data: WorkoutData }) {
  const [enteredAt] = useState(() => Date.now());
  const summary = useMemo(() => summarizeTrainingWeek(data, enteredAt), [data, enteredAt]);
  // No-break spaces keep "3 h 42 min" and "52,248.25 lb" whole; index.css moves a stat too wide for its share to its own row.
  const stats = [
    ['Workouts', summary.workouts], ['Sets', summary.sets],
    ['Time training', unbroken(workoutDuration(summary.durationMs))],
    // A unit that was not used would only add a zero.
    ...(['lb', 'kg'] as const).filter(unit => summary.volume[unit] > 0).map(unit =>
      [`Volume (${unit})`, unbroken(`${summary.volume[unit].toLocaleString(undefined, { maximumSignificantDigits: 12 })} ${unit}`)]),
  ];
  return <section aria-labelledby="weekly-summary-title" className="home-section space-y-4">
    <h2 id="weekly-summary-title">Last seven days</h2>
    {!summary.workouts && <p className="text-sm text-slate-400">No workouts in the last seven days.</p>}
    {summary.workouts > 0 && <dl className="weekly-metrics">{stats.map(([label, value]) => <div key={label}>
      <dt className="text-sm text-slate-400">{label}</dt><dd className="break-words">{value}</dd>
    </div>)}</dl>}
    <ReadMore title="What these totals include"><p>Workouts finished from {dayTimeText(summary.from)} to {dayTimeText(summary.to)}, as of when you opened Progress. Warm-up sets count too, and time includes rests. Volume is reps × weight, kept apart for kg and lb. Bodyweight exercises are left out of it, because only their added or assisted weight is logged.</p></ReadMore>
  </section>;
}
