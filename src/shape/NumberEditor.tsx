import { useId, useLayoutEffect, useRef, useState } from 'react';
import { expectTapes, type Measures } from '@/body3d/reshape/tapes';
import { BODY_LIMITS, fits, shownNumber, storedNumber, type BodyField } from '@/core/bodyNumbers';
import type { WeightUnit } from '@/types/workout';
import { amountText, FIELD_TEXT, guessText, limitText, numberText, unitName } from './shapeText';

const START = { man: { height: 178, weight: 78 }, woman: { height: 165, weight: 62 } };
/** How far one press of − or + goes, in the unit on screen. */
const STEP = { kg: { height: 1, weight: .5, tape: .5 }, lb: { height: .5, weight: 1, tape: .5 } };

/** One number, large, with a slider; the figure follows along. */
export function NumberEditor({ field, figure, unit, onUnit, value, guess, side, measures, onChange, onDone }: {
  field: BodyField; figure: 'man' | 'woman'; unit: WeightUnit; onUnit: (unit: WeightUnit) => void;
  /** In centimetres or kilograms; undefined while it is not known. */ value?: number; guess?: number; /** Which limb the body log follows. */ side?: 'left' | 'right';
  measures: Measures | null; /** null goes back to the estimate. */ onChange: (value: number | null) => void; onDone: () => void;
}) {
  const basic = field === 'height' || field === 'weight', { label, how } = FIELD_TEXT[field], id = useId(), heading = useRef<HTMLHeadingElement>(null);
  const at = value ?? guess ?? (basic ? START[figure][field] : expectTapes(figure === 'woman' ? 'female' : 'male', START[figure]).all[field]);
  const [text, setText] = useState<string | null>(null), [wrong, setWrong] = useState(false);
  // The slider covers what is likely around the first number, and stays put while it is dragged.
  const [[low, high]] = useState(() => basic ? BODY_LIMITS[field] : [Math.max(BODY_LIMITS[field][0], at * .72), Math.min(BODY_LIMITS[field][1], at * 1.35)]);
  useLayoutEffect(() => { heading.current?.focus({ preventScroll: true }); }, []);
  const step = STEP[unit][basic ? field : 'tape'], feet = field === 'height' && unit === 'lb';
  const set = (shown: number) => { const next = storedNumber(field, Math.round(shown / step) * step, unit); setText(null); setWrong(false); if (fits(field, next)) onChange(next); };
  function type(next: string) {
    setText(next);
    const plain = next.trim().replace(',', '.');
    if (!plain) { setWrong(false); if (!basic) onChange(null); return; }
    const stored = /^\d{1,3}(\.\d*)?$/.test(plain) ? storedNumber(field, Number(plain), unit) : NaN, ok = fits(field, stored);
    setWrong(!ok);
    if (ok) onChange(stored);
  }
  // Numbers that rarely go together are more often a slip of the tape than a rare body.
  const odd = (() => {
    if (!measures || basic || value === undefined) return false;
    const { usual, spread } = expectTapes(figure === 'woman' ? 'female' : 'male', { height: measures.height, weight: measures.weight });
    return Math.abs(Math.log(value / usual[field]) / spread[field]) >= 4;
  })();
  const shown = shownNumber(field, at, unit);
  return <div className="lift-foot">
    <h1 ref={heading} tabIndex={-1}>{label}</h1>
    <p id={`${id}-how`} className="lift-dim shape-line">{side ? `${side === 'left' ? 'Left' : 'Right'} side. ` : ''}{how}</p>
    {basic && <div className="lift-units shape-units" role="group" aria-label="Units">{(['kg', 'lb'] as const).map(next => <button key={next} type="button" aria-pressed={unit === next}
      onClick={() => { setText(null); setWrong(false); onUnit(next); }}>{next === 'kg' ? 'kg, cm' : 'lb, ft'}</button>)}</div>}
    <div className="shape-amount">
      <button type="button" aria-label={`Less, ${label.toLowerCase()}`} onClick={() => set(shown - step)}>−</button>
      {feet ? <output data-guess={value === undefined || undefined}>{amountText(field, at, unit)}</output>
        : <label><span className="sr-only">{label}, {unitName(field, unit)}</span><input type="text" inputMode="decimal" autoComplete="off" maxLength={5} value={text ?? (value === undefined ? '' : numberText(field, value, unit))}
          placeholder={String(Math.round(shown))} style={{ width: `${Math.max(2, (text ?? (value === undefined ? String(Math.round(shown)) : numberText(field, value, unit))).length) * .62 + .4}em` }} aria-invalid={wrong || undefined} aria-describedby={`${id}-how ${id}-note`} onChange={event => type(event.target.value)}
          onBlur={() => { if (!wrong) setText(null); }} onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur(); }} /><span aria-hidden="true">{unitName(field, unit)}</span></label>}
      <button type="button" aria-label={`More, ${label.toLowerCase()}`} onClick={() => set(shown + step)}>+</button>
    </div>
    <input type="range" className="shape-range" aria-label={`${label} slider`} min={low} max={high} step="any" value={Math.min(high, Math.max(low, at))}
      aria-valuetext={value === undefined ? `about ${guessText(field, at, unit)}` : amountText(field, value, unit)} style={{ '--at': `${(Math.min(high, Math.max(low, at)) - low) / (high - low) * 100}%` } as React.CSSProperties}
      onKeyDown={event => { const by = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1 }[event.key]; if (by) { event.preventDefault(); set(shown + by * step); } }}
      onChange={event => set(shownNumber(field, Number(event.target.value), unit))} />
    <p id={`${id}-note`} role="status" className={wrong ? 'lift-problem shape-note' : 'lift-dim shape-note'}>{wrong ? limitText(field, unit)
      : odd ? 'That’s further from our estimate than usual, so it’s worth measuring once more. If it’s right, carry on.' : value === undefined && !basic ? 'Our estimate. Change it to your own number.' : ''}</p>
    <button type="button" className="lift-go" disabled={wrong} onClick={onDone}>Done</button>
    {!basic && <button type="button" className="lift-quiet shape-wide" disabled={value === undefined} onClick={() => { setText(null); setWrong(false); onChange(null); }}>Use the estimate</button>}
  </div>;
}
