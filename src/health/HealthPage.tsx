import { useMemo } from 'react';
import { ChevronDownIcon, ChevronLeftIcon } from '@radix-ui/react-icons';
import { useStore } from 'zustand';
import { LiveStatus } from '@/components/LiveStatus';
import { cardioSessions, hasHealthRecords, HEALTH_METRICS, METRIC_NAMES, mindfulMinutesToday, nights, type HealthGroup, type HealthReading } from '@/core/health';
import { APP_NAME } from '@/core/names';
import { sinceText } from '@/home/homeText';
import { useNow } from '@/home/useNow';
import type { BodyScene } from '@/lift/bodyScene';
import { BodySlot } from '@/lift/LiftBody';
import type { HealthProblem, HealthStore } from '@/store/healthStore';
import type { WeightUnit } from '@/types/workout';
import { lengthText, metricText, sessionText } from './healthText';
import '@/lift/lift.css';
import './health.css';

const INSIDE: BodyScene = { frame: 'chest', lights: [], organs: ['heart', 'brain'] };
const READS = [
  ['Sleep and mind', 'Sleep and its stages, breathing rate, wrist temperature, mindful minutes, time in daylight'],
  ['Heart', 'Resting, walking and workout heart rate, variability, recovery, cardio fitness, blood oxygen'],
  ['Movement', 'Workouts, steps, distance, exercise minutes, active energy'],
  ['Food', 'Energy, protein, carbs, fat, water'],
  ['Body', 'Weight, body fat'],
] as const;
const GROUPS: readonly (readonly [HealthGroup, string])[] = [['sleep', 'Sleep and mind'], ['heart', 'Heart'], ['movement', 'Movement'], ['food', 'Food'], ['body', 'Body']];
const PROBLEMS: Record<HealthProblem, string> = {
  signed: `This copy of ${APP_NAME} can’t use Apple Health, because it was installed without that permission. Install a copy that has it, then connect again.`,
  locked: 'Apple Health is closed while the iPhone is locked. Unlock it and come back to this screen.',
  failed: 'Apple Health could not be read just now. Try again in a moment.',
};
/** iOS never says whether reading was allowed, so this is the one honest hint. */
const WHERE = `To choose what ${APP_NAME} can see, open the Health app, tap your picture, then Apps, then ${APP_NAME}.`;

interface Row { readonly label: string; readonly value: string; readonly when: string }
function rowsOf(reading: HealthReading, group: HealthGroup, now: number, unit: WeightUnit): Row[] {
  const rows: Row[] = [];
  if (group === 'sleep') {
    const night = nights(reading).at(-1), mindful = mindfulMinutesToday(reading, now);
    if (night) rows.push({ label: night.asleep === undefined ? 'Time in bed' : 'Sleep', value: lengthText(night.asleep ?? night.inBed!), when: sinceText(night.at, now) });
    if (mindful !== undefined) rows.push({ label: 'Mindful minutes', value: `${mindful} min`, when: 'Today' });
  }
  const [session] = group === 'movement' ? cardioSessions(reading) : [];
  if (session) rows.push({ label: 'Last cardio', value: sessionText(session, unit), when: sinceText(session.start, now) });
  for (const name of METRIC_NAMES) {
    const latest = HEALTH_METRICS[name].group === group && reading.daily[name]?.at(-1);
    if (latest) rows.push({ label: HEALTH_METRICS[name].label, value: metricText(name, latest.value, unit), when: sinceText(latest.at, now) });
  }
  return rows;
}

/** Apple Health: what it is for and the button to connect it, then the latest of everything it brings. */
export function HealthPage({ store, unit, onClose }: { store: HealthStore; unit: WeightUnit; onClose: () => void }) {
  const now = useNow(), { on, busy, reading, problem, connect, refresh, disconnect } = useStore(store);
  const groups = useMemo(() => reading ? GROUPS.map(([group, name]) => ({ name, rows: rowsOf(reading, group, now, unit) })).filter(({ rows }) => rows.length) : [], [reading, now, unit]);
  const empty = !!reading && !hasHealthRecords(reading);
  return <div className="lift-screen health-screen" data-screen="health">
    <div className="lift-bar"><button type="button" data-app-back className="lift-icon lift-back" aria-label="Back to Home" onClick={onClose}><ChevronLeftIcon aria-hidden="true" width="26" height="26" /></button></div>
    <BodySlot scene={INSIDE} />
    <div className="lift-foot">
      <h1 tabIndex={-1}>Apple Health</h1>
      {!on && <>
        <p>See your sleep, heart, cardio, food and weight next to your training. Apps such as Strava and your food tracker join in if they save to Apple Health.</p>
        <details className="health-reads"><summary>What {APP_NAME} reads<ChevronDownIcon aria-hidden="true" width="20" height="20" /></summary>
          <ul role="list">{READS.map(([name, what]) => <li key={name}><b>{name}</b>{what}</li>)}</ul></details>
        <p className="lift-dim">Your records stay on this iPhone. {APP_NAME} reads them while it is open, and never saves, uploads or changes them.</p>
      </>}
      {on && groups.length > 0 && <p className="lift-dim">These are your devices’ and apps’ own numbers, not a medical check. If one worries you, ask a doctor.</p>}
      <LiveStatus message={problem ? PROBLEMS[problem] : busy && on ? 'Reading Apple Health…' : reading?.failed.length ? 'Some records could not be read just now. Try again in a moment.' : empty ? `Nothing to show yet. ${WHERE}` : ''} className={problem ? 'lift-problem' : 'lift-dim'} />
      {!on && <button type="button" className="lift-go" disabled={busy} onClick={() => void connect()}>{busy ? 'Connecting…' : 'Connect Apple Health'}</button>}
      {on && (problem || !!reading?.failed.length) && <button type="button" className="lift-go" disabled={busy} onClick={() => void refresh()}>Try again</button>}
      {on && groups.map(({ name, rows }) => <section key={name} aria-label={name}><h2>{name}</h2>
        <dl className="health-list">{rows.map(({ label, value, when }) => <div key={label}><dt>{label}<small>{when}</small></dt><dd>{value}</dd></div>)}</dl></section>)}
      {on && <>
        {groups.length > 0 && <p className="lift-dim health-where">{WHERE}</p>}
        <button type="button" className="lift-second health-off" onClick={disconnect}>Stop using Apple Health</button>
      </>}
    </div>
  </div>;
}
