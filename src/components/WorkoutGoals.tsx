import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type FormEvent } from 'react';
import { useStore } from 'zustand';
import { buildExerciseLibrary } from '@/core/exerciseCatalog';
import { decimalDifference } from '@/core/decimalDifference';
import { goalProgress, type GoalProgress } from '@/core/goalProgress';
import { plainNumber } from '@/core/weightDisplay';
import type { WorkoutStore } from '@/store/useWorkoutStore';
import type { WeightUnit, WorkoutData, WorkoutGoal, WorkoutGoalInput } from '@/types/workout';
import { confirmDiscard, useHoldSync, useUnsavedChanges } from './unsavedChanges';
import { ReadMore } from './ReadMore';
import { AlternateWeight } from './AlternateWeight';
import { groupLabel, weightParts } from './weightText';
import { nameSpellings } from './nameSpellings';
import { unbroken } from './trainingDetailText';
import { DROPPED_TEXT, useDroppedInput } from './useDroppedInput';
import { REPS_DROPPED_TEXT } from './repsDroppedText';
import { useClearRefusalOnReload } from './useClearRefusalOnReload';
import { fullDayText } from '@/core/dateText';

const inputClass = 'mt-1 w-full min-w-0 rounded-lg border border-white/15 bg-ink-900 px-3 py-2 text-base text-white';
const STALE = 'Saved goals changed';
const noSubscription = () => () => {};

/** The exact exercise a detail view shows; goals there are filtered to it and new goals start from it. */
export interface GoalScope { readonly name: string; readonly unit: WeightUnit; readonly bodyweight?: boolean }
interface Draft { name: string; unit: WeightUnit; bodyweight: boolean; weight: string; reps: string }
/** `revision` is captured when the editor opens so a newer saved goal is never overwritten. */
interface Editing { id: string | null; revision: number; draft: Draft }

function draftOf(goal: WorkoutGoal): Draft {
  return { name: goal.name, unit: goal.unit, bodyweight: goal.bodyweight === true, weight: plainNumber(goal.weight), reps: String(goal.reps) };
}
function exerciseSuggestions(data: WorkoutData): readonly string[] {
  const library = buildExerciseLibrary(data);
  const names = new Set(library.map(e => e.name));
  for (const goal of data.goals ?? []) {
    names.add(goal.name);
  }
  return [...names].sort((a, b) => a.localeCompare(b));
}
// Blank fields become NaN so the store rejects them with its own message instead of saving zero.
const numeric = (value: string) => value.trim() === '' ? Number.NaN : Number(value);
const otherUnit = (unit: WeightUnit): WeightUnit => unit === 'kg' ? 'lb' : 'kg';
// Every use continues a sentence ("Goal: 10 reps × bodyweight"), so plain bodyweight stays lower case. Each value
// keeps its unit on its line (Larger text at 320 px broke "9999.75" from "kg"); the line can still break at "×".
const sets = (reps: number, weight: number, unit: WeightUnit, bodyweight: boolean) =>
  `${unbroken(`${reps} ${reps === 1 ? 'rep' : 'reps'}`)} × ${unbroken(weightParts(weight, unit, bodyweight, { inSentence: true }).text)}`;
/**
 * What the lifter must still change, e.g. "10 lb less assist and 2 more reps". An assisted set gets lighter by losing
 * assistance. Gaps are worked on the written decimals, so a real 0.001 lb gap never reads "0 lb" while the goal is unmet.
 * Each amount keeps its unit on its line, as in the goal line.
 */
