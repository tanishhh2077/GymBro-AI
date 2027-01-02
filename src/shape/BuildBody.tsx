import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeftIcon } from '@radix-ui/react-icons';
import { useStore } from 'zustand';
import { LiveStatus } from '@/components/LiveStatus';
import { useUnsavedChanges } from '@/components/unsavedChanges';
import type { BodyShape } from '@/body3d/reshape/reshaper';
import { expectTapes } from '@/body3d/reshape/tapes';
import { ageGate, BODY_FIELDS, bodyDays, bodyNumbers, bodySave, measuresFrom, sidesIn, type BodyField, type BodyNumbers } from '@/core/bodyNumbers';
import { unitFor } from '@/core/nextUp';
import type { WeightUnit } from '@/types/workout';
import type { WorkoutStore } from '@/store/useWorkoutStore';
import { WHOLE_BODY, type BodyScene } from '@/lift/bodyScene';
import { BodySlot, useBodyDrawn, useBodyShape } from '@/lift/LiftBody';
import { LiftSheet, Switch } from '@/lift/LiftSheet';
import { NumberEditor } from './NumberEditor';
import { OverTime } from './OverTime';
import { rememberShape, shapeChoices, type ShapeChoices } from './shapeMemory';
import { amountText, FIELD_TEXT, guessText } from './shapeText';
import '@/lift/lift.css';
import './shape.css';

const SCENES = Object.fromEntries(BODY_FIELDS.map(field => [field, { frame: FIELD_TEXT[field].frame, lights: [] }])) as unknown as Record<BodyField, BodyScene>;
/** Body fat needs these taped, not estimated. */
const FAT_NEEDS = { man: ['neck', 'waist'], woman: ['neck', 'waist', 'hips'] } as const;

/** Anything logged today counts, also what is saved while this screen is open. */
const endOfToday = () => new Date().setHours(23, 59, 59, 999);

