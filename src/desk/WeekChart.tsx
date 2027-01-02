import { useEffect, useId, useRef, useState, type PointerEvent } from 'react';
import type { TrainingYear, YearLift } from '@/core/trainingYear';
import { chartScale } from '@/home/chartScale';
import { measured } from '@/home/homeText';
import { longDate } from './deskText';

function useSize() {
  const box = useRef<HTMLDivElement>(null), [size, setSize] = useState({ w: 600, h: 240 });
  useEffect(() => {
    if (!box.current || typeof ResizeObserver !== 'function') return;
    const watch = new ResizeObserver(([{ contentRect }]) => { if (contentRect.width && contentRect.height) setSize({ w: contentRect.width, h: contentRect.height }); });
    watch.observe(box.current);
    return () => watch.disconnect();
  }, []);
  return [box, size] as const;
}
/** A line through the weeks that have a value. */
function line(values: YearLift['values'], from: number, to: number, x: (week: number) => number, y: (value: number) => number) {
  return values.flatMap((value, week) => value === undefined || week < from || week > to ? [] : [`${x(week).toFixed(1)},${y(value).toFixed(1)}`]).join(' ');
}

/** A row's small line: bright up to the chosen week, faint after it. */
export function Spark({ lift: { values }, week }: { lift: YearLift; week: number }) {
  const [box, { w, h }] = useSize(), known = values.filter(value => value !== undefined), low = Math.min(...known), high = Math.max(...known);
  const x = (at: number) => 6 + at * (w - 12) / (values.length - 1), y = (value: number) => high === low ? h / 2 : h - 8 - (value - low) / (high - low) * (h - 16);
  const value = values[week];
  return <div ref={box} className="desk-spark" aria-hidden="true"><svg viewBox={`0 0 ${w} ${h}`}>
    <polyline className="is-later" points={line(values, week, values.length, x, y)} /><polyline points={line(values, 0, week, x, y)} />
    <line x1={x(week)} x2={x(week)} y1="0" y2={h} />{value !== undefined && <circle cx={x(week)} cy={y(value)} r="5" />}</svg></div>;
}

/** One lift over the whole time. Pointing reads a week, and pressing moves the whole screen there. */
export function WeekChart({ lift, year, week, onWeek }: { lift: YearLift; year: TrainingYear; week: number; onWeek: (week: number) => void }) {
  const [box, { w, h }] = useSize(), wash = useId(), [peek, setPeek] = useState<number | null>(null);
  const { values, measure, name, first } = lift, last = values.length - 1, scale = chartScale(values.filter(value => value !== undefined));
  const left = 48, right = 10, top = 16, bottom = 28;
  const x = (at: number) => left + at * (w - left - right) / last, y = (value: number) => top + (scale.high - value) / (scale.high - scale.low) * (h - top - bottom);
  const at = (event: PointerEvent) => Math.min(last, Math.max(0, Math.round((event.clientX - event.currentTarget.getBoundingClientRect().left - left) / (w - left - right) * last)));
  const value = values[week], peeked = peek === null ? undefined : values[peek], past = line(values, 0, week, x, y);
  return <div ref={box} className="desk-chart" onPointerDown={event => { if (event.button) return; event.currentTarget.setPointerCapture(event.pointerId); setPeek(null); onWeek(at(event)); }}
    onPointerMove={event => { if (event.buttons & 1) onWeek(at(event)); else setPeek(at(event)); }} onPointerLeave={() => setPeek(null)}>
    <svg viewBox={`0 0 ${w} ${h}`} role="img" aria-label={`${name}, from ${measured(values[first]!, measure)} to ${measured(values[last]!, measure)}`}>
      <defs><linearGradient id={wash} x1="0" y1="0" x2="0" y2="1"><stop stopColor="#f1ece2" stopOpacity=".16" /><stop offset="1" stopColor="#f1ece2" stopOpacity="0" /></linearGradient></defs>
      {scale.ticks.map(tick => <g key={tick}><line className="desk-grid" x1={left} x2={w - right} y1={y(tick)} y2={y(tick)} /><text x="0" y={y(tick) + 4.5}>{tick}</text></g>)}
      {monthMarks(year).map(({ week: start, name: month }) => <text key={start} x={x(start)} y={h - 6}>{month}</text>)}
      {week > first && <polygon fill={`url(#${wash})`} points={`${x(first)},${h - bottom} ${past} ${x(week)},${h - bottom}`} />}
      <polyline className="is-later" points={line(values, week, last, x, y)} /><polyline points={past} />
      <line className="desk-now" x1={x(week)} x2={x(week)} y1={top - 8} y2={h - bottom} />
      {value !== undefined && <circle cx={x(week)} cy={y(value)} r="6" />}
      {peek !== null && peeked !== undefined && <circle className="desk-peek" cx={x(peek)} cy={y(peeked)} r="5" />}
    </svg>
    {peek !== null && peeked !== undefined && peek !== week && <p className="desk-tip" style={{ left: Math.max(90, Math.min(w - 90, x(peek))) }} aria-hidden="true"><b>{measured(peeked, measure)}</b> {longDate(year.weeks[peek].start)}</p>}
  </div>;
}

/** The first week that starts in each month, leaving out a name that would touch the next. */
// eslint-disable-next-line react-refresh/only-export-components
export function monthMarks({ weeks }: TrainingYear): { week: number; name: string }[] {
  const marks = weeks.flatMap(({ start }, week) => {
    const date = new Date(start), before = week ? new Date(weeks[week - 1].start) : null;
    return before && before.getMonth() === date.getMonth() ? [] : [{ week, name: date.toLocaleDateString(undefined, { month: 'short' }) }];
  });
  return marks.filter((mark, i) => i > 0 || (marks[1]?.week ?? 9) - mark.week >= Math.max(2, weeks.length / 20));
}