function shortfallText(goal: WorkoutGoal, best: number, progress: { weightShortfall: number; repsShortfall: number }): string {
  const parts: string[] = [];
  if (progress.weightShortfall > 0) {
    if (goal.bodyweight === true && best < 0) {
      // All the assistance goes unless the goal itself is assisted; then only the part beyond the goal's.
      parts.push(`${unbroken(`${goal.weight >= 0 ? plainNumber(-best) : decimalDifference(goal.weight, best)} ${goal.unit}`)} less assist`);
      if (goal.weight > 0) parts.push(`${unbroken(`${plainNumber(goal.weight)} ${goal.unit}`)} added`);
    } else parts.push(unbroken(`${decimalDifference(goal.weight, best)} ${goal.unit}`));
  }
  if (progress.repsShortfall > 0) parts.push(unbroken(`${progress.repsShortfall} more ${progress.repsShortfall === 1 ? 'rep' : 'reps'}`));
  return parts.length > 2 ? `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}` : parts.join(' and ');
}

export function WorkoutGoals({ data, store, scope, onHistory }: {
  data: WorkoutData;
  store?: WorkoutStore;
  scope?: GoalScope;
  onHistory: (id: string) => void;
}) {
  const titleId = useId();
  const goals = (data.goals ?? []).filter(goal => !scope ||
    (goal.name === scope.name && goal.unit === scope.unit && (goal.bodyweight === true) === (scope.bodyweight === true)));
  const spellings = useMemo(() => nameSpellings(data), [data]);
  const [editing, setEditing] = useState<Editing | null>(null);
  const [notice, setNotice] = useState('');
  const refusedDelete = useClearRefusalOnReload(store, message => setNotice(current => current === message ? '' : current));
  // The store refuses every save while one runs, before it opens and until a refused save is reloaded.
  const locked = useSyncExternalStore(store?.subscribe ?? noSubscription, () => {
    const state = store?.getState();
    return !!state && (state.busy || state.needsReload || !state.loaded);
  });
  // Opening the form removes every goal's buttons and Add goal, and deleting removes the pressed Delete, which leaves
  // focus on the page. Closing returns focus to the goal's Edit button, created again with the list, or Add goal.
  // Deleting focuses the goal now in that place, the one before it, or the Goals heading once none is left.
  const section = useRef<HTMLElement>(null);
  const focusNext = useRef<{ to: 'edit' | 'card'; id?: string } | null>(null);
  useLayoutEffect(() => {
    const next = focusNext.current;
    if (!next) return;
    focusNext.current = null;
    const card = (id?: string) => id ? [...section.current?.querySelectorAll<HTMLElement>('[data-goal-id]') ?? []].find(el => el.dataset.goalId === id) : undefined;
    const target = next.to === 'card' ? card(next.id) ?? section.current?.querySelector<HTMLElement>('h2')
      : card(next.id)?.querySelector<HTMLElement>('[data-goal-action="edit"]') ?? section.current?.querySelector<HTMLElement>('[data-goal-action="add"]');
    target?.focus();
  }, [editing, data.goals]);

  function open(goal?: WorkoutGoal) {
    setNotice('');
    setEditing({ id: goal?.id ?? null, revision: data.revision, draft: goal ? draftOf(goal) :
      { name: scope?.name ?? '', unit: scope?.unit ?? 'lb', bodyweight: scope?.bodyweight === true, weight: '', reps: '' } });
  }
  async function remove(goal: WorkoutGoal) {
    if (!store || !window.confirm(`Delete the goal for ${groupLabel(goal, spellings.get(goal.name))}? Logged workouts stay saved.`)) return;
    // Asked before the save, because the list can render without the goal before the await resumes.
    const at = goals.findIndex(g => g.id === goal.id);
    focusNext.current = { to: 'card', id: (goals[at + 1] ?? goals[at - 1])?.id };
    // Emptied first so a second "Goal deleted." is a change the status region announces.
    setNotice('');
    const result = await store.getState().deleteGoal(goal.id);
    if (!result.ok) focusNext.current = null;
    setNotice(result.ok ? 'Goal deleted.' : refusedDelete(result.message));
  }

  return <section ref={section} aria-labelledby={titleId} className="space-y-3">
    <h2 id={titleId} tabIndex={-1} className="text-xl font-semibold text-white outline-none">Goals</h2>
    <ReadMore title="How goals count"><p>Goal progress comes only from regular sets you logged in completed workouts. Warm-ups and planned targets never count.
      {' '}Each goal matches one exact exercise name, unit and bodyweight setting.</p></ReadMore>
    <p role="status" aria-live="polite" className="text-sm text-accent">{notice}</p>
    {!goals.length && <p className="text-slate-400">{scope ? 'No goal for this exercise yet.' : 'No goals yet.'}</p>}
    {goals.length > 0 && <ul role="list" className="space-y-3">{goals.map(goal => <li key={goal.id}>
      <GoalCard goal={goal} spelling={spellings.get(goal.name)} progress={goalProgress(data.history, goal)}
        otherSetting={goalProgress(data.history, { ...goal, bodyweight: goal.bodyweight === true ? undefined : true }).status !== 'none'}
        inOtherUnit={goalProgress(data.history, { ...goal, unit: otherUnit(goal.unit) }).status !== 'none'} onHistory={onHistory}
        onEdit={store && !editing ? () => open(goal) : undefined} onDelete={store && !editing ? () => { void remove(goal); } : undefined}
        disabled={locked} />
    </li>)}</ul>}
    {store && editing && <GoalForm key={`${editing.id}:${editing.revision}`} store={store} editing={editing}
      onReopen={() => {
        const saved = store.getState().data.goals?.find(goal => goal.id === editing.id);
        if (saved) open(saved); else { focusNext.current = { to: 'edit' }; setEditing(null); setNotice('This goal was deleted on another screen.'); }
      }}
      onClose={saved => { focusNext.current = { to: 'edit', id: editing.id ?? undefined }; setEditing(null); if (saved) setNotice('Goal saved.'); }} />}
    {store && !editing && <button type="button" className="btn-ghost" data-goal-action="add" disabled={locked} onClick={() => open()}>Add goal</button>}
  </section>;
}

