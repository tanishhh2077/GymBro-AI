import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useStore } from 'zustand';
import { mergeWorkoutBackup, type BackupMerge } from '@/core/workoutBackup';
import { readWorkoutImport } from '@/core/workoutImportFile';
import { formatWeight } from '@/core/weightDisplay';
import type { WorkoutImport as ImportResult } from '@/core/workoutImport';
import type { WeightUnit, WorkoutData } from '@/types/workout';
import type { WorkoutStore } from '@/store/useWorkoutStore';
import { LiveStatus } from './LiveStatus';
import { countOf } from './trainingDetailText';
import { useDroppedInput } from './useDroppedInput';

// The offset is a whole number of minutes, often negative. Typing "-" over a selected offset leaves the field empty,
// which the watch cannot tell from a retype, so the advice is to delete the offset rather than type over it.
const OFFSET_DROPPED_TEXT = 'A typed character was not accepted, so this offset may be wrong. Delete it and type it again as a whole number of minutes.';

interface Preview { result: ImportResult; source: WorkoutData; merge: BackupMerge; filename: string }
export function WorkoutImport({ store, onClose }: { store: WorkoutStore; onClose: () => void }) {
  const state = useStore(store);
  const [unit, setUnit] = useState<WeightUnit | ''>('');
  const [offset, setOffset] = useState('');
  // A dropped comma turns "-3,60" into -360, which passes the whole-number check; a dropped character raises no input
  // event, so it can also follow a preview without clearing it.
  const dropped = useDroppedInput();
  const offsetFlagged = dropped.flagged('offset');
  function offsetRefused(action: string) {
    if (!dropped.blocked('offset')) return false;
    setError(`${action}. Retype the flagged UTC offset first.`);
    document.getElementById('workout-import-offset')?.focus();
    return true;
  }
  const [preview, setPreview] = useState<Preview | null>(null);
  const [acknowledged, setAcknowledged] = useState(false);
  const [reading, setReading] = useState(false);
  const [error, setError] = useState(''); const [notice, setNotice] = useState('');
  const reader = useRef<AbortController | null>(null), mounted = useRef(false), watched = useRef(store);
  // Import additions places focus itself once its save ends.
  const previewBox = useRef<HTMLDivElement>(null), saving = useRef(false);
  const available = state.loaded && !state.needsReload;
  const noticeMessage = reading ? 'Reading CSV…' : notice;
  const blocked = !available || state.busy || reading;
  function clear() { reader.current?.abort(); reader.current = null; setReading(false); setPreview(null); setAcknowledged(false); }
  // Opening this screen, Cancel import preview and Import additions take away the pressed button (an import disables
  // it first), which leaves focus on the page. Focus this screen's heading, or the saved message after an import.
  // A preview that is ready takes focus too, as on the Backup screen, but only if focus is still on the file field or
  // was lost: the unit and offset fields stay usable while a large file is read. Each request is a new object, so a
  // repeat still runs.
  const [focusTo, setFocusTo] = useState<{ target: 'heading' | 'notice' | 'preview'; ifLost?: boolean }>({ target: 'heading' });
  const heading = useRef<HTMLHeadingElement>(null), noticeText = useRef<HTMLParagraphElement>(null);
  const previewHeading = useRef<HTMLHeadingElement>(null), fileInput = useRef<HTMLInputElement>(null);
  useLayoutEffect(() => {
    const active = document.activeElement;
    if (focusTo.ifLost && active && active !== document.body && active !== fileInput.current) return;
    ({ heading, notice: noticeText, preview: previewHeading })[focusTo.target].current?.focus();
  }, [focusTo]);
  useEffect(() => {
    mounted.current = true; watched.current = store;
    const unsubscribe = store.subscribe((next, previous) => {
      if (next.busy || next.needsReload || next.data !== previous.data) {
        // Closing the preview takes away its focused heading or button, which would leave focus on the page.
        if (!saving.current && previewBox.current?.contains(document.activeElement)) setFocusTo({ target: 'heading' });
        reader.current?.abort(); reader.current = null; setReading(false); setPreview(null); setAcknowledged(false);
      }
    });
    // Abort without clearing reader, so choose() can tell this cleanup from a newer choice or a reset. The cleanup
    // also runs while the screen stays (StrictMode's development replay, or a new store), and then choose() must end
    // the read itself.
    return () => { mounted.current = false; unsubscribe(); reader.current?.abort(); };
  }, [store]);
  async function choose(file: File) {
    clear(); setError(''); setNotice('');
    if (offsetRefused('CSV not read')) return;
    if (offset.trim() === '' || !/^-?\d+$/.test(offset)) { setError('Enter the source UTC offset in minutes before choosing a file. For UTC use 0; Chicago standard time is -360.'); return; }
    const controller = new AbortController(); reader.current = controller; setReading(true);
    try {
      const result = await readWorkoutImport(file, { ...(unit ? { unit } : {}), utcOffsetMinutes: Number(offset) }, controller.signal);
      if (!mounted.current || reader.current !== controller) return;
      // The cleanup may abort after the file was already read.
      if (controller.signal.aborted) throw new DOMException('Import selection cancelled', 'AbortError');
      const current = store.getState();
      if (!current.loaded || current.needsReload || current.busy) throw new Error('Reload saved workouts, then choose the CSV again.');
      setPreview({ result, source: current.data, merge: mergeWorkoutBackup(current.data, result.backup, 'csv'), filename: file.name });
      setFocusTo({ target: 'preview', ifLost: true });
    } catch (failure) {
      if (!mounted.current || reader.current !== controller) return;
      if (!controller.signal.aborted) setError(failure instanceof Error ? failure.message : 'The CSV could not be opened.');
      // Only the effect cleanup aborts and leaves this read current, and the screen is still here. With the same store
      // nothing the preview depends on changed, so read the person's choice again; a new store means other records.
      else if (watched.current === store) void choose(file);
      else setError('Saved workouts changed while the CSV was being read. Choose the CSV again.');
    } finally { if (mounted.current && reader.current === controller) { reader.current = null; setReading(false); } }
  }
  async function save() {
    if (!preview || blocked || !acknowledged) return;
    if (offsetRefused('Import not saved')) return;
    const current = store.getState();
    if (current.data !== preview.source || current.busy || current.needsReload) {
      clear(); setError('Saved records changed. Choose the CSV again.'); setFocusTo({ target: 'heading' }); return;
    }
    saving.current = true;
    const result = await current.restoreBackup(preview.result.backup, preview.source.revision, 'csv').finally(() => { saving.current = false; });
    if (!mounted.current) return;
    if (result.ok) { clear(); setNotice('Imported workout additions saved on this device.'); }
    // A store failure already shows in the page alert; repeat only a refusal the store did not report.
    else if (!store.getState().error) setError(result.message);
    setFocusTo({ target: result.ok ? 'notice' : 'heading' });
  }
  return <section className="space-y-4" aria-labelledby="workout-import-title">
    <button type="button" className="btn-ghost" onClick={onClose}>Back to backup and restore</button>
    {/* The importer replaces the Backup screen, so its title is the screen's h1. font-sans and the tracking keep the
      look it had as an h2, instead of the screen-title face index.css gives every h1 in main. */}
    <h1 ref={heading} id="workout-import-title" tabIndex={-1} className="font-sans text-xl font-semibold tracking-[-0.02em] text-white outline-none">Import workout CSV</h1>
    <p className="text-sm text-slate-400">Local processing only. Supports English Strong legacy CSV, Hevy weight_lbs exports and FitNotes Android 25.1 CSV with Weight and Weight Unit columns. Metric Hevy, newer Strong and other FitNotes variants are unsupported.</p>
    <p className="text-sm text-slate-400">Only external-load weight-and-reps sets are supported. Bodyweight, assisted, timed and distance sets stop the entire import. No records are saved until you confirm the preview.</p>
    {/* On the screen while workouts are available too, so a reload becoming necessary is announced. */}
    <LiveStatus message={available ? '' : 'Reload saved workouts to import.'} />
    <label className="block text-sm">Strong file weight unit
      <select aria-label="Strong file weight unit" className="mt-2 w-full min-w-0 rounded-lg border border-white/15 bg-ink-900 px-3 py-2 text-base text-white disabled:opacity-60" value={unit} disabled={state.busy} onChange={event => { clear(); setUnit(event.target.value as WeightUnit | ''); }}>
        <option value="">Choose if importing Strong</option><option value="kg">kg</option><option value="lb">lb</option>
      </select>
    </label>
    <label className="block text-sm">Source UTC offset in minutes
      <input id="workout-import-offset" aria-label="Source UTC offset in minutes" className="mt-2 w-full min-w-0 rounded-lg border border-white/15 bg-ink-900 px-3 py-2 text-base text-white disabled:opacity-60" type="number" min={-840} max={840} step={1} value={offset} disabled={state.busy}
        ref={dropped.watch('offset')} aria-invalid={offsetFlagged || undefined} aria-describedby={offsetFlagged ? 'workout-import-offset-dropped' : undefined}
        onChange={event => { clear(); setOffset(event.target.value); }} />
    </label>
    {offsetFlagged && <p id="workout-import-offset-dropped" role="alert" className="text-xs text-warn">{OFFSET_DROPPED_TEXT}</p>}
    <p className="text-xs text-slate-400">For example, UTC is 0 and Chicago standard time is -360. A fixed offset cannot recover daylight-saving changes across a long export. FitNotes date-only rows use midnight at this offset and have unknown duration.</p>
    <label htmlFor="workout-import-file" className="block text-sm">Choose workout CSV file</label>
    {/* The whole input opens the picker, so it and its button keep 44 px. Same classes as the backup file picker. */}
    <input ref={fileInput} id="workout-import-file" type="file" accept=".csv,text/csv" disabled={!available || state.busy}
      className="block min-h-11 w-full min-w-0 max-w-full rounded-lg text-sm text-slate-300 disabled:opacity-40 file:mr-3 file:min-h-11 file:rounded-lg file:border file:border-solid file:border-white/[.16] file:bg-transparent file:px-4 file:py-2.5 file:text-sm file:font-semibold file:text-slate-200 file:enabled:hover:bg-white/5 file:enabled:active:bg-white/5"
      onChange={event => { const files = Array.from(event.currentTarget.files ?? []); event.currentTarget.value = '';
        if (!files.length) return;
        if (files.length !== 1) { clear(); setError('Choose one CSV file at a time.'); return; } void choose(files[0]); }} />
    <p className="text-xs text-slate-400">One UTF-8 CSV, up to 4 MiB and 10000 set rows. Saved-library limits also apply. Re-importing the same source sessions skips identical records; changed sessions conflict. Imports from different apps can duplicate the same real workout.</p>
    {/* Visually hidden while empty, as in LiveStatus, so it adds no gap; it stays mounted so its messages are announced. */}
    <p ref={noticeText} role="status" aria-live="polite" tabIndex={-1} className={noticeMessage ? 'outline-none' : 'sr-only'}>{noticeMessage}</p>
    {error && <p role="alert" className="break-words text-warn">{error}</p>}
    {preview && <div ref={previewBox} className="card space-y-3 p-4">
      <h2 ref={previewHeading} tabIndex={-1} className="font-semibold outline-none">Import preview</h2>
      <p className="break-all">{preview.filename} — {preview.result.format}</p>
      <p>{countOf(preview.merge.addedWorkouts, 'completed workout')} to add; {countOf(preview.merge.duplicates, 'identical workout')} skipped; {countOf(preview.result.sets, 'set')} in file.</p>
      <ul role="list" className="list-disc space-y-2 pl-5 text-sm">{preview.result.warnings.map(warning => <li key={warning}>{warning}</li>)}</ul>
      {/* The start in local time, the zone History uses; a UTC instant can fall on another day than the source recorded.
        History lists a workout by its finish, so the label says this is the start. */}
      <details><summary>Review all imported workouts and sets</summary>
        {preview.result.backup.data.history.map(workout => <div key={workout.id} className="my-3 text-sm"><p className="font-semibold">{workout.name} — Started {new Date(workout.startedAt).toLocaleString()} ({workout.unit})</p>
          {workout.exercises.map(exercise => <p key={exercise.id}>{exercise.name}: {exercise.sets.map(set => `${formatWeight(set.weight, workout.unit)} × ${set.reps}${set.kind === 'warmup' ? ' (warm-up)' : ''}${set.rpe ? ` RPE ${set.rpe}` : ''}`).join('; ')}</p>)}
        </div>)}
      </details>
      {preview.merge.addedWorkouts === 0 ? <p>These imported records are already on this device.</p> :
        <label className="block text-sm"><input type="checkbox" checked={acknowledged} onChange={event => setAcknowledged(event.target.checked)} /> I reviewed the units, times and warnings. All included exercises use external loads.</label>}
      {/* A gap, not a margin on the second button, so a button that wraps onto its own line starts at the edge. */}
      <div className="flex flex-wrap gap-2">
        {preview.merge.addedWorkouts > 0 && <button type="button" className="btn-primary" disabled={blocked || !acknowledged} onClick={() => { void save(); }}>Import additions</button>}
        <button type="button" className="btn-ghost" onClick={() => { clear(); setFocusTo({ target: 'heading' }); }}>Cancel import preview</button>
      </div>
    </div>}
  </section>;
}
