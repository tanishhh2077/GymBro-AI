import { useId, useRef, useState, type FormEvent, type RefObject } from 'react';
import type { PersonalDetails } from '@/types/training';
import type { WeightUnit } from '@/types/workout';
import { usualUnit } from '@/core/trainingPlan';
import { fieldsFrom, readAbout, switchUnits, type AboutField } from './aboutFields';

/** Name, size and figure. Every field may stay empty. */
export function AboutForm({ about, figure, onFigure, heading, action, busy, onDone }: {
  about: PersonalDetails; figure: 'man' | 'woman'; onFigure: (figure: 'man' | 'woman') => void;
  heading: RefObject<HTMLHeadingElement>; action: string; busy: boolean; onDone: (about: Partial<PersonalDetails>) => void;
}) {
  const [unit, setUnit] = useState<WeightUnit>(() => about.unit ?? (about.lengthUnit ? about.lengthUnit === 'cm' ? 'kg' : 'lb' : usualUnit()));
  const [fields, setFields] = useState(() => fieldsFrom(about, unit));
  const [problem, setProblem] = useState<{ field: AboutField; text: string } | undefined>();
  const id = useId(), form = useRef<HTMLFormElement>(null);
  function done(event: FormEvent) {
    event.preventDefault();
    const read = readAbout(fields, unit, new Date().getFullYear());
    setProblem(read.problem);
    if (read.problem) { form.current?.querySelector<HTMLInputElement>(`[name="${read.problem.field}"]`)?.focus(); return; }
    const { name, height, lengthUnit, weight, unit: saved, birthYear } = read.details;
    onDone({ name, height, lengthUnit, weight, unit: saved, birthYear, figure });
  }
  const input = (field: AboutField, label: string, extra: { words?: boolean; end?: string; max: number }) => <div className="welcome-box">
    <input id={`${id}-${field}`} name={field} aria-label={label} type="text" inputMode={extra.words ? 'text' : field === 'born' ? 'numeric' : 'decimal'} autoComplete={extra.words ? 'given-name' : 'off'}
      autoCapitalize={extra.words ? 'words' : 'none'} maxLength={extra.max} className="lift-field" value={fields[field]} disabled={busy}
      aria-invalid={problem?.field === field || undefined} aria-describedby={problem?.field === field ? `${id}-problem` : undefined}
      onChange={event => { const { value } = event.target; setFields(now => ({ ...now, [field]: value })); setProblem(undefined); }} />
    {extra.end && <span aria-hidden="true">{extra.end}</span>}</div>;
  const metric = unit === 'kg';
  return <form ref={form} noValidate onSubmit={done}>
    <h1 ref={heading} tabIndex={-1}>About you</h1>
    <p className="welcome-note">All optional. This stays on this device.</p>
    <div className="welcome-fields">
      <div><label htmlFor={`${id}-name`}>Name</label>{input('name', 'Name', { words: true, max: 40 })}</div>
      <div className="welcome-row">
        <span id={`${id}-units`}>Units</span>
        <div className="lift-units" role="group" aria-labelledby={`${id}-units`}>{(['kg', 'lb'] as const).map(value => <button key={value} type="button" aria-pressed={unit === value} disabled={busy}
          onClick={() => { if (value === unit) return; setFields(switchUnits(fields, value)); setUnit(value); setProblem(undefined); }}>{value === 'kg' ? 'kg, cm' : 'lb, ft'}</button>)}</div>
      </div>
      <div className="welcome-sizes">
        <div><span className="welcome-label">Height</span>{metric ? input('height', 'Height, cm', { end: 'cm', max: 5 })
          : <div className="welcome-pair">{input('feet', 'Height, feet', { end: 'ft', max: 1 })}{input('inches', 'Height, inches', { end: 'in', max: 4 })}</div>}</div>
        <div><span className="welcome-label">Weight</span>{input('weight', `Weight, ${unit}`, { end: unit, max: 5 })}</div>
        <div><span className="welcome-label">Born in</span>{input('born', 'Year you were born', { max: 4 })}</div>
      </div>
      <div className="welcome-row">
        <span id={`${id}-figure`}>Figure</span>
        <div className="lift-units" role="group" aria-labelledby={`${id}-figure`}>{(['man', 'woman'] as const).map(value =>
          <button key={value} type="button" aria-pressed={figure === value} disabled={busy} onClick={() => onFigure(value)}>{value === 'man' ? 'Man' : 'Woman'}</button>)}</div>
      </div>
    </div>
    <p id={`${id}-problem`} role="alert" className="lift-problem">{problem?.text}</p>
    <button type="submit" className="lift-go" disabled={busy}>{action}</button>
  </form>;
}