function GoalCard({ goal, spelling, progress, otherSetting, inOtherUnit, onHistory, onEdit, onDelete, disabled }: {
  goal: WorkoutGoal; spelling?: number; progress: GoalProgress;
  /** Whether this name and unit have regular sets under the other bodyweight setting, which the goal never counts. */
  otherSetting: boolean;
  /** Whether this name and bodyweight setting have regular sets in the other unit, which the goal never counts or converts. */
  inOtherUnit: boolean;
  onHistory: (id: string) => void; onEdit?: () => void; onDelete?: () => void; disabled?: boolean;
}) {
  const label = groupLabel(goal, spelling);
  const bodyweight = goal.bodyweight === true;
  const uncounted = [
    otherSetting ? `${goal.name} sets in ${goal.unit} were logged ${bodyweight
      ? 'with a loaded weight, which a bodyweight goal' : 'as a bodyweight exercise, which a loaded goal'} does not count.` : '',
    inOtherUnit ? `${goal.name} sets were logged in ${otherUnit(goal.unit)}, which a goal in ${goal.unit} does not count.` : '',
  ].filter(Boolean);
  return <article aria-label={`Goal for ${label}`} data-goal-id={goal.id} tabIndex={-1}
    className="page-record focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
    <h3 className="break-words">{label}</h3>
    <p className="text-sm tabular-nums text-slate-300">Goal: {sets(goal.reps, goal.weight, goal.unit, bodyweight)}
      <AlternateWeight weight={goal.weight} unit={goal.unit} bodyweight={bodyweight} /></p>
    {progress.status === 'none' && <p className="text-sm text-slate-400">{uncounted.length
      ? `No regular sets logged yet for this goal. ${uncounted.join(' ')}`
      : 'No regular sets logged yet for this exact name and unit.'}</p>}
    {progress.status !== 'none' && <div className="text-sm tabular-nums text-slate-300">
      {progress.status === 'achieved' ? <p>Achieved: {sets(progress.set.reps, progress.set.weight, goal.unit, bodyweight)}
        <AlternateWeight weight={progress.set.weight} unit={goal.unit} bodyweight={bodyweight} />
        {' '}in {progress.set.workoutName} on {fullDayText(progress.set.finishedAt)}.</p> :
        <p>Best so far: {sets(progress.set.reps, progress.set.weight, goal.unit, bodyweight)}
          <AlternateWeight weight={progress.set.weight} unit={goal.unit} bodyweight={bodyweight} />
          {' — '}{shortfallText(goal, progress.set.weight, progress)} to go.</p>}
      <button type="button" className="mt-1 text-accent underline underline-offset-4"
        aria-label={`View workout for ${progress.status === 'achieved' ? 'achieving' : 'best'} set of ${label}`}
        onClick={() => onHistory(progress.set.workoutId)}>View workout</button>
    </div>}
    {(onEdit || onDelete) && <div className="flex flex-wrap gap-2">
      {onEdit && <button type="button" className="btn-ghost" aria-label={`Edit goal for ${label}`} data-goal-action="edit" disabled={disabled} onClick={onEdit}>Edit</button>}
      {onDelete && <button type="button" className="btn-ghost" aria-label={`Delete goal for ${label}`} disabled={disabled} onClick={onDelete}>Delete</button>}
    </div>}
  </article>;
}

