import { useId } from 'react';
import type { VegaWeek } from '@/types/vega';

export function VegaTrainingLog({ weeks, activityDate }: { weeks: VegaWeek[]; activityDate: string }) {
  const heading = useId();
  const coverage = useId();
  const activityWeek = weeks[weeks.length - 1]?.week_start;

  return <section aria-labelledby={heading} className="space-y-2 border-t border-white/10 pt-4">
    <h2 id={heading} className="text-lg font-semibold text-white">Endurance training log</h2>
    <p id={coverage} className="text-sm text-slate-400">
      Vega totals through <time dateTime={activityDate}>{activityDate}</time> (UTC).
    </p>
    {weeks.length === 0 ? <p className="text-sm text-slate-400">No training weeks available.</p> :
      <table aria-describedby={coverage} className="w-full text-left text-sm">
        <caption className="sr-only">Weekly endurance totals, oldest first</caption>
        <thead className="text-slate-400"><tr>
          <th scope="col" className="py-2 pr-2">Week starting</th>
          <th scope="col" className="py-2 pr-2">Training load</th>
          <th scope="col" className="py-2 text-right">Activities</th>
        </tr></thead>
        <tbody className="divide-y divide-white/10">
          {weeks.map(week => {
            const selected = week.week_start === activityWeek;
            return <tr key={week.week_start} className={selected ? 'bg-accent/10 text-white' : 'text-slate-300'}>
              <th scope="row" className="py-2 pr-2 font-normal">
                <time dateTime={week.week_start}>{week.week_start}</time>
                {selected && <span className="block text-xs font-medium">Selected activity week</span>}
              </th>
              <td className="py-2 pr-2 tabular-nums">{week.load}</td>
              <td className="py-2 text-right tabular-nums">{week.activity_count}</td>
            </tr>;
          })}
        </tbody>
      </table>}
  </section>;
}
