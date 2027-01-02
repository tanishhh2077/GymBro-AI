import { lazy, Suspense, useId, useLayoutEffect, useRef, useState } from 'react';
import { useStore } from 'zustand';
import type { WorkoutRoutine } from '@/types/workout';
import type { WorkoutStore } from '@/store/useWorkoutStore';
import { RoutineEditor } from './RoutineEditor';
import { LiveStatus } from './LiveStatus';
import { durationText, countOf, supersetNames, unbroken } from './trainingDetailText';
import { formatWeight } from '@/core/weightDisplay';
import { PageBack } from './PageBack';

const RoutineShare = lazy(() => import('./RoutineShare').then(module => ({ default: module.RoutineShare })).catch(() => ({
  default: () => <p role="alert" className="text-sm text-warn">Routine sharing could not be opened. Reload the app to try again.</p>,
})));

export function WorkoutRoutines({ store, onHome, onStarted, onResume }: { store: WorkoutStore; onHome: () => void; onStarted: () => void; onResume: () => void }) {
  const state = useStore(store);
  // Capture record and revision together; a later reload must not legitimize an old draft.
  const [editor, setEditor] = useState<{ routine?: WorkoutRoutine; revision: number; opener?: 'new' | 'create' } | null>(null);
  // Each notice is a new object, so a second deletion or save says its words again (LiveStatus's repeat key).
  const [notice, setNotice] = useState({ text: '' });
  const [sharing, setSharing] = useState<{ id?: string } | null>(null);
  // A tap that swaps the list and the editor, or closes sharing, unmounts the pressed button and drops focus to the page.
  // Move focus to the editor's heading, or back to the button that opened the editor or sharing, falling back to the
  // list heading when that control is hidden or disabled; mounting Routines leaves App's own focus alone.
  const view = useRef<HTMLDivElement>(null);
  const focusNext = useRef<{ control?: string } | null>(null);
  // A duplicate's ID is known only after its save, when the list may already show it, so it asks for this effect again.
  const [focusRequest, setFocusRequest] = useState(0);
  useLayoutEffect(() => {
    const next = focusNext.current;
    if (!next) return;
    focusNext.current = null;
    const control = next.control ? [...view.current?.querySelectorAll<HTMLButtonElement>('[data-routine-control]') ?? []]
      .find(el => el.dataset.routineControl === next.control) : undefined;
    (control && !control.disabled ? control : view.current?.querySelector<HTMLElement>('h1'))?.focus();
  }, [editor, sharing, focusRequest]);
  function openEditor(opened: NonNullable<typeof editor>) { focusNext.current = {}; setNotice({ text: '' }); setEditor(opened); }
  // Sharing opens above the list, often a screen or more above the Share button pressed, so on a phone nothing seemed
  // to happen. Focusing its first control scrolls it into view and puts a keyboard user inside it.
  function openSharing(opened: NonNullable<typeof sharing>) { focusNext.current = { control: 'close-sharing' }; setSharing(opened); }
  const filterId = useId();
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState('creation');
  const disabled = state.busy || state.needsReload || !state.loaded;
  const routines = state.data.routines ?? [];
  const normalizedQuery = query.trim().toLocaleLowerCase();
  const visibleRoutines = routines.filter(routine => [routine.name, ...routine.exercises.map(exercise => exercise.name)]
    .some(name => name.toLocaleLowerCase().includes(normalizedQuery)));
  if (sort === 'name') visibleRoutines.sort((a, b) => a.name.localeCompare(b.name));
  // The editor and the list share one root and one notice region, so "Routine saved." arrives as a text change in a
  // region already on the page: a screen reader announces that, not a region inserted with its text.
  return <div ref={view} className={editor ? undefined : 'space-y-5'}>
    {editor ? <RoutineEditor store={store} routine={editor.routine} expectedRevision={editor.revision}
    onClose={saved => {
      // A saved new routine is the last one: createRoutine appends it. Its Edit button names it and sits beside Start.
      const added = saved && !editor.routine ? store.getState().data.routines ?? [] : [];
      const id = editor.routine?.id ?? added[added.length - 1]?.id;
      focusNext.current = { control: id ? `edit:${id}` : editor.opener };
      setEditor(null); setNotice({ text: saved ? 'Routine saved.' : '' });
    }} /> : <>
    <PageBack onClick={onHome} />
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div><h1 tabIndex={-1} className="text-3xl font-bold text-white outline-none">Routines</h1><p className="mt-2 text-sm text-slate-400">Your exercise plans, ready for a fresh workout.</p></div>
      {(!state.loaded || !!routines.length) && <button type="button" className="btn-primary" data-routine-control="new" disabled={disabled || routines.length >= 100}
        onClick={() => openEditor({ revision: state.data.revision, opener: 'new' })}>New routine</button>}
    </div>
    <button type="button" className="btn-ghost" data-routine-control="import" disabled={disabled} onClick={() => openSharing({})}>Import routine file</button>
    {sharing && <section aria-label="Routine sharing" className="space-y-3">
      <button type="button" className="btn-ghost" data-routine-control="close-sharing" onClick={() => {
        focusNext.current = { control: sharing.id ? `share:${sharing.id}` : 'import' }; setSharing(null);
      }}>Close routine sharing</button>
      <Suspense fallback={<p role="status">Opening routine sharing…</p>}><RoutineShare key={sharing.id ?? 'import'} store={store} routine={routines.find(routine => routine.id === sharing.id)} /></Suspense>
    </section>}
    </>}
    <LiveStatus message={notice.text} repeat={notice} className="text-sm text-accent" />
    {!editor && (!state.loaded ? <p className="text-slate-400">Open saved workouts to view routines.</p> : <>
      {state.data.active && <div className="rounded-xl border border-accent/20 bg-accent/5 p-4 text-sm text-slate-300">
        <p>Finish or discard the active workout before starting another routine.</p>
        <button type="button" className="mt-2 text-accent underline underline-offset-4" onClick={onResume}>Resume workout</button>
      </div>}
      {!!routines.length && <div className="space-y-3">
        <div><label htmlFor={`${filterId}-search`} className="mb-1 block text-sm text-slate-400">Search routines or exercises</label>
          <input id={`${filterId}-search`} type="search" value={query} onChange={event => setQuery(event.target.value)}
            className="w-full min-w-0 rounded-lg border border-white/15 bg-ink-900 px-3 py-2 text-base text-white" /></div>
        <div><label htmlFor={`${filterId}-sort`} className="mb-1 block text-sm text-slate-400">Sort routines</label>
          <select id={`${filterId}-sort`} value={sort} onChange={event => setSort(event.target.value)}
            className="w-full rounded-lg border border-white/15 bg-ink-900 px-3 py-2 text-base text-white">
            <option value="creation">Creation order</option><option value="name">Name (A–Z)</option>
          </select></div>
        {(query || sort !== 'creation') && <button type="button" className="page-quiet" onClick={() => { setQuery(''); setSort('creation'); }}>Clear routine filters</button>}
        {normalizedQuery && <p className="text-sm text-slate-400">{visibleRoutines.length} of {routines.length} routines match</p>}
      </div>}
      {!routines.length ? <section aria-labelledby="empty-routines-heading" className="empty-state min-w-0">
        <h2 id="empty-routines-heading" className="text-xl font-semibold text-white">No routines yet</h2>
        <p>Save the exercises you do together, with target sets, reps and weights, and start them in one tap.</p>
        <div>
          <button type="button" className="btn-primary" data-routine-control="create" disabled={disabled}
            onClick={() => openEditor({ revision: state.data.revision, opener: 'create' })}>New routine</button>
        </div>
      </section> :
        !visibleRoutines.length ? <p className="text-slate-400">No routines match these filters.</p> :
        <div>{visibleRoutines.map(routine => <section key={routine.id} aria-labelledby={`routine-${routine.id}`} className="page-record">
          <h2 id={`routine-${routine.id}`} className="break-words text-xl font-semibold text-white">{routine.name}</h2>
          <p className="mt-1 text-sm text-slate-400">{countOf(routine.exercises.length, 'exercise')} · weights in {routine.unit}</p>
          <ol role="list" className="my-4 list-inside list-decimal space-y-2 text-sm text-slate-300">{routine.exercises.map(e => <li key={e.id} className="break-words">
            {e.name}{e.targetSets !== undefined && <span className="text-slate-400"> · {unbroken(countOf(e.targetSets, 'set'))}</span>}
            {e.targetReps !== undefined && <span className="text-slate-400"> · {unbroken(countOf(e.targetReps, 'rep'))} per set</span>}
            {e.targetSeconds !== undefined && <span className="text-slate-400"> · {unbroken(durationText(e.targetSeconds))} per set</span>}
            {e.targetWeight !== undefined && <span className="text-slate-400"> · {unbroken(formatWeight(e.targetWeight, routine.unit, { bodyweight: e.bodyweight === true }))}</span>}
            {/* A zero added-load target already reads "Bodyweight". */}
            {e.bodyweight && e.targetWeight !== 0 && <span className="text-slate-400"> · Bodyweight</span>}
            {e.superset !== undefined && <span className="text-accent"> · {supersetNames(routine.exercises).get(e.superset)}</span>}
          </li>)}</ol>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn-primary" aria-label={`Start routine ${routine.name}`} disabled={disabled || !!state.data.active}
              onClick={async () => { if ((await state.startRoutine(routine.id)).ok) onStarted(); }}>Start routine</button>
            <button type="button" className="btn-ghost" aria-label={`Edit routine ${routine.name}`} data-routine-control={`edit:${routine.id}`}
              disabled={disabled} onClick={() => openEditor({ routine, revision: state.data.revision })}>Edit</button>
            <button type="button" className="btn-ghost" aria-label={`Share routine ${routine.name}`} data-routine-control={`share:${routine.id}`}
              disabled={disabled} onClick={() => openSharing({ id: routine.id })}>Share</button>
            <button type="button" className="btn-ghost" aria-label={`Duplicate routine ${routine.name}`} disabled={disabled || routines.length >= 100} onClick={async () => {
              setNotice({ text: '' });
              if (!(await state.duplicateRoutine(routine.id)).ok) return;
              // The save disabled this button, which dropped focus to the page. The copy is appended, like a new
              // routine; a person duplicates to change something, so its Edit button is the next step.
              const copies = store.getState().data.routines ?? [];
              focusNext.current = { control: `edit:${copies[copies.length - 1].id}` };
              setNotice({ text: 'Routine duplicated.' }); setFocusRequest(count => count + 1);
            }}>Duplicate</button>
            <button type="button" className="btn-ghost text-danger" aria-label={`Delete routine ${routine.name}`} disabled={disabled} onClick={async () => {
              if (!window.confirm(`Delete routine ${routine.name}? Existing workouts will stay saved.`) || !(await state.deleteRoutine(routine.id)).ok) return;
              // The heading stays in this view, so focus it directly: the card holding this button is already gone or going.
              setNotice({ text: 'Routine deleted.' }); view.current?.querySelector<HTMLElement>('h1')?.focus();
            }}>Delete</button>
          </div>
        </section>)}</div>}
      {routines.length >= 100 && <p className="text-sm text-slate-400">You have 100 routines. Delete one before creating another.</p>}
    </>)}
    {!editor && <p className="text-xs text-slate-500">Routines are saved on this device. Deleting the app or its data removes them from this device. Targets are plans; only logged sets count as completed work.</p>}
  </div>;
}
