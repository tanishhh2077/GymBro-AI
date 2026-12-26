import { useId, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { buildExerciseLibrary, EXERCISE_EQUIPMENT, searchExerciseLibrary } from '@/core/exerciseCatalog';
import { getExerciseFavorites } from '@/core/exerciseFavorites';
import type { WorkoutData } from '@/types/workout';
import { LiveStatus } from './LiveStatus';
import { countOf } from './trainingDetailText';

interface Props {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  data: WorkoutData;
  children?: ReactNode;
}

export function ExercisePicker({ id, label, value, onChange, data, children }: Props) {
  const searchId = useId();
  const equipmentId = useId();
  const input = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(8);
  const [equipment, setEquipment] = useState('');
  const [favorites] = useState(getExerciseFavorites);
  const favoriteState = useSyncExternalStore(favorites.subscribe, favorites.snapshot, favorites.snapshot);
  // A routine can hold 100 rows, each with a picker. Building the list only for an
  // open panel keeps every keystroke from re-rendering 100 hidden result lists.
  const library = useMemo(() => open ? buildExerciseLibrary(data) : [], [open, data]);
  const matches = open ? searchExerciseLibrary(library, query, equipment, favoriteState.names) : [];
  const custom = query.trim();
  // The last Show more goes once every match is shown, and an unfavorited row can sort past the shown rows; each takes
  // the pressed button away and drops focus to the page. Focus the first newly shown exercise after Show more, and the
  // Favorite button of the row now in that place when an unfavorited row left the list.
  const panel = useRef<HTMLDetailsElement>(null);
  const focusAfter = useRef<{ row: number; button: 'first' | 'last' } | null>(null);
  useLayoutEffect(() => {
    const next = focusAfter.current;
    if (!next) return;
    focusAfter.current = null;
    if (next.button === 'last' && document.activeElement !== document.body) return;
    const rows = panel.current?.querySelectorAll('li');
    if (rows?.length) rows[Math.min(next.row, rows.length - 1)].querySelector<HTMLButtonElement>(`button:${next.button}-child`)?.focus();
  });
  function choose(name: string) {
    onChange(name); setQuery(''); setLimit(8); setOpen(false);
    input.current?.focus();
  }
  return <div className="min-w-0">
    <label htmlFor={id} className="text-sm text-slate-300">{label}</label>
    {/* The field starts at 12rem so an action beside it wraps below it on a narrow phone instead of squeezing it. */}
    <div className="mt-1 flex flex-wrap gap-2">
      <input ref={input} id={id} required maxLength={80} placeholder="e.g. Squat" value={value} onChange={event => onChange(event.target.value)}
        className="min-w-0 flex-[1_1_12rem] rounded-lg border border-white/15 bg-ink-900 px-3 py-2 text-base text-white" />
      {children}
    </div>
    {/* The summary click sets the state at once; the native toggle event arrives a task
        later and only catches openings the browser makes by itself. */}
    <details ref={panel} open={open} onToggle={event => setOpen(event.currentTarget.open)} className="mt-2 rounded-lg border border-white/10 px-3 py-2">
      <summary className="cursor-pointer py-1 text-sm text-accent"
        onClick={event => { event.preventDefault(); setOpen(current => !current); }}>Browse exercise library</summary>
      {open && <div className="space-y-3 pt-3">
        <div><label htmlFor={searchId} className="text-xs text-slate-400">Search exercise library</label>
          <input id={searchId} type="search" maxLength={80} value={query} placeholder="Name, equipment or muscle group"
            className="mt-1 w-full rounded-lg border border-white/15 bg-ink-950 px-3 py-2 text-base text-white"
            onChange={event => { setQuery(event.target.value); setLimit(8); }}
            onKeyDown={event => { if (event.key === 'Enter') event.preventDefault(); }} /></div>
        <div><label htmlFor={equipmentId} className="text-xs text-slate-400">Filter built-in equipment</label>
          <select id={equipmentId} value={equipment} onChange={event => { setEquipment(event.target.value); setLimit(8); }}
            className="mt-1 w-full rounded-lg border border-white/15 bg-ink-950 px-3 py-2 text-base text-white">
            <option value="">All equipment</option>
            {EXERCISE_EQUIPMENT.map(item => <option key={item} value={item}>{item}</option>)}
          </select></div>
        <p className="text-xs text-slate-400">Custom exercises stay searchable with any filter. Favorites appear first among matches and stay on this device, outside backups and sync.</p>
        {/* Every favorite tap publishes a new snapshot, so a notice still standing from the last tap is said again. */}
        <LiveStatus message={favoriteState.notice} repeat={favoriteState} className="text-xs text-warn" />
        <p role="status" className="text-xs text-slate-400">Showing {Math.min(limit, matches.length)} of {countOf(matches.length, 'matching exercise')}.</p>
        <ul role="list" className="divide-y divide-white/10">{matches.slice(0, limit).map(exercise => <li key={exercise.name} className="flex items-center gap-2">
          <button type="button" aria-label={`Use ${exercise.name}`} onClick={() => choose(exercise.name)}
            className="block min-w-0 flex-1 rounded-md px-1 py-3 text-left hover:bg-white/5 focus-visible:outline focus-visible:outline-accent">
            <span className="block break-words text-sm font-semibold text-white">{exercise.name}</span>
            <span className="mt-1 block text-xs text-slate-400">{exercise.source === 'Built-in' ? `${exercise.muscle} · ${exercise.equipment}` : exercise.source}</span>
          </button>
          <button type="button" aria-label={`${favoriteState.names.includes(exercise.name) ? 'Unfavorite' : 'Favorite'} ${exercise.name}`}
            aria-pressed={favoriteState.names.includes(exercise.name)} onClick={() => {
              focusAfter.current = { row: matches.slice(0, limit).indexOf(exercise), button: 'last' }; favorites.toggle(exercise.name);
            }}
            className="min-h-11 min-w-11 shrink-0 rounded-lg text-xl text-accent hover:bg-white/5 focus-visible:outline focus-visible:outline-accent">
            <span aria-hidden="true">{favoriteState.names.includes(exercise.name) ? '★' : '☆'}</span>
          </button>
        </li>)}</ul>
        {matches.length > limit && <button type="button" className="btn-ghost" onClick={() => {
          focusAfter.current = { row: limit, button: 'first' }; setLimit(current => current + 8);
        }}>Show more exercises</button>}
        {!matches.length && <p className="text-sm text-slate-400">No matching exercise. You can use your own name.</p>}
        {custom && !library.some(exercise => exercise.name === custom) && <button type="button" className="btn-ghost max-w-full text-left"
          onClick={() => choose(custom)}>
          <span className="min-w-0 break-words">Use “{custom}” as a custom exercise</span>
        </button>}
      </div>}
    </details>
  </div>;
}
