import { useId, useLayoutEffect, useRef, useState } from 'react';
import type { WeightUnit } from '@/types/workout';
import type { AddResult, WorkoutStore } from '@/store/useWorkoutStore';
import { suggestWarmupRamp } from '@/core/warmupRamp';
import { WorkoutError } from '@/core/workouts';
import { plainNumber } from '@/core/weightDisplay';
import { useUnsavedChanges } from './unsavedChanges';
import { DROPPED_TEXT, useDroppedInput } from './useDroppedInput';
import { REPS_DROPPED_TEXT } from './repsDroppedText';
import { useAfterReload, useClearRefusalOnReload } from './useClearRefusalOnReload';

const inputClass = 'mt-1 w-full min-w-0 rounded-lg border border-white/15 bg-ink-900 px-3 py-2 text-base text-white';
// `id` is the set ID this row's save uses, so retrying a row whose unconfirmed save landed adds nothing.
interface Row { readonly key: number; readonly id: string; readonly reps: string; readonly weight: string }

/**
 * Optional helper that proposes an editable ramp of lighter sets before the working weight. The numbers are only
 * a starting point; each row can be changed or removed, and nothing is saved until "Add these warm-up sets".
 */
export function WarmupSuggestion({ name, unit, prefill, disabled, store, addWarmup }: {
  name: string; unit: WeightUnit; prefill?: number; disabled?: boolean;
  /** Draws each row's set ID, and withdraws a refusal once saved workouts reload. */
  store: WorkoutStore;
  addWarmup: (reps: number, weight: number, id: string) => Promise<AddResult>;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [working, setWorking] = useState('');
  const [rows, setRows] = useState<readonly Row[]>([]);
  const [message, setMessage] = useState('');
  const refused = useClearRefusalOnReload(store, text => setMessage(current => current === text ? '' : current));
  const [status, setStatus] = useState('');
  const [adding, setAdding] = useState(false);
  const [counter, setCounter] = useState(0);
  // The row whose add failed may have landed. When a reload succeeds and shows it, drop it from the panel and say so,
  // so Add these warm-up sets adds only the rows still missing. If it is not there, the row stays under its ID.
  const pendingRow = useRef<string | null>(null);
  useAfterReload(store, next => {
    const pending = pendingRow.current;
    pendingRow.current = null;
    if (pending === null || !next.data.active?.exercises.some(e => e.sets.some(set => set.id === pending))) return;
    const left = rows.filter(row => row.id !== pending);
    setRows(left); setStatus('The unconfirmed warm-up set was saved.');
    if (!left.length) { setWorking(''); setOpen(false); }
  });
  const dropped = useDroppedInput();
  const droppedAny = dropped.flagged('working') || rows.some(row => dropped.flagged(`weight-${row.key}`));
  // A dropped comma or space turns a rep range "8,12" into 812 reps, which passes the limit, so reps are watched too.
  const droppedReps = rows.some(row => dropped.flagged(`reps-${row.key}`));
  useUnsavedChanges(open && rows.length > 0);
  // Adding disables its button, which drops focus to the page, and success closes the panel with it. Focus the
  // toggle beside the result, or Add these warm-up sets again when rows are left after a failure.
  const toggleButton = useRef<HTMLButtonElement>(null);
  const addButton = useRef<HTMLButtonElement>(null);
  const added = useRef(false);
  useLayoutEffect(() => {
    if (adding || !added.current) return;
    added.current = false;
    if (document.activeElement && document.activeElement !== document.body) return;
    (addButton.current ?? toggleButton.current)?.focus();
  }, [adding]);
  // Remove takes the pressed button away with its row, which drops focus to the page. Focus the row now in that
  // place (or the one before it), or Build suggestion once no row is left, as removing a routine exercise does.
  const buildButton = useRef<HTMLButtonElement>(null);
  const focusAfterRemove = useRef<{ key?: number } | null>(null);
  useLayoutEffect(() => {
    const next = focusAfterRemove.current;
    if (!next) return;
    focusAfterRemove.current = null;
    (next.key === undefined ? buildButton.current : document.getElementById(`${id}-reps-${next.key}`))?.focus();
  }, [rows, id]);
  function remove(key: number) {
    const at = rows.findIndex(row => row.key === key);
    focusAfterRemove.current = { key: (rows[at + 1] ?? rows[at - 1])?.key };
    setRows(current => current.filter(item => item.key !== key));
  }

  function build(text: string, typed = true) {
    setStatus(''); setMessage('');
    if (typed && dropped.blocked('working')) return;
    try {
      const steps = suggestWarmupRamp(text.trim() ? Number(text) : NaN, unit);
      setRows(steps.map((step, index) => ({ key: counter + index, id: store.getState().newId(), reps: String(step.reps), weight: plainNumber(step.weight) })));
      setCounter(counter + steps.length);
      if (!steps.length) setMessage('This working weight is too light for a ramp. Log the set directly.');
    } catch (error) {
      setRows([]); setMessage(error instanceof WorkoutError ? error.message : 'Enter a working weight above 0.');
    }
  }
  function toggle() {
    if (open) { setOpen(false); return; }
    setOpen(true); setStatus('');
    // Closing only hides the panel, as it does when Exercise settings collapses; the previous workout fills it only
    // while nothing typed or built is waiting there. Rebuild suggestion is the explicit way to start again.
    if (prefill !== undefined && !rows.length && !working.trim()) {
      const text = plainNumber(prefill);
      setWorking(text); dropped.clear('working'); build(text, false);
    }
  }
  function change(key: number, field: 'reps' | 'weight', value: string) {
    setRows(current => current.map(row => row.key === key ? { ...row, [field]: value } : row));
  }
  async function add() {
    // The alert beside the fields already says what to fix.
    if (dropped.blocked('working') || rows.some(row => dropped.blocked(`weight-${row.key}`) || dropped.blocked(`reps-${row.key}`))) return;
    added.current = true; setAdding(true); setMessage(''); setStatus('');
    let done = 0;
    for (const row of rows) {
      const result = await addWarmup(row.reps.trim() ? Number(row.reps) : NaN, row.weight.trim() ? Number(row.weight) : NaN, row.id);
      if (!result.ok) {
        // The failed row follows the ID its save was written under, which may have landed (see AddResult).
        setMessage(refused(result.message));
        pendingRow.current = result.id ?? row.id;
        setRows(current => current.slice(done).map((left, at) => at === 0 && result.id ? { ...left, id: result.id } : left));
        if (done) setStatus(`Added ${done} warm-up ${done === 1 ? 'set' : 'sets'} before the problem.`);
        setAdding(false); return;
      }
      done++;
    }
    // A logged ramp is finished: the next opening starts afresh, from the previous workout when there is one.
    setRows([]); setWorking(''); setOpen(false); setStatus(`Added ${done} warm-up ${done === 1 ? 'set' : 'sets'}.`); setAdding(false);
  }
  return <div className="mb-4">
    <button type="button" ref={toggleButton} className="btn-ghost" aria-expanded={open} aria-label={`Suggest warm-up sets for ${name}`}
      disabled={disabled} onClick={toggle}>Suggest warm-up sets</button>
    <span role="status" className="ml-3 text-sm text-accent">{status}</span>
    {open && <form aria-label={`Warm-up suggestion for ${name}`} className="mt-3 space-y-3 rounded-lg bg-white/5 p-3"
      onSubmit={event => { event.preventDefault(); build(working); }}>
      <p className="text-xs text-slate-400">A starting point you can change. Rows climb toward your working weight; edit or remove any of them.</p>
      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-[5.5rem] flex-1"><label htmlFor={`${id}-working`} className="text-sm text-slate-300">Working weight ({unit})</label>
          <input id={`${id}-working`} type="number" inputMode="decimal" min={0} max={10000} step="any" className={inputClass}
            ref={dropped.watch('working')} aria-invalid={dropped.flagged('working') || undefined} value={working} onChange={event => setWorking(event.target.value)} /></div>
        <button type="submit" ref={buildButton} className="btn-ghost">{rows.length ? 'Rebuild suggestion' : 'Build suggestion'}</button>
      </div>
      {rows.length > 0 && <ol role="list" className="space-y-2">{rows.map((row, index) => <li key={row.key} className="flex flex-wrap items-end gap-2">
        <span className="w-6 pb-2 text-sm text-slate-300">{index + 1}.</span>
        <div className="min-w-[5.5rem] flex-1"><label htmlFor={`${id}-reps-${row.key}`} className="text-xs text-slate-400">Warm-up {index + 1} reps</label>
          <input id={`${id}-reps-${row.key}`} type="number" inputMode="numeric" min={1} max={1000} step={1} className={inputClass}
            ref={dropped.watch(`reps-${row.key}`)} aria-invalid={dropped.flagged(`reps-${row.key}`) || undefined} value={row.reps} onChange={event => change(row.key, 'reps', event.target.value)} /></div>
        <div className="min-w-[5.5rem] flex-1"><label htmlFor={`${id}-weight-${row.key}`} className="text-xs text-slate-400">Warm-up {index + 1} weight ({unit})</label>
          <input id={`${id}-weight-${row.key}`} type="number" inputMode="decimal" min={0} max={10000} step="any" className={inputClass}
            ref={dropped.watch(`weight-${row.key}`)} aria-invalid={dropped.flagged(`weight-${row.key}`) || undefined} value={row.weight} onChange={event => change(row.key, 'weight', event.target.value)} /></div>
        <button type="button" className="px-2 py-2 text-slate-400" aria-label={`Remove warm-up row ${index + 1} for ${name}`}
          onClick={() => remove(row.key)}>Remove</button>
      </li>)}</ol>}
      {droppedAny && <p role="alert" className="text-sm text-warn">{DROPPED_TEXT}</p>}
      {droppedReps && <p role="alert" className="text-sm text-warn">{REPS_DROPPED_TEXT}</p>}
      {message && <p role="alert" className="text-sm text-warn">{message}</p>}
      {rows.length > 0 && <button type="button" ref={addButton} className="btn-primary" disabled={adding} onClick={add}>Add these warm-up sets</button>}
    </form>}
  </div>;
}

