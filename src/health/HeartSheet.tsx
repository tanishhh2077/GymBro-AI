import { useMemo, useState, type ReactNode } from 'react';
import { cardioMinutesThisWeek, cardioSessions, HEALTH_METRICS, usual, type HealthMetric, type HealthReading } from '@/core/health';
import { LiftSheet } from '@/lift/LiftSheet';
import type { WeightUnit } from '@/types/workout';
import { sinceText } from '@/home/homeText';
import { PointChart } from '@/home/PointChart';
import { metricText, sessionText, usualText } from './healthText';
import './health.css';

const DAY = 86_400_000;
/** What the chart can follow, with the plain meaning of each. Cardio fitness moves over months, the others over weeks. */
const FOLLOWED = [
  { name: 'restingHeartRate', short: 'Resting', days: 30, means: 'Heartbeats a minute while you rest.' },
  { name: 'vo2Max', short: 'Fitness', days: 90, means: 'VO₂ max, your watch’s estimate of how much oxygen you can use in hard exercise.' },
  { name: 'heartRateVariability', short: 'Variability', days: 30, means: 'How much the time between heartbeats varies. It moves a lot from day to day.' },
] as const satisfies readonly { name: HealthMetric; short: string; days: number; means: string }[];

/** The heart: one line to follow and this week's cardio (D-076). */
export function HeartSheet({ reading, now, unit, parts, onClose, onClosed }: {
  reading: HealthReading; now: number; unit: WeightUnit; /** The way to the other parts of the body. */ parts: ReactNode; onClose: () => void; onClosed: () => void;
}) {
  const there = FOLLOWED.filter(item => reading.daily[item.name]), [picked, setPicked] = useState<HealthMetric>();
  const shown = there.find(item => item.name === picked) ?? there[0];
  const sessions = useMemo(() => cardioSessions(reading), [reading]), last = sessions[0];
  const all = shown ? reading.daily[shown.name]! : [], latest = all.at(-1);
  // The days shown end at the latest record, so a watch left in a drawer still has its line.
  const points = latest ? all.filter(point => point.at > latest.at - shown.days * DAY) : [];
  const compared = shown && latest ? usualText(latest.value, usual(all), HEALTH_METRICS[shown.name].decimals) : '';
  const label = shown && HEALTH_METRICS[shown.name].label, recovery = reading.daily.heartRateRecovery?.at(-1);
  return <LiftSheet title="Heart" note={label ? [label, compared].filter(Boolean).join(', ') : 'Your cardio'} className="home-sheet" clear onClose={onClose} onClosed={onClosed}>
    {shown && latest && (points.length > 1
      ? <PointChart key={shown.name} name={label!} points={points} text={value => metricText(shown.name, value, unit)} columns={['Day', label!]} />
      : <p className="home-single"><b>{metricText(shown.name, latest.value, unit)}</b> <span className="lift-dim">{sinceText(latest.at, now)}</span></p>)}
    {shown && <p className="lift-dim health-means">{shown.means}</p>}
    {there.length > 1 && <div className="lift-chips home-switch" role="group" aria-label="Show">{there.map(item =>
      <button key={item.name} type="button" aria-pressed={item === shown} onClick={() => setPicked(item.name)}>{item.short}</button>)}</div>}
    <dl className="home-facts">
      <div><dt>Cardio this week</dt><dd>{cardioMinutesThisWeek(sessions, now)} min</dd></div>
      <div><dt>Last cardio{last && <small>{sinceText(last.start, now)}{last.heartRate === undefined ? '' : `, ${Math.round(last.heartRate)} bpm on average`}</small>}</dt><dd>{last ? sessionText(last, unit) : 'Not yet'}</dd></div>
      {recovery && <div><dt>Heart rate recovery<small>{sinceText(recovery.at, now)}, drop in the first minute after exercise</small></dt><dd>{metricText('heartRateRecovery', recovery.value, unit)}</dd></div>}
    </dl>
    {parts}
  </LiftSheet>;
}
