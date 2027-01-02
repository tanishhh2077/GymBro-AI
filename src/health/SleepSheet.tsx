import { useMemo, useState, type ReactNode } from 'react';
import { nights, usual, type HealthReading } from '@/core/health';
import { daysBetween } from '@/core/liftPlan';
import { LiftSheet } from '@/lift/LiftSheet';
import type { WeightUnit } from '@/types/workout';
import { lengthText, metricText, nightName, nowText, timeText } from './healthText';
import { NightChart } from './NightChart';
import { SleepToday, type SleepWorkout } from './SleepToday';
import type { SleepDay } from './useSleepDay';
import './health.css';

const STAGES = [['deep', 'Deep'], ['rem', 'REM'], ['light', 'Light'], ['awake', 'Awake']] as const;
const DAYS = 14;
export type SleepView = 'today' | 'nights';

/** The brain: sleep debt and today's energy, then each night's sleep and the two weeks around it (D-076). */
export function SleepSheet({ reading, sleep, view: asked, onView, now, unit, workout, parts, onPick, onNeed, onClose, onClosed }: {
  reading: HealthReading; sleep: SleepDay; view: SleepView; onView: (view: SleepView) => void; now: number; unit: WeightUnit; workout?: SleepWorkout; parts: ReactNode;
  /** The moment of the day being looked at, for the light on the body. */ onPick: (at: number | null) => void; onNeed: (need: number) => void; onClose: () => void; onClosed: () => void;
}) {
  const all = useMemo(() => nights(reading), [reading]), latest = all.at(-1)!;
  const [picked, setPicked] = useState(latest.at), night = all.find(item => item.at === picked) ?? latest;
  const middle = useMemo(() => usual(all.flatMap(item => item.asleep === undefined ? [] : [{ at: item.at, value: item.asleep }])), [all]);
  // The night before today may still be missing; the chart then ends at the latest one there is.
  const end = daysBetween(latest.at, now) <= 1 ? new Date(now).setHours(0, 0, 0, 0) : latest.at;
  const that = (name: 'breathingRate' | 'wristTemperature') => reading.daily[name]?.find(point => point.at === night.at);
  const breaths = that('breathingRate'), wrist = that('wristTemperature'), { stages, asleep } = night;
  const today = !!(sleep.debt || sleep.day), view = today ? asked : 'nights';
  const whole = stages ? stages.deep + stages.rem + stages.light + stages.awake : 0;
  return <LiftSheet title="Sleep" note={view === 'today' ? nowText(sleep) : `${nightName(night, now)}, ${timeText(night.start)} to ${timeText(night.end)}`} className="home-sheet" clear onClose={onClose} onClosed={onClosed}>
    {today && <div className="lift-chips health-views" role="group" aria-label="Show">{([['today', 'Today'], ['nights', 'Nights']] as const).map(([key, name]) =>
      <button key={key} type="button" aria-pressed={view === key} onClick={() => onView(key)}>{name}</button>)}</div>}
    {view === 'today' ? <SleepToday sleep={sleep} workout={workout} onPick={onPick} onNeed={onNeed} /> : <>
    <div aria-live="polite">
      <p className="home-single health-slept"><b>{lengthText(asleep ?? night.inBed!)}</b> <span className="lift-dim">{asleep === undefined ? 'in bed. A watch or a sleep app can tell how long you slept.' : night.other ? `asleep, ${lengthText(night.other)} of it at another time` : 'asleep'}</span></p>
      {stages && <div className="health-stages">
        <div aria-hidden="true">{STAGES.map(([key]) => stages[key] > 0 && <i key={key} data-stage={key} style={{ flexGrow: stages[key] / whole }} />)}</div>
        <dl>{STAGES.map(([key, name]) => <div key={key}><dt><i data-stage={key} aria-hidden="true" />{name}</dt><dd>{lengthText(stages[key], true)}</dd></div>)}</dl>
      </div>}
    </div>
    {all.length > 1 && <NightChart nights={all} days={DAYS} end={end} picked={night} onPick={item => setPicked(item.at)} />}
    <dl className="home-facts">
      {middle !== undefined && <div><dt>Your usual</dt><dd>{lengthText(middle)}</dd></div>}
      {breaths && <div><dt>Breaths a minute</dt><dd>{metricText('breathingRate', breaths.value, unit)}</dd></div>}
      {wrist && <div><dt>Wrist temperature</dt><dd>{metricText('wristTemperature', wrist.value, unit)}</dd></div>}
      <div><dt>Recorded by</dt><dd>{night.source}</dd></div>
    </dl>
    {!today && <p className="lift-dim health-means">Sleep debt and the day’s energy show here once there are seven recent nights.</p>}
    </>}
    {parts}
  </LiftSheet>;
}
