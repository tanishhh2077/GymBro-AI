import { ChevronRightIcon } from '@radix-ui/react-icons';
import { useId, useLayoutEffect, useRef, useState } from 'react';
import { useStore } from 'zustand';
import type { WorkoutStore } from '@/store/useWorkoutStore';
import { filterWorkoutHistory, type HistoryFilters } from '@/core/historyFilters';
import { SetAnalysisButton, type SetAnalysisActions } from './SetAnalysisButton';
import type { Workout } from '@/types/workout';
import { CompletedWorkoutEditor } from './CompletedWorkoutEditor';
import { WorkoutCalendar } from './WorkoutCalendar';
import { RpeText, WeightText } from './trainingDetail';
import { durationText, countOf, supersetNames } from './trainingDetailText';
import { useClearRefusalOnReload } from './useClearRefusalOnReload';
import { dayTimeText, fullDayText } from '@/core/dateText';
import { PageBack } from './PageBack';

const inputClass = 'w-full min-w-0 rounded-lg border border-white/15 bg-ink-900 px-3 py-2 text-base text-white';

export function WorkoutHistory({ store, initialId, analysis, onSummary, onWorkout, wide = false }: {
  store: WorkoutStore; initialId?: string; analysis?: SetAnalysisActions; onSummary?: (id: string) => void;
  /** Opens the workout screen: after Repeat, to resume the workout that blocks it, or to start one from an empty history. */
  onWorkout?: () => void;
  /** A laptop window: the list stays on the left and the chosen workout, or the newest, shows beside it. */
  wide?: boolean;
}) {
  const state = useStore(store);
  const [selectedId, setSelectedId] = useState(initialId);
  const [requestedId, setRequestedId] = useState(initialId);
  const [filters, setFilters] = useState<HistoryFilters>({ query: '', from: '', to: '' });
  const filterId = useId();
  const [visible, setVisible] = useState(20);
  const [editing, setEditing] = useState<{ workout: Workout; revision: number } | null>(null);
  const [showCalendar, setShowCalendar] = useState(false);
  const [datesOpen, setDatesOpen] = useState(false);
  const [repeatError, setRepeatError] = useState('');
  // Hidden beside the page's own copy of a store message, which a reload removes; this copy must go with it.
  const refused = useClearRefusalOnReload(store, message => setRepeatError(current => current === message ? '' : current));
  const search = useRef<HTMLInputElement>(null);
  // A tap that swaps History's view unmounts the pressed button and drops focus to the page. Move focus to the new
  // view's heading, or back to the workout's row in the list; mounting History leaves App's own focus alone.
  const view = useRef<HTMLDivElement>(null);
  const focusNext = useRef<{ row?: string } | null>(null);
  useLayoutEffect(() => {
    const next = focusNext.current;
    if (!next) return;
    focusNext.current = null;
    const row = next.row ? [...view.current?.querySelectorAll<HTMLElement>('[data-workout-id]') ?? []].find(el => el.dataset.workoutId === next.row) : undefined;
    (row ?? view.current?.querySelector<HTMLElement>('h1'))?.focus();
  }, [selectedId, editing, visible]);
  // Opened from another screen, the workout's row can be out of sight in the laptop's list.
  useLayoutEffect(() => { if (wide && requestedId) view.current?.querySelector('[aria-current="true"]')?.scrollIntoView?.({ block: 'nearest' }); }, [wide, requestedId]);
  if (initialId !== requestedId) {
    setRequestedId(initialId);
    setSelectedId(initialId);
    setEditing(null);
    setRepeatError('');
  }
  const total = state.data.history.filter(w => typeof w.finishedAt === 'number' && w.finishedAt > 0).length;
  const { workouts: history, error } = filterWorkoutHistory(state.data.history, filters);
  const selected = state.data.history.find(w => w.id === selectedId) ?? (wide ? history[0] : undefined);
  // A workout opened from another screen can be further down than the first rows.
  const listed = wide ? Math.max(visible, history.findIndex(w => w.id === selectedId) + 1) : visible;
  // Two sessions on one day (often with the same name) would read identically, so those rows also show the finish time.
  const dayCounts = new Map<string, number>();
  for (const w of history) { const day = new Date(w.finishedAt!).toDateString(); dayCounts.set(day, (dayCounts.get(day) ?? 0) + 1); }
  function finished(time: number) {
    return dayCounts.get(new Date(time).toDateString())! > 1 ? dayTimeText(time) : fullDayText(time);
  }
  const dated = !!(filters.from || filters.to);
  function changeFilter(field: keyof HistoryFilters, value: string) {
    setFilters(current => ({ ...current, [field]: value }));
    setVisible(20);
    if (wide) setSelectedId(undefined);
  }
  // On a laptop the list's heading is the page's, and the workout's comes under it.
  const Title = wide ? 'h2' : 'h1', Part = wide ? 'h3' : 'h2';
  if (editing) return <div ref={view}><CompletedWorkoutEditor store={store} workout={editing.workout} expectedRevision={editing.revision}
    onClose={() => { focusNext.current = {}; setEditing(null); }} /></div>;
  const workout = selected && <div ref={wide ? undefined : view} className="space-y-5">
    {!wide && <PageBack onClick={() => { focusNext.current = { row: selected.id }; setSelectedId(undefined); setRepeatError(''); }}>Back to history</PageBack>}
    <div><Title tabIndex={-1} className="page-title break-words text-3xl font-bold text-white outline-none">{selected.name}</Title><p className="mt-2 text-sm text-slate-400">{dayTimeText(selected.finishedAt!)} · weights in {selected.unit}</p></div>
    <div className="page-actions">
      {onWorkout && <button type="button" className="btn-primary" disabled={state.busy || state.needsReload || !state.loaded} onClick={async () => {
        setRepeatError('');
        const result = await state.repeatWorkout(selected.id);
        if (result.ok) onWorkout(); else setRepeatError(refused(result.message));
      }}>Repeat workout</button>}
      {onSummary && <button type="button" className="btn-ghost" onClick={() => onSummary(selected.id)}>View summary</button>}
      <button type="button" className="btn-ghost" disabled={state.busy || state.needsReload || !state.loaded}
        onClick={() => { focusNext.current = {}; setEditing({ workout: selected, revision: state.data.revision }); }}>Edit completed workout</button>
    </div>
    {repeatError && <div className="rounded-xl border border-accent/20 bg-accent/5 p-4 text-sm text-slate-300">
      {repeatError !== state.error && <p role="alert">{repeatError}</p>}
      {state.data.active && <button type="button" className="mt-2 text-accent underline underline-offset-4" onClick={onWorkout}>Resume workout</button>}
    </div>}
    {selected.note && <section aria-labelledby="saved-workout-note" className="page-note">
      <Part id="saved-workout-note">Workout note</Part>
      <p className="whitespace-pre-wrap break-words">{selected.note}</p>
    </section>}
    <div className="page-exercises">{selected.exercises.map(e => { const rated = e.sets.some(set => set.rpe !== undefined); return <section key={e.id} className="border-t border-white/10 pt-4">
      <Part className="break-words text-xl font-semibold text-white">{e.name}</Part>
      {(e.superset !== undefined || e.bodyweight) && <p className="text-xs text-accent">
        {[e.superset !== undefined ? supersetNames(selected.exercises).get(e.superset) : '', e.bodyweight ? 'Bodyweight exercise' : ''].filter(Boolean).join(' · ')}</p>}
      <table className="page-sets mt-3 w-full text-left text-sm"><caption className="sr-only">Saved sets for {e.name}</caption>
        <thead className="text-slate-400"><tr><th className="py-2 pr-2">Set</th><th className="pr-2">{e.timed ? 'Time' : 'Reps'}</th><th className={rated ? 'pr-2' : undefined}>{e.bodyweight ? 'Added weight' : 'Weight'}</th>{rated && <th>RPE</th>}</tr></thead>
        {/* The analysis button sits under the set number: as a fifth column it pushed the table past a 320 px screen at Larger text.
          pr-2 keeps squeezed columns apart; it scales with text size, and pr-3 would not fit the widest values at 320 px. */}
        <tbody>{e.sets.map((set, i) => <tr key={set.id} id={`set-row-${set.id}`} tabIndex={-1} className="align-top"><td className="py-2 pr-2">{i + 1}<span className={set.kind === 'warmup' ? 'block whitespace-nowrap text-xs text-slate-400' : 'sr-only'}>{set.kind === 'warmup' ? 'Warm-up' : 'Regular'}</span>
          {analysis && <span className="-ml-2 block [&>button]:text-left"><SetAnalysisButton link={{ workoutId: selected.id, exerciseId: e.id, setId: set.id }}
            exerciseName={e.name} setNumber={i + 1} actions={analysis} disabled={state.busy || state.needsReload || !state.loaded} /></span>}</td>
          <td className="py-2 pr-2">{set.reps ?? durationText(set.seconds)}</td><td className={rated ? 'py-2 pr-2' : 'py-2'}><WeightText weight={set.weight} unit={selected.unit} bodyweight={e.bodyweight} /></td>{rated && <td className="py-2"><RpeText rpe={set.rpe} /></td>}</tr>)}</tbody>
      </table></section>; })}</div>
    <button type="button" disabled={state.busy || state.needsReload} className="btn-ghost text-danger" onClick={async () => {
      if (window.confirm(`Delete the saved workout ${selected.name}?`) && (await state.deleteWorkout(selected.id)).ok) {
        focusNext.current = {}; setSelectedId(undefined);
      }
    }}>Delete workout</button>
  </div>;
  if (workout && !wide) return workout;
  const heading = <h1 tabIndex={-1} className="text-3xl font-bold text-white outline-none">Workout history</h1>;
  // Before the library opens, "no workouts" would be a claim the app cannot make; with none saved, filters have nothing to narrow.
  if (!state.loaded) return <div ref={view} className="space-y-5">{heading}<p className="text-slate-400">Open saved workouts to view history.</p></div>;
  if (!total) return <div ref={view} className="space-y-5">{heading}
    <div className="empty-state"><p>Finish a workout to see it here.</p>
      {onWorkout && <button type="button" className="btn-primary" onClick={onWorkout}>{state.data.active ? 'Resume workout' : 'Start workout'}</button>}</div>
  </div>;
  const list = <div ref={wide ? undefined : view} className="space-y-5">{heading}
    <button type="button" className="btn-ghost" aria-expanded={showCalendar} onClick={() => setShowCalendar(value => !value)}>{showCalendar ? 'Hide calendar' : 'Show calendar'}</button>
    {showCalendar && <WorkoutCalendar history={state.data.history} from={filters.from} to={filters.to} onSelect={day => {
      setFilters(current => ({ ...current, from: day, to: day })); setVisible(20); if (wide) setSelectedId(undefined);
    }} />}
    <section aria-label="History filters" className="space-y-3">
      <div><label htmlFor={`${filterId}-search`} className="mb-1 block text-sm text-slate-400">Search workouts or exercises</label>
        <div className="flex gap-2">
          <input ref={search} id={`${filterId}-search`} type="search" className={`${inputClass} flex-1`} value={filters.query}
            placeholder="Search by workout or exercise"
            onChange={event => changeFilter('query', event.target.value)}
            onKeyDown={event => { if (event.key === 'Escape' && filters.query) { changeFilter('query', ''); } }} />
          {filters.query && <button type="button" aria-label="Clear search" className="btn-ghost shrink-0" onClick={() => {
            // The button disappears with the query, so keep focus in the search box.
            changeFilter('query', ''); search.current?.focus();
          }}>Clear search</button>}
        </div></div>
      {/* The calendar sets the same dates, so picking a day there opens them here. */}
      <details className="page-more" open={datesOpen || dated} onToggle={event => setDatesOpen(event.currentTarget.open)}><summary>Filter by date</summary>
      <p id={`${filterId}-dates`} className="sr-only">Completion dates, inclusive, in your local time.</p>
      <div className="page-dates">
        {(['from', 'to'] as const).map(field => <div key={field} className="page-date min-w-0">
          <label htmlFor={`${filterId}-${field}`} className="mb-1 block text-sm text-slate-400">{field === 'from' ? 'From' : 'To'}</label>
          <input id={`${filterId}-${field}`} type="date" data-empty={!filters[field] || undefined} className={inputClass} value={filters[field]}
            aria-invalid={error ? true : undefined} aria-describedby={`${filterId}-dates${error ? ` ${filterId}-error` : ''}`}
            onChange={event => changeFilter(field, event.target.value)} />
        </div>)}
      </div></details>
      {(filters.query || dated) && <button type="button" className="page-quiet" onClick={() => {
        // The button goes with the filters, so focus moves to the search box.
        setFilters({ query: '', from: '', to: '' }); setVisible(20); search.current?.focus();
      }}>Clear filters</button>}
    </section>
    {/* Separate elements: sharing one would turn the count's status region into the alert and back, so the count
      said after the error clears would come from a region the screen reader had not met. */}
    {error && <p id={`${filterId}-error`} role="alert" className="text-sm text-warn">{error}</p>}
    <p role="status" className={error ? 'sr-only' : 'text-sm text-slate-400'}>{error ? '' : filters.query || dated ? `${history.length} of ${total} workouts match` : countOf(total, 'workout')}</p>
    {!error && (!history.length ? <p className="text-slate-400">No workouts match these filters.</p> : <ul role="list" className="divide-y divide-white/10">{history.slice(0, listed).map(w => <li key={w.id}>
      <button type="button" data-workout-id={w.id} className="page-row" aria-current={wide && w.id === selected?.id ? 'true' : undefined} onClick={() => {
        setSelectedId(w.id);
        // Beside the list nothing that was focused goes away, so the next row stays one key away.
        if (wide) { setRepeatError(''); if (document.scrollingElement) document.scrollingElement.scrollTop = 0; } else focusNext.current = {};
      }}><ChevronRightIcon aria-hidden="true" /><span>{w.name}</span><span>{finished(w.finishedAt!)} · {countOf(w.exercises.length, 'exercise')}</span></button>
    </li>)}</ul>)}
    {history.length > listed && <button type="button" className="btn-ghost" onClick={() => {
      // The last page removes this button; move to the first row it revealed instead of the page.
      if (history.length <= listed + 20) focusNext.current = { row: history[listed].id };
      setVisible(listed + 20);
    }}>Show more workouts</button>}
  </div>;
  if (!wide) return list;
  return <div ref={view} className="desk-split"><section aria-label="Your workouts" className="desk-list">{list}</section>
    {workout && <section aria-label="Chosen workout" className="desk-pane" key={selected.id}>{workout}</section>}</div>;
}
