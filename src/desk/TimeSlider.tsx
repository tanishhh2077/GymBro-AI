import { useEffect, useRef, useState } from 'react';
import { PauseIcon, PlayIcon } from '@radix-ui/react-icons';
import { GROUP_NAMES } from '@/core/liftPlan';
import type { TrainingYear } from '@/core/trainingYear';
import type { MuscleGroup } from '@/types/training';
import { count, longDate } from './deskText';
import { monthMarks } from './WeekChart';

const STEP = 210;

/** One bar for each week. Moving along them moves the body and every chart. */
export function TimeSlider({ year, group, week, onWeek }: { year: TrainingYear; group: MuscleGroup | null; week: number; onWeek: (week: number) => void }) {
  const { weeks } = year, last = weeks.length - 1, [playing, setPlaying] = useState(false), move = useRef(onWeek);
  useEffect(() => { move.current = onWeek; });
  useEffect(() => {
    if (!playing) return;
    const timer = window.setTimeout(() => { if (week >= last) setPlaying(false); else move.current(week + 1); }, STEP);
    return () => window.clearTimeout(timer);
  }, [playing, week, last]);
  const values = weeks.map(item => group ? item.sets[group] : item.daysTrained), most = Math.max(1, ...values), value = values[week];
  const amount = value ? count(value, group ? 'set' : 'day') : group ? 'No sets' : 'No workouts';
  const now = `${amount}${week === last ? ' this week' : `, week of ${longDate(weeks[week].start)}`}`;
  return <div className="desk-time">
    <button type="button" className="desk-play" aria-label={playing ? 'Pause' : 'Play through the weeks'} onClick={() => { if (!playing && week === last) onWeek(0); setPlaying(!playing); }}>
      {playing ? <PauseIcon aria-hidden="true" width="22" height="22" /> : <PlayIcon aria-hidden="true" width="22" height="22" />}</button>
    <div className={`desk-weeks${group ? ' is-red' : ''}`} style={{ '--weeks': weeks.length } as React.CSSProperties}>
      <p><span>{group ? `${GROUP_NAMES[group]}, sets each week` : 'Days trained each week'}</span><b>{now}</b></p>
      <div className="desk-track">
        <div className="desk-bars" aria-hidden="true">{values.map((n, i) => <i key={weeks[i].start} className={i === week ? 'is-now' : i < week ? 'is-past' : ''} style={{ height: `${n / most * 100}%` }} />)}</div>
        <input type="range" min={0} max={last} step={1} value={week} aria-label="Week" aria-valuetext={now} onPointerDown={() => setPlaying(false)} onChange={event => { setPlaying(false); onWeek(Number(event.target.value)); }} />
        <i className="desk-knob" aria-hidden="true" style={{ left: `${(week + .5) / weeks.length * 100}%` }} />
      </div>
      <div className="desk-months" aria-hidden="true">{monthMarks(year).map(mark => <span key={mark.week} style={{ left: `${mark.week / weeks.length * 100}%` }}>{mark.name}</span>)}</div>
    </div>
  </div>;
}
