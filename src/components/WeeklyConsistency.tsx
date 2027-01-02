import { useId, useMemo, useState } from 'react';
import { MAX_WEEKLY_TARGET, readWeeklyTarget, WEEKLY_TARGET_NOTICE, writeWeeklyTarget } from './weeklyTargetPreference';
import { weeklyWorkoutCounts } from '@/core/weeklyWorkoutCounts';
import type { Workout } from '@/types/workout';
import { ReadMore } from './ReadMore';
import { LiveStatus } from './LiveStatus';

const WEEKS = 12;
// toLocaleDateString with options builds a new formatter on each call, and the table formats 26 dates per
// render. Each opening of Progress builds the two formatters once, so it still follows the current locale.
function dateFormats() {
  const short = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' });
  const long = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
  return { shortDate: (time: number) => short.format(time), longDate: (time: number) => long.format(time) };
}
const workouts = (count: number) => `${count} ${count === 1 ? 'workout' : 'workouts'}`;

export function WeeklyConsistency({ history, now, planned }: { history: readonly Workout[]; now: number; /** Days a week in the person's plan, used until they choose a target here. */ planned?: number }) {
  const id = useId();
  const weeks = useMemo(() => weeklyWorkoutCounts(history, now, WEEKS), [history, now]);
  const [{ shortDate, longDate }] = useState(dateFormats);
  const [setting, setSetting] = useState(() => { const read = readWeeklyTarget(); return { target: read.target, notice: read.readable ? '' : WEEKLY_TARGET_NOTICE }; });
  const target = setting.target ?? planned ?? null;
  const chooseTarget = (value: string) => {
    const next = value === '' ? null : Number(value);
    setSetting({ target: next, notice: writeWeeklyTarget(next) ? '' : WEEKLY_TARGET_NOTICE });
  };
  const targetText = (week: { count: number; current?: boolean }) => {
    if (target === null) return '';
    if (week.count >= target) return `Target met (${week.count} of ${target})`;
    return week.current ? `Target not met yet (${week.count} of ${target})` : `Target not met (${week.count} of ${target})`;
  };
  // Before the first completed workout only the target control shows; zero rows would repeat the Progress empty state.
  const hasCompleted = history.some(workout => workout.finishedAt !== null);
  const total = weeks.reduce((sum, week) => sum + week.count, 0);
  const active = weeks.filter(week => week.count > 0).length;
  const scale = Math.max(1, ...weeks.map(week => week.count));
  // The last day is the moment before the next local Sunday, which stays correct across clock changes.
  const lastDay = (end: number) => end - 1;

  return <section aria-labelledby={`${id}-title`} className="min-w-0 space-y-3">
    <h2 id={`${id}-title`} className="text-xl font-semibold text-white">Weekly consistency</h2>
    {hasCompleted && <ReadMore title="How weeks are counted"><p>
      Completed workouts per week, oldest first. Weeks run Sunday through Saturday in local time,
      from {longDate(weeks[0].start)} through {longDate(lastDay(weeks[WEEKS - 1].end))}. Unfinished workouts are not counted.
    </p></ReadMore>}
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="min-w-0"><label htmlFor={`${id}-target`} className="text-sm font-semibold text-white">Weekly workout target</label>
        <p id={`${id}-target-help`} className="mt-1 text-xs text-slate-400">Optional. Stored on this device only.</p></div>
      <select id={`${id}-target`} value={setting.target ?? ''} aria-describedby={`${id}-target-help`}
        className="rounded-lg border border-white/15 bg-ink-900 px-3 py-2 text-base text-white"
        onChange={event => chooseTarget(event.target.value)}>
        <option value="">{planned ? `From your plan (${planned})` : 'No target'}</option>
        {Array.from({ length: MAX_WEEKLY_TARGET }, (_, index) => <option key={index + 1} value={index + 1}>{index + 1}</option>)}
      </select>
    </div>
    {/* Both regions stay on the page so their changes are announced. Every choice makes a new setting, so a notice
        standing from the last unsaved choice is said again. */}
    <LiveStatus message={setting.notice} repeat={setting} className="text-xs text-warn" />
    {hasCompleted && <>
      <LiveStatus message={target === null ? '' : `${weeks[WEEKS - 1].count} of ${target} ${target === 1 ? 'workout' : 'workouts'} this week`}
        className="text-sm font-medium text-white" />
      <p className="text-sm text-slate-300">{total === 0 ? `No completed workouts in the last ${WEEKS} weeks.` :
        `${total} completed ${total === 1 ? 'workout' : 'workouts'} in the last ${WEEKS} weeks. ${active} of ${WEEKS} weeks have at least one.`}</p>
      <table aria-label="Completed workouts per week" className="w-full table-fixed text-left text-sm">
        <caption className="sr-only">Completed workouts in each of the last {WEEKS} weeks, oldest first</caption>
        <thead className="text-slate-400"><tr><th scope="col" className="w-[45%] py-2 pr-3">Week</th><th scope="col" className="py-2">Completed</th></tr></thead>
        <tbody className="divide-y divide-white/10">{weeks.map(week => <tr key={week.start}>
          <th scope="row" className="break-words py-2 pr-3 font-normal text-slate-300">
            {shortDate(week.start)} – {shortDate(lastDay(week.end))}
            {week.current && <span className="block text-xs text-slate-400">This week, in progress</span>}
          </th>
          <td className="py-2">
            <div className="flex min-w-0 items-center gap-2">
              <span className="w-24 shrink-0 tabular-nums text-slate-300">{workouts(week.count)}</span>
              <div aria-hidden="true" className="h-1 min-w-0 flex-1 rounded-full bg-white/10">
                <div data-week-bar className="h-full rounded-full bg-accent" style={{ width: `${100 * week.count / scale}%` }} />
              </div>
            </div>
            {target !== null && <span className="mt-1 block break-words text-xs text-slate-300">{targetText(week)}</span>}
          </td>
        </tr>)}</tbody>
      </table>
    </>}
  </section>;
}