function GoalForm({ store, editing, onReopen, onClose }: {
  store: WorkoutStore; editing: Editing; onReopen: () => void; onClose: (saved: boolean) => void;
}) {
  const state = useStore(store);
  const id = useId();
  const listId = `${id}-exercise-suggestions`;
  const nameInputRef = useRef<HTMLInputElement | null>(null);
  const suggestions = useMemo(() => exerciseSuggestions(state.data), [state.data]);
  const [draft, setDraft] = useState(editing.draft);
  const [error, setError] = useState('');
  const refused = useClearRefusalOnReload(store, message => setError(current => current === message ? '' : current));
  const dropped = useDroppedInput();
  const flagged = dropped.flagged('weight');
  const repsFlagged = dropped.flagged('reps');
  const dirty = useMemo(() => JSON.stringify(draft) !== JSON.stringify(editing.draft), [draft, editing.draft]);
  useUnsavedChanges(dirty);
  useHoldSync();
  const disabled = !state.loaded || state.busy || state.needsReload;
  const change = (field: keyof Draft, value: string | boolean) => setDraft(current => ({ ...current, [field]: value }));

  useEffect(() => {
    nameInputRef.current?.focus();
  }, []);

  async function save(event: FormEvent) {
    event.preventDefault(); setError('');
    // A dropped comma or space turns a rep range "8,12" into 812 reps, which passes the limit, so reps are watched
    // like the weight. The weight comes first on screen, so it is named first.
    const blockedField = (['weight', 'reps'] as const).find(field => dropped.blocked(field));
    if (blockedField) {
      setError(`Goal not saved. Retype the flagged ${blockedField} first.`);
      document.getElementById(`${id}-${blockedField}`)?.focus();
      return;
    }
    const input: WorkoutGoalInput = { name: draft.name, unit: draft.unit, bodyweight: draft.bodyweight,
      weight: numeric(draft.weight), reps: numeric(draft.reps) };
    const result = editing.id ? await store.getState().updateGoal(editing.id, editing.revision, input) : await store.getState().createGoal(input);
    if (result.ok) onClose(true); else setError(refused(result.message));
  }
  return <form aria-label="Save goal" onSubmit={save} className="page-panel min-w-0 space-y-4">
    <h3 className="font-semibold text-white">{editing.id ? 'Edit goal' : 'Add goal'}</h3>
    <p className="text-xs text-slate-500">A goal is a target you set. It is never counted as a logged set.</p>
    {error && <div id={`${id}-error`} role="alert" className="space-y-2 text-sm text-warn"><p className="break-words">{error}</p>
      {editing.id && error.startsWith(STALE) && <p>Your draft is kept below. Reopen the goal to load the saved version, then edit again.</p>}</div>}
    {editing.id && error.startsWith(STALE) && <button type="button" className="btn-ghost" onClick={onReopen}>Reopen goal</button>}
    <fieldset disabled={disabled} className="min-w-0 space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <div><label htmlFor={`${id}-name`} className="text-sm text-slate-300">Exercise name</label>
          <input ref={nameInputRef} id={`${id}-name`} required maxLength={80} className={inputClass} value={draft.name} onChange={e => change('name', e.target.value)}
            list={suggestions.length ? listId : undefined} autoComplete="off" />
          {suggestions.length > 0 && <datalist id={listId}>{suggestions.map(name => <option key={name} value={name} />)}</datalist>}</div>
        <div><label htmlFor={`${id}-unit`} className="text-sm text-slate-300">Weight unit</label>
          <select id={`${id}-unit`} className={inputClass} value={draft.unit} onChange={e => change('unit', e.target.value)}>
            <option value="lb">Pounds (lb)</option><option value="kg">Kilograms (kg)</option>
          </select></div>
      </div>
      <label htmlFor={`${id}-bodyweight`} className="flex items-center gap-2 text-sm text-slate-300">
        <input id={`${id}-bodyweight`} type="checkbox" checked={draft.bodyweight} onChange={e => change('bodyweight', e.target.checked)} />
        Bodyweight exercise</label>
      {draft.bodyweight && <p id={`${id}-weight-desc`} className="text-xs text-slate-500">Enter added weight: 0 for bodyweight only, a negative number for assistance.</p>}
      {/* "Goal weight (lb)" can wrap to two lines beside a one-line "Goal reps" (320 px, Large or Larger text), so the
          fields align at the bottom to keep the inputs level, and the alert is the row's next item, under the weight. */}
      <div className="grid grid-cols-2 items-end gap-x-4">
        <div><label htmlFor={`${id}-weight`} className="text-sm text-slate-300">{draft.bodyweight ? 'Added weight' : 'Goal weight'} ({draft.unit})</label>
          <input id={`${id}-weight`} type="number" inputMode="decimal" min={draft.bodyweight ? -1000 : 0} max={10000} step="any"
            ref={dropped.watch('weight')} aria-invalid={flagged || undefined}
            aria-describedby={[flagged && `${id}-weight-dropped`, draft.bodyweight && `${id}-weight-desc`].filter(Boolean).join(' ') || undefined}
            className={inputClass} value={draft.weight} onChange={e => change('weight', e.target.value)} /></div>
        <div><label htmlFor={`${id}-reps`} className="text-sm text-slate-300">Goal reps</label>
          <input id={`${id}-reps`} type="number" inputMode="numeric" min={1} max={1000} step={1}
            ref={dropped.watch('reps')} aria-invalid={repsFlagged || undefined} aria-describedby={repsFlagged ? `${id}-reps-dropped` : undefined}
            className={inputClass} value={draft.reps} onChange={e => change('reps', e.target.value)} /></div>
        {flagged && <p id={`${id}-weight-dropped`} role="alert" className="mt-1 text-xs text-warn">{DROPPED_TEXT}</p>}
        {/* The second column, under the reps, whether or not the weight's alert sits beside it. */}
        {repsFlagged && <p id={`${id}-reps-dropped`} role="alert" className="col-start-2 mt-1 text-xs text-warn">{REPS_DROPPED_TEXT}</p>}
      </div>
      <div className="flex flex-wrap gap-3">
        <button type="submit" className="btn-primary">Save goal</button>
        <button type="button" className="btn-ghost" onClick={() => { if (confirmDiscard(dirty)) onClose(false); }}>Cancel</button>
      </div>
    </fieldset>
  </form>;
}
