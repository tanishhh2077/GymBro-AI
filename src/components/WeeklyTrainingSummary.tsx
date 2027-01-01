import { useMemo, useState } from 'react';
import type { WorkoutData } from '@/types/workout';
import { summarizeTrainingWeek } from '@/core/weeklyTrainingSummary';
import { workoutDuration } from '@/core/workoutSummary';
import { ReadMore } from './ReadMore';
import { localDateTime, unbroken } from './trainingDetailText';

export function WeeklyTrainingSummary({ data }: { data: WorkoutData }) {
  const [enteredAt] = useState(() => Date.now());
  const summary = useMemo(() => summarizeTrainingWeek(data, enteredAt), [data, enteredAt]);
  // No-break spaces keep "3h 42m 26s" and "52,248.25 lb" whole; index.css moves a stat too wide for its share to its own row.
  const stats = [
    ['Completed workouts', summary.workouts], ['Actual sets', summary.sets],
    ['Elapsed workout time', unbroken(workoutDuration(summary.durationMs))],
    ['Entered-load volume (lb)', unbroken(`${summary.volume.lb.toLocaleString(undefined, { maximumSignificantDigits: 12 })} lb`)],
    ['Entered-load volume (kg)', unbroken(`${summary.volume.kg.toLocaleString(undefined, { maximumSignificantDigits: 12 })} kg`)],
  ];
  return <section aria-labelledby="weekly-summary-title" className="home-section space-y-4">
    <div><h2 id="weekly-summary-title" className="font-semibold text-white">Last seven days</h2>
      <p className="mt-1 text-xs text-slate-400">Finished from {localDateTime(summary.from)} through {localDateTime(summary.to)}.</p></div>
    {!summary.workouts && <p className="text-sm text-slate-400">No completed workouts in this seven-day window.</p>}
    <dl className="weekly-metrics">{stats.map(([label, value]) => <div key={label}>
      <dt className="text-sm text-slate-400">{label}</dt><dd className="break-words">{value}</dd>
    </div>)}</dl>
    <ReadMore title="What these totals include"><p>Includes Regular and Warm-up sets. Volume sums reps × entered load separately by unit; bodyweight exercises are left out because their sets record only added or assisted load. Zero means no entered-load volume. Elapsed time includes rests and time away. This window is captured when you open Progress.</p></ReadMore>
  </section>;
}
