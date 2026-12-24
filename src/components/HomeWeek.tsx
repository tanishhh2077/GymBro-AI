import { useId, useMemo, useState } from 'react';
import type { WorkoutData } from '@/types/workout';
import { ChevronRightIcon } from '@radix-ui/react-icons';
import { summarizeTrainingWeek } from '@/core/weeklyTrainingSummary';
import { Button } from './ui-button';

/** Whole hours and minutes: Progress shows the seconds. */
function hoursAndMinutes(milliseconds: number) {
  const minutes = Math.floor(milliseconds / 60_000), hours = Math.floor(minutes / 60);
  return hours ? `${hours}h ${minutes % 60}m` : `${minutes}m`;
}

/** Three totals beside Home's paired actions, on laptop-width windows only (index.css). Progress has the full summary. */
export function HomeWeek({ data, onProgress }: { data: WorkoutData; onProgress: () => void }) {
  const heading = useId();
  const [enteredAt] = useState(() => Date.now());
  const week = useMemo(() => summarizeTrainingWeek(data, enteredAt), [data, enteredAt]);
  return <section aria-labelledby={heading} className="week-strip">
    <div className="section-title"><h2 id={heading}>Last seven days</h2><Button variant="ghost" size="sm" className="-mx-3" onClick={onProgress}>View progress<ChevronRightIcon aria-hidden="true" /></Button></div>
    <dl>{([['Workouts', week.workouts], ['Sets', week.sets], ['Time', hoursAndMinutes(week.durationMs)]] as const).map(([label, value]) =>
      <div key={label}><dt>{label}</dt><dd className="figure">{value}</dd></div>)}</dl>
  </section>;
}
