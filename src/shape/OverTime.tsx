import { useLayoutEffect, useRef, useState } from 'react';
import type { Measures } from '@/body3d/reshape/tapes';
import { BODY_FIELDS, type bodyDays } from '@/core/bodyNumbers';
import type { WeightUnit } from '@/types/workout';
import { amountText, dayText, FIELD_TEXT, sinceStart } from './shapeText';

/** The saved bodies by date. It shows what changed without saying whether that is good. */
export function OverTime({ days, unit, onShow }: { days: ReturnType<typeof bodyDays>; unit: WeightUnit; onShow: (measures: Measures) => void }) {
  const [at, setAt] = useState(days.length - 1), heading = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => { heading.current?.focus({ preventScroll: true }); }, []);
  const first = days[0], day = days[Math.min(at, days.length - 1)];
  const rows = BODY_FIELDS.filter(field => field !== 'height' && first.numbers[field] !== undefined && day.numbers[field] !== undefined);
  return <div className="lift-foot">
    <h1 ref={heading} tabIndex={-1}>{dayText(day.date)}</h1>
    <p className="lift-dim shape-line">{sinceStart(first.date, day.date)}</p>
    <input type="range" className="shape-range" aria-label="Date" min={0} max={days.length - 1} step={1} value={at} aria-valuetext={dayText(day.date)}
      style={{ '--at': `${at / (days.length - 1) * 100}%` } as React.CSSProperties} onChange={event => { const next = Number(event.target.value); setAt(next); onShow(days[next].measures); }} />
    <table className="shape-changes"><thead><tr><th scope="col"><span className="sr-only">Measurement</span></th><th scope="col">First</th><th scope="col">This day</th></tr></thead>
      <tbody>{rows.map(field => <tr key={field}><th scope="row">{FIELD_TEXT[field].label}</th><td>{amountText(field, first.numbers[field]!, unit)}</td><td>{amountText(field, day.numbers[field]!, unit)}</td></tr>)}</tbody></table>
  </div>;
}