/** Someone's own shape on the 3D figure, from height, weight and any tape measurements. For people 18 and over (D-093). */
export function BuildBody({ store, scope, figure, onFigure, onBodyLog, onClose }: {
  store: WorkoutStore; /** Whose choices these are. */ scope: string; figure: 'man' | 'woman';
  /** Shows the man or the woman before it is saved; null goes back to the saved one. */ onFigure: (figure: 'man' | 'woman' | null) => void;
  onBodyLog: () => void; onClose: () => void;
}) {
  const state = useStore(store), { data } = state, [now, setNow] = useState(endOfToday), drawn = useBodyDrawn();
  const [choices, setChoices] = useState(() => shapeChoices(scope));
  const [unit, setUnit] = useState<WeightUnit>(() => unitFor(data));
  // What was changed on this screen and not saved yet; null is an older number set aside for the estimate.
  const [changed, setChanged] = useState<Partial<Record<BodyField, number | null>>>({});
  const [editing, setEditing] = useState<BodyField | null>(null), [overTime, setOverTime] = useState(false), [about, setAbout] = useState(false);
  const [notice, setNotice] = useState({ text: '' });
  const heading = useRef<HTMLHeadingElement>(null), from = useRef<BodyField | null>(null), entryId = useRef<string | null>(null);

  const young = ageGate(data.about?.birthYear, now) === 'under', open = choices.ok && !young;
  const numbers = useMemo(() => {
    const out: BodyNumbers = { ...bodyNumbers(data, now) };
    for (const field of BODY_FIELDS) { const value = changed[field]; if (value === null) delete out[field]; else if (value !== undefined) out[field] = value; }
    return out;
  }, [data, now, changed]);
  const days = useMemo(() => open ? bodyDays(data) : [], [data, open]);
  const measures = useMemo(() => measuresFrom(numbers), [numbers]);
  const [past, setPast] = useState<typeof measures>(null);
  const worn = !open || choices.hidden ? null : overTime ? past : measures;
  const [shape, setShape] = useState<BodyShape | null>(null), [known, setKnown] = useState<{ of: typeof measures; figure: string; tapes: BodyShape['tapes'] } | null>(null), [failed, setFailed] = useState(false);
  const told = useCallback((next: BodyShape | null) => { setShape(next); setFailed(!!worn && !next); if (next) setKnown({ of: worn, figure, tapes: next.tapes }); }, [worn, figure]);
  useBodyShape(worn, told, editing || overTime ? .3 : .65);

  const typed = Object.fromEntries(Object.entries(changed).filter(([, value]) => value !== null)) as BodyNumbers;
  const savedFigure = data.about?.figure ?? 'man', dirty = Object.keys(typed).length > 0 || (open && figure !== savedFigure);
  useUnsavedChanges(dirty);
  useLayoutEffect(() => {
    if (editing) { from.current = editing; return; }
    // Back on the list, focus returns to the row that was opened.
    if (from.current) document.querySelector<HTMLElement>(`[data-field="${from.current}"]`)?.focus();
    from.current = null;
  }, [editing]);

  const choose = (next: Partial<ShapeChoices>) => { const all = { ...choices, ...next }; setChoices(all); rememberShape(scope, all); };
  const estimates = useMemo(() => measures && (known?.of === measures && known.figure === figure ? known.tapes : expectTapes(figure === 'woman' ? 'female' : 'male', measures).all), [measures, known, figure]);
  const guess = (field: BodyField) => field === 'height' || field === 'weight' ? undefined : estimates?.[field];
  const writable = state.loaded && !state.busy && !state.needsReload;
  async function save() {
    const { getState } = store, plan = bodySave(getState().data, typed, unit, Date.now());
    setNotice({ text: '' });
    if (plan.about || figure !== savedFigure) {
      const result = await getState().savePersonalDetails({ ...(plan.about ?? getState().data.about), figure });
      if (!result.ok) return;
    }
    if (plan.entry) {
      const { id, input } = plan.entry;
      entryId.current ??= getState().newId();
      const result = id ? await getState().updateBodyEntry(id, getState().data.revision, input) : await getState().addBodyEntry(input, entryId.current);
      if (!result.ok) return;
      entryId.current = null;
    }
    setChanged({}); setNow(endOfToday()); onFigure(null); setNotice({ text: 'Saved.' });
    heading.current?.focus();
  }

  const bar = (onBack: () => void, label: string) => <div className="lift-bar">
    <button type="button" data-app-back className="lift-icon lift-back" aria-label={label} onClick={onBack}><ChevronLeftIcon aria-hidden="true" width="26" height="26" /></button>
    {open && !editing && !overTime && <div className="lift-units" role="group" aria-label="Figure to start from">{(['man', 'woman'] as const).map(value =>
      <button key={value} type="button" className="shape-figure" aria-pressed={figure === value} onClick={() => onFigure(value)}>{value === 'man' ? 'Man' : 'Woman'}</button>)}</div>}
  </div>;
  const title = <h1 ref={heading} tabIndex={-1}>Build your body <span className="shape-beta">Beta</span></h1>;

  if (!open) return <div className="lift-screen" data-screen="shape">
    {bar(onClose, 'Back to Home')}
    <BodySlot scene={WHOLE_BODY} />
    <div className="lift-foot shape-first">
      {title}
      {young ? <p>This is for people 18 and over.</p> : <>
        <p>The figure takes on your shape from your height, weight and any tape measurements. It’s an estimate, so parts of it won’t look like you.</p>
        <p>There’s no score and no ideal to match. If numbers about your body get you down, feel free to skip this. It isn’t medical advice.</p>
        <p>Your measurements stay on this device.</p>
        <button type="button" className="lift-go" onClick={() => choose({ ok: true, hidden: false })}>I’m 18 or over, start</button>
        <button type="button" className="lift-quiet shape-wide" onClick={onClose}>Not for me</button></>}
    </div>
  </div>;

  if (editing) return <div className="lift-screen" data-screen="shape">
    {bar(() => setEditing(null), 'Back to your measurements')}
    <BodySlot scene={SCENES[editing]} />
    <NumberEditor key={editing} field={editing} figure={figure} unit={unit} onUnit={setUnit} value={numbers[editing]} guess={guess(editing)}
      side={editing === 'arm' || editing === 'thigh' || editing === 'calf' ? sidesIn(data.bodyLog ?? [])[editing] : undefined} measures={measures}
      onChange={value => { setNotice({ text: '' }); setChanged(current => ({ ...current, [editing]: value })); }} onDone={() => setEditing(null)} />
  </div>;

  if (overTime && days.length > 1) return <div className="lift-screen" data-screen="shape">
    {bar(() => setOverTime(false), 'Back to your measurements')}
    <BodySlot scene={WHOLE_BODY} />
    <OverTime days={days} unit={unit} onShow={setPast} />
  </div>;

  const missing = FAT_NEEDS[figure].filter(field => numbers[field] === undefined).map(field => FIELD_TEXT[field].label.toLowerCase());
  const line = drawn === false ? 'The 3D figure can’t be drawn on this device. Your numbers can still be saved.' : choices.hidden ? 'This is the standard figure. Your numbers are kept.'
    : failed ? 'The figure could not take your shape just now.' : !measures ? 'Add your height and weight to start.' : 'An estimate. Gray numbers are our guess.';
  return <div className="lift-screen" data-screen="shape">
    {bar(onClose, 'Back to Home')}
    <BodySlot scene={WHOLE_BODY} />
    <div className="lift-foot">
      {title}
      <LiveStatus message={notice.text || line} className="lift-dim shape-line" />
      {shape?.held && worn && <p className="shape-held">The figure doesn’t go any slimmer than this. If you’re losing weight without meaning to, or food and weight are often on your mind, please talk to a doctor or someone you trust.</p>}
      <ul role="list" className="shape-numbers">{BODY_FIELDS.filter(field => measures || field === 'height' || field === 'weight' || numbers[field] !== undefined).map(field => {
        const value = numbers[field], about = guess(field), { label } = FIELD_TEXT[field];
        return <li key={field}><button type="button" data-field={field} onClick={() => setEditing(field)}>
          <span>{label}</span>{value !== undefined ? <b>{amountText(field, value, unit)}</b> : about !== undefined ? <b data-guess><span className="sr-only">about </span>{guessText(field, about, unit)}</b> : <b data-guess>Add</b>}
        </button></li>;
      })}</ul>
      {state.error && <p role="alert" className="lift-problem">{state.error}</p>}
      <button type="button" className="lift-go" disabled={!dirty || !writable} onClick={() => void save()}>Save this body</button>
      <div className="lift-links shape-links">
        {Object.keys(changed).length > 0 && <button type="button" className="lift-quiet" onClick={() => { setChanged({}); setNotice({ text: '' }); }}>Undo</button>}
        {days.length > 1 && <button type="button" className="lift-quiet" onClick={() => { setPast(days.at(-1)!.measures); setOverTime(true); }}>Over time</button>}
        {measures && <button type="button" className="lift-quiet" onClick={() => { setNotice({ text: '' }); choose({ hidden: !choices.hidden }); }}>{choices.hidden ? 'My shape' : 'Standard figure'}</button>}
        <button type="button" className="lift-quiet" onClick={() => setAbout(true)}>How close is it?</button>
      </div>
    </div>
    {about && <LiftSheet title="How close is it?" onClose={() => setAbout(false)} className="shape-about">
      <p>The figure is moved until a tape round it reads your numbers. Anything you leave out is estimated from a US Army survey of about 6,000 men and women.</p>
      <p>A tape can’t see your posture or where you carry muscle and fat, so two people with the same numbers can look different. Very heavy bodies are the roughest guess.</p>
      <p>Man and Woman are two starting shapes. Pick the one closer to yours.</p>
      <p>This is a beta. The same numbers may look a little different after an update.</p>
      <div className="lift-rows">
        <Switch label="Show a body fat estimate" on={choices.fat} onChange={fat => choose({ fat })} />
        {choices.fat && <p className="lift-row" role="status">{missing.length ? `Add your ${missing.join(', ').replace(/, ([^,]*)$/, ' and $1')} first.`
          : shape && worn === measures ? `Roughly ${Math.max(3, Math.round(shape.fat - 4))} to ${Math.round(shape.fat + 4)}%. A tape can miss by more than that.` : 'Show your shape to see it.'}</p>}
        <button type="button" className="lift-row" onClick={onBodyLog}>Change or delete saved numbers<span className="lift-dim">Body log</span></button>
      </div>
    </LiftSheet>}
  </div>;
}
