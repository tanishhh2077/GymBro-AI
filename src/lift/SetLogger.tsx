import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { ChevronUpIcon } from '@radix-ui/react-icons';
import type { Workout, WorkoutExercise, WorkoutSet } from '@/types/workout';
import type { WorkoutStore } from '@/store/useWorkoutStore';
import type { ExerciseRestSettings } from '@/store/useExerciseRest';
import { isFull, weightStep } from '@/core/liftPlan';
import { plainNumber } from '@/core/weightDisplay';
import type { Entry } from './liftPlace';
import { SetMore } from './SetMore';
import { loggedText, signedNumber } from './liftText';
import { BodySlot } from './LiftBody';

const WEIGHT = /^[-−+]?\d+(?:[.,]\d+)?$/;
const readWeight = (text: string) => WEIGHT.test(text.trim()) ? Number(text.trim().replace('−', '-').replace(',', '.')) : NaN;
const readAmount = (text: string) => /^\d+$/.test(text.trim()) ? Number(text) : NaN;

/** One set at a time: the weight and reps filled in, and one button that saves them. */
export function SetLogger({ store, workout, exercise, set, previous, entry, onEntry, disabled, restSettings, onSave, onList, onAnother, heading }: {
  store: WorkoutStore; workout: Workout; exercise: WorkoutExercise; /** A logged set being corrected. */ set?: WorkoutSet;
  previous: readonly WorkoutSet[]; entry: Entry; onEntry: (entry: Entry) => void; disabled: boolean; restSettings: ExerciseRestSettings;
  onSave: (weight: number, amount: number) => void; onList: () => void; onAnother: () => void; heading: RefObject<HTMLHeadingElement>;
}) {
  const [open, setOpen] = useState<'weight' | 'amount' | null>(null);
  const [problem, setProblem] = useState('');
  const { unit } = workout, timed = exercise.timed === true, bodyweight = exercise.bodyweight === true;
  const weight = readWeight(entry.weight), amount = readAmount(entry.amount), warm = entry.kind === 'warmup';
  const regular = exercise.sets.filter(item => item.kind !== 'warmup');
  const at = set ? regular.indexOf(set) : regular.length, total = exercise.targetSets;
  const showWeight = !bodyweight || weight !== 0 || open === 'weight';
  const change = (next: Partial<Entry>) => { setProblem(''); onEntry({ ...entry, ...next }); };
  function step(field: 'weight' | 'amount', by: 1 | -1) {
    if (field === 'amount') { const size = timed ? 5 : 1; change({ amount: String(Math.max(1, (Number.isFinite(amount) ? amount : 0) + by * size)) }); return; }
    const next = (Number.isFinite(weight) ? weight : 0) + by * weightStep(unit);
    change({ weight: plainNumber(bodyweight ? next : Math.max(0, next)) });
  }
  function save() {
    if (!Number.isFinite(weight) || (!bodyweight && weight < 0)) { setOpen('weight'); setProblem(`Type the weight as a number, such as ${unit === 'kg' ? '62.5' : '135'}.`); return; }
    if (!Number.isFinite(amount) || amount < 1) { setOpen('amount'); setProblem(`Type the ${timed ? 'seconds' : 'reps'} as a whole number, 1 or more.`); return; }
    onSave(weight, amount);
  }
  const before = previous[Math.min(Math.max(at, 0), previous.length - 1)];
  const hint = problem || (before ? `Last time ${loggedText(exercise, before, unit)}` : set || exercise.sets.length ? '' : bodyweight ? 'First time here' : 'First time, so start light');
  const long = (showWeight ? entry.weight.length : 0) + entry.amount.length > 5;
  const place = warm ? 'Warm-up set' : total === undefined ? `Set ${at + 1}` : at >= total ? `Extra set ${at - total + 1}` : `Set ${at + 1} of ${total}`;
  return <>
    <BodySlot />
    <div className="lift-foot">
      <h1 ref={heading} tabIndex={-1}>{exercise.name}</h1>
      <div className="lift-place"><span>{place}{entry.rpe ? `, effort ${entry.rpe}` : ''}{exercise.superset !== undefined ? ', superset' : ''}</span>
        <SetMore store={store} workout={workout} exercise={exercise} set={set} entry={entry} onChange={change} weight={weight}
          previous={previous} disabled={disabled} restSettings={restSettings} onList={onList} /></div>
      <fieldset disabled={disabled}>
        <div className={`lift-numbers${long ? ' is-long' : ''}`} data-open={open ?? undefined}>
          {showWeight ? <button type="button" aria-expanded={open === 'weight'} aria-label={`Weight, ${signedNumber(weight || 0)} ${unit}. Change`} data-on={open === 'weight'} onClick={() => setOpen(open === 'weight' ? null : 'weight')}>
            <span>{Number.isFinite(weight) ? signedNumber(weight) : '–'}</span> <small>{unit}</small></button> : null}
          <button type="button" aria-expanded={open === 'amount'} aria-label={`${timed ? 'Seconds' : 'Reps'}, ${amount || 0}. Change`} data-on={open === 'amount'} onClick={() => setOpen(open === 'amount' ? null : 'amount')}>
            <span>{Number.isFinite(amount) ? amount : '–'}</span> <small>{timed ? 'sec' : amount === 1 ? 'rep' : 'reps'}</small></button>
        </div>
        <div className="lift-adjust">
          {open ? <div className="lift-adjust-row">
            <HoldButton label={open === 'weight' ? 'Less weight' : timed ? 'Less time' : 'Fewer reps'} onStep={() => step(open, -1)}>−</HoldButton>
            <input key={open} className="lift-field" type="text" inputMode={open === 'weight' ? (bodyweight ? 'text' : 'decimal') : 'numeric'} autoComplete="off" maxLength={9} enterKeyHint="done"
              aria-label={open === 'weight' ? `Weight in ${unit}` : timed ? 'Seconds' : 'Reps'} aria-invalid={!!problem} value={entry[open]}
              onFocus={event => event.target.select()} onChange={event => change({ [open]: event.target.value })}
              onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); event.currentTarget.blur(); } }} />
            <HoldButton label={open === 'weight' ? 'More weight' : timed ? 'More time' : 'More reps'} onStep={() => step(open, 1)}>+</HoldButton>
          </div> : null}
          <p role={problem ? 'alert' : undefined} className={problem ? 'lift-problem' : 'lift-dim'}>{open && !problem ? '' : hint}</p>
        </div>
        {total !== undefined && <div className="lift-segments" aria-hidden="true">{Array.from({ length: Math.max(total, regular.length) }, (_, i) => <i key={i} data-is={i === at && !warm ? 'now' : i < regular.length ? 'done' : undefined} />)}</div>}
        <button type="button" className="lift-go lift-done" onClick={save}>{set ? 'Save change' : 'Done'}</button>
      </fieldset>
      <div className="lift-links">
        <button type="button" className="lift-quiet" onClick={onList}><ChevronUpIcon aria-hidden="true" width="20" height="20" />All exercises</button>
        {set && isFull(exercise) && <button type="button" className="lift-quiet" disabled={disabled} onClick={onAnother}>Add a set</button>}
      </div>
    </div>
  </>;
}

/** Steps once on a tap, and keeps stepping while held. */
function HoldButton({ label, onStep, children }: { label: string; onStep: () => void; children: string }) {
  const latest = useRef(onStep), timer = useRef(0), held = useRef(false);
  useLayoutEffect(() => { latest.current = onStep; });
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const repeat = () => { held.current = true; latest.current(); timer.current = window.setTimeout(repeat, 110); };
  const stop = () => window.clearTimeout(timer.current);
  return <button type="button" aria-label={label} onClick={() => { if (!held.current) onStep(); held.current = false; }}
    onPointerDown={() => { held.current = false; stop(); timer.current = window.setTimeout(repeat, 420); }}
    onPointerUp={stop} onPointerLeave={stop} onPointerCancel={stop} onContextMenu={event => event.preventDefault()}>{children}</button>;
}
