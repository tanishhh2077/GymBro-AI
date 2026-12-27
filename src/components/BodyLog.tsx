import { useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useStore } from 'zustand';
import { bodyLogNewestFirst } from '@/core/bodyLog';
import { plainNumber } from '@/core/weightDisplay';
import { BODY_MEASUREMENT_NAMES } from '@/core/workouts';
import type { WorkoutStore } from '@/store/useWorkoutStore';
import type { BodyEntry, BodyMeasurementName } from '@/types/body';
import { BodyEntryForm, type BodyEntryEditing } from './BodyEntryForm';
import { BodyTrendChart } from './BodyTrendChart';
import { useConfirmLeave } from './unsavedChanges';
import { useClearRefusalOnReload } from './useClearRefusalOnReload';
import { weightParts } from './weightText';

const BODY_MEASUREMENT_KEYS = BODY_MEASUREMENT_NAMES;

const BODY_MEASUREMENT_LABELS: Record<BodyMeasurementName, string> = {
  neck: 'Neck',
  chest: 'Chest',
  waist: 'Waist',
  hips: 'Hips',
  leftArm: 'Left arm',
  rightArm: 'Right arm',
  leftThigh: 'Left thigh',
  rightThigh: 'Right thigh',
};

function toDateInputValue(epochMs: number): string {
  const d = new Date(epochMs);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * The name an entry's row, buttons and delete question use. Entries may share a date, and then the date alone would
 * give two rows' Edit buttons one name and ask "Delete ... for 2026-12-24?" without saying which, so a shared date
 * also names what the entry records.
 */
function entryName(entry: BodyEntry, sharedDate: boolean): string {
  const date = toDateInputValue(entry.date);
  if (!sharedDate) return date;
  const values = [
    entry.weight !== undefined && entry.unit !== undefined ? weightParts(entry.weight, entry.unit).text : '',
    ...BODY_MEASUREMENT_KEYS.filter(k => entry.measurements?.[k] !== undefined)
      .map(k => `${BODY_MEASUREMENT_LABELS[k].toLowerCase()} ${plainNumber(entry.measurements![k]!)} ${entry.lengthUnit}`),
  ].filter(Boolean);
  return [date, ...values].join(', ');
}

export function BodyLog({
  store,
  onHome,
}: {
  readonly store: WorkoutStore;
  readonly onHome: () => void;
}) {
  const state = useStore(store);
  const titleId = useId();
  const entriesId = useId();
  const confirmLeave = useConfirmLeave();

  const [editing, setEditing] = useState<BodyEntryEditing | null>(null);
  // `warn` marks a store failure or a dropped edit, which reads in the warning colour rather than the accent.
  const [notice, setNotice] = useState<{ text: string; warn?: boolean }>({ text: '' });
  const refusedDelete = useClearRefusalOnReload(store, message => setNotice(current => current.text === message ? { text: '' } : current));

  // Before the library opens its entries are unknown, and until a failed save is reloaded the store refuses edits,
  // so a form opened then would lose what was typed. While a save runs the store refuses the next one too.
  const writable = state.loaded && !state.needsReload && !state.busy;

  const entries = useMemo(
    () => bodyLogNewestFirst(state.data.bodyLog ?? []),
    [state.data.bodyLog]
  );
  const sharedDates = useMemo(() => {
    const seen = new Set<string>(), shared = new Set<string>();
    for (const entry of entries) {
      const date = toDateInputValue(entry.date);
      if (seen.has(date)) shared.add(date); else seen.add(date);
    }
    return shared;
  }, [entries]);
  const nameOf = (entry: BodyEntry) => entryName(entry, sharedDates.has(toDateInputValue(entry.date)));

  // Opening or closing the form and deleting an entry take away the pressed button, which leaves focus on the page.
  // Closing returns focus to the button that opened the form (the entry's Edit, or Add entry). Deleting focuses the
  // entry now in that place, the one before it, or the Entries heading once none is left.
  const section = useRef<HTMLElement>(null);
  const focusNext = useRef<{ to: 'edit' | 'row'; id?: string } | null>(null);
  useLayoutEffect(() => {
    const next = focusNext.current;
    if (!next) return;
    focusNext.current = null;
    const entry = (id?: string) => id ? [...section.current?.querySelectorAll<HTMLElement>('[data-entry-id]') ?? []].find(el => el.dataset.entryId === id) : undefined;
    const target = next.to === 'row' ? entry(next.id) ?? section.current?.querySelector<HTMLElement>('h2')
      : entry(next.id)?.querySelector<HTMLElement>('[data-entry-action="edit"]') ?? section.current?.querySelector<HTMLElement>('[data-entry-action="add"]');
    target?.focus();
  }, [editing, entries]);

  function handleHome() {
    if (confirmLeave()) onHome();
  }

  function open(entry?: BodyEntry) {
    setNotice({ text: '' });
    setEditing({
      id: entry?.id ?? null,
      revision: state.data.revision,
      entry,
    });
  }

  async function remove(entry: BodyEntry) {
    if (!window.confirm(`Delete body log entry for ${nameOf(entry)}?`)) return;
    // Asked before the save, because the list can render without the entry before the await resumes.
    const at = entries.findIndex(e => e.id === entry.id);
    focusNext.current = { to: 'row', id: (entries[at + 1] ?? entries[at - 1])?.id };
    // Emptied first so a second "Body log entry deleted." is a change the status region announces.
    setNotice({ text: '' });
    const result = await store.getState().deleteBodyEntry(entry.id);
    if (!result.ok) focusNext.current = null;
    setNotice(result.ok ? { text: 'Body log entry deleted.' } : { text: refusedDelete(result.message), warn: true });
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={handleHome}
          className="text-sm font-medium text-accent underline underline-offset-4"
          aria-label="Back to Workout"
        >
          Back to Workout
        </button>
      </div>

      <header>
        <h1 id={titleId} className="text-3xl font-bold text-white">
          Body log
        </h1>
        <p className="mt-2 text-sm text-slate-400">
          Track body weight and tape measurements over time. Values are stored in their entered units without conversion.
        </p>
      </header>

      {/* Screen readers announce a status region's text changes, not a region inserted with its text, so it stays
          mounted. Empty, it is taken out of the layout so the spacing between header and entries does not change. */}
      <p role="status" aria-live="polite" className={!notice.text ? 'sr-only' : notice.warn ? 'text-sm text-warn' : 'text-sm text-accent'}>
        {notice.text}
      </p>

      {/* With nothing logged, an empty trend would only repeat the list's empty state. */}
      {entries.length > 0 && <BodyTrendChart entries={state.data.bodyLog ?? []} />}

      {/* The form lives inside Entries so its own heading sits one level below this section's. */}
      <section ref={section} aria-labelledby={entriesId} className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id={entriesId} tabIndex={-1} className="text-xl font-semibold text-white outline-none">Entries</h2>
          {!editing && (
            <button
              type="button"
              className="btn-primary"
              data-entry-action="add"
              disabled={!writable}
              onClick={() => open()}
            >
              Add entry
            </button>
          )}
        </div>
        {editing && (
          <BodyEntryForm
            key={`${editing.id ?? 'new'}:${editing.revision}`}
            store={store}
            editing={editing}
            onReopen={() => {
              const saved = store.getState().data.bodyLog?.find(e => e.id === editing.id);
              if (saved) {
                open(saved);
              } else {
                focusNext.current = { to: 'edit' };
                setEditing(null);
                setNotice({ text: 'This body log entry was deleted on another screen.', warn: true });
              }
            }}
            onClose={saved => {
              focusNext.current = { to: 'edit', id: editing.id ?? undefined };
              setEditing(null);
              if (saved) setNotice({ text: 'Body log entry saved.' });
            }}
          />
        )}
        {!state.loaded ? (
          <p className="text-sm text-slate-400">Open saved workouts to view the body log.</p>
        ) : entries.length === 0 ? (
          <p className="text-sm text-slate-400">No body log entries yet.</p>
        ) : (
          <ul role="list" className="divide-y divide-white/10 border-t border-white/10">
            {entries.map(entry => (
              <li key={entry.id}>
                <BodyEntryRow
                  entry={entry}
                  name={nameOf(entry)}
                  disabled={!writable}
                  onEdit={!editing ? () => open(entry) : undefined}
                  onDelete={!editing ? () => void remove(entry) : undefined}
                />
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

export default BodyLog;

function BodyEntryRow({
  entry,
  name,
  disabled,
  onEdit,
  onDelete,
}: {
  readonly entry: BodyEntry;
  /** The date, and what the entry records when another entry shares its date. */
  readonly name: string;
  readonly disabled?: boolean;
  readonly onEdit?: () => void;
  readonly onDelete?: () => void;
}) {
  const formattedDate = new Date(entry.date).toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });

  const weightInfo = entry.weight !== undefined && entry.unit !== undefined
    ? weightParts(entry.weight, entry.unit)
    : null;

  const measurementsList = entry.measurements && entry.lengthUnit
    ? BODY_MEASUREMENT_KEYS.filter(k => entry.measurements?.[k] !== undefined).map(k => ({
        key: k,
        label: BODY_MEASUREMENT_LABELS[k],
        value: entry.measurements![k]!,
        unit: entry.lengthUnit,
      }))
    : [];

  return (
    <article aria-label={`Body log entry for ${name}`} data-entry-id={entry.id} tabIndex={-1}
      className="min-w-0 space-y-2 rounded-lg py-4 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent">
      <div className="flex items-start justify-between gap-3">
        <h3 className="shrink-0 pt-1 font-semibold text-white">{formattedDate}</h3>
        {weightInfo && (
          // A logged weight can run to 20 decimals, which at 360 px with Larger text is wider than the row beside its date.
          <p className="min-w-0 text-right [overflow-wrap:anywhere]">
            <span className="sr-only">Weight: </span>
            <span className="figure block text-2xl leading-tight text-white">{weightInfo.text}</span>
            {weightInfo.alternate && (
              <span className="block text-xs text-slate-400">≈ {weightInfo.alternate}</span>
            )}
          </p>
        )}
      </div>

      {measurementsList.length > 0 && (
        <p className="flex flex-wrap gap-x-4 gap-y-1 text-sm tabular-nums text-slate-200">
          {measurementsList.map(m => (
            <span key={m.key}>
              <span className="text-slate-400">{m.label}: </span>
              {plainNumber(m.value)} {m.unit}
            </span>
          ))}
        </p>
      )}

      {entry.note && (
        <p className="break-words whitespace-pre-wrap text-sm text-slate-300">
          <span className="sr-only">Note: </span>
          {entry.note}
        </p>
      )}

      {(onEdit || onDelete) && (
        <div className="-ml-2 flex gap-1">
          {onEdit && (
            <button
              type="button"
              className="rounded-lg px-2 text-sm font-medium text-accent transition-colors hover:bg-white/5 active:bg-white/10 disabled:pointer-events-none disabled:opacity-40"
              aria-label={`Edit entry for ${name}`}
              data-entry-action="edit"
              disabled={disabled}
              onClick={onEdit}
            >
              Edit
            </button>
          )}
          {onDelete && (
            <button
              type="button"
              className="rounded-lg px-2 text-sm font-medium text-slate-400 transition-colors hover:bg-white/5 active:bg-white/10 disabled:pointer-events-none disabled:opacity-40"
              aria-label={`Delete entry for ${name}`}
              disabled={disabled}
              onClick={onDelete}
            >
              Delete
            </button>
          )}
        </div>
      )}
    </article>
  );
}
