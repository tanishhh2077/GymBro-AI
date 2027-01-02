import { lazy, Suspense, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useStore } from 'zustand';
import { createWorkoutBackup, mergeWorkoutBackup, type BackupMerge, type WorkoutBackup as BackupFile } from '@/core/workoutBackup';
import { readWorkoutBackup } from '@/core/workoutBackupFile';
import { WorkoutError } from '@/core/workouts';
import { saveWorkoutBackup, saveWorkoutCsv } from '@/mobile/workoutBackupExport';
import type { WorkoutStore } from '@/store/useWorkoutStore';
import type { WorkoutData } from '@/types/workout';

import { BackupBodyNoteCounts } from './BackupBodyNoteCounts';
import { BackupReminder } from './BackupReminder';
import { StorageProtectionNote } from './StorageProtectionNote';
import { dayTimeText } from '@/core/dateText';
import { PageBack } from './PageBack';
import { ReadMore } from './ReadMore';

const WorkoutImport = lazy(() => import('./WorkoutImport').then(module => ({ default: module.WorkoutImport })));

/** Names listed in the preview before the rest are only counted. */
const DIFFERING_SHOWN = 5;
interface Preview { backup: BackupFile; source: WorkoutData; merge: BackupMerge; filename: string }

export function WorkoutBackup({ store, onHome }: { store: WorkoutStore; onHome: () => void }) {
  const state = useStore(store);
  const [importing, setImporting] = useState(false);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [reading, setReading] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const reader = useRef<AbortController | null>(null);
  const mounted = useRef(false);
  const watched = useRef(store);
  const exportPending = useRef(false);
  const previewBox = useRef<HTMLElement>(null);
  // Restore additions places focus itself once its save ends.
  const restoring = useRef(false);
  const available = state.loaded && !state.needsReload;
  const blocked = !available || state.busy || reading || exporting;
  const noticeMessage = reading ? 'Reading backup…' : notice;
  // Cancel preview, Restore additions and the importer's Back take away the pressed button (a restore disables it
  // first), which leaves focus on the page. Focus the saved message after a restore, the restore heading after Cancel
  // or a failed restore, and Import workout CSV after Back. A preview that is ready takes focus too: the status region
  // only empties when the read ends, and on a phone the preview opens below the screen's edge. The other controls stay
  // usable while a large file is read, so the preview takes focus only if focus is still on the file field or was lost.
  // Each request is a new object, so a repeat still runs.
  const [focusTo, setFocusTo] = useState<{ target: 'restore' | 'notice' | 'import' | 'preview'; ifLost?: boolean } | null>(null);
  const restoreHeading = useRef<HTMLHeadingElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const previewHeading = useRef<HTMLHeadingElement>(null);
  const noticeText = useRef<HTMLParagraphElement>(null);
  const importButton = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    const active = document.activeElement;
    if (!focusTo || (focusTo.ifLost && active && active !== document.body && active !== fileInput.current)) return;
    ({ restore: restoreHeading, notice: noticeText, import: importButton, preview: previewHeading })[focusTo.target].current?.focus();
  }, [focusTo]);

  useEffect(() => {
    mounted.current = true; watched.current = store;
    // Observe load start synchronously, even if React batches busy true/false.
    const unsubscribe = store.subscribe((next, previous) => {
      if (next.busy || next.needsReload || next.data !== previous.data) {
        reader.current?.abort(); reader.current = null;
        // Closing the preview takes away its focused heading or button, which would leave focus on the page.
        if (!restoring.current && previewBox.current?.contains(document.activeElement)) setFocusTo({ target: 'restore' });
        setReading(false); setPreview(null);
      }
    });
    // Abort without clearing reader, so choose() can tell this cleanup from a newer choice or a reset. The cleanup
    // also runs while the screen stays (StrictMode's development replay, or a new store), and then choose() must end
    // the read itself.
    return () => { mounted.current = false; unsubscribe(); reader.current?.abort(); };
  }, [store]);

  async function choose(file: File) {
    reader.current?.abort();
    const controller = new AbortController();
    reader.current = controller;
    setReading(true); setPreview(null); setError(''); setNotice('');
    try {
      const backup = await readWorkoutBackup(file, controller.signal);
      if (!mounted.current || reader.current !== controller) return;
      // The cleanup may abort after the file was already read.
      if (controller.signal.aborted) throw new DOMException('Backup selection cancelled', 'AbortError');
      const current = store.getState();
      if (!current.loaded || current.needsReload || current.busy) {
        throw new WorkoutError('validation', 'Reload saved workouts, then choose the backup again.');
      }
      setPreview({ backup, source: current.data, merge: mergeWorkoutBackup(current.data, backup), filename: file.name });
      setFocusTo({ target: 'preview', ifLost: true });
    } catch (failure) {
      if (!mounted.current || reader.current !== controller) return;
      if (!controller.signal.aborted) setError(failure instanceof Error ? failure.message : 'The backup could not be opened. Choose it again.');
      // Only the effect cleanup aborts and leaves this read current, and the screen is still here. With the same store
      // nothing the preview depends on changed, so read the person's choice again; a new store means other records.
      else if (watched.current === store) void choose(file);
      else setError('Saved workouts changed while the backup was being read. Choose the backup again.');
    } finally {
      if (mounted.current && reader.current === controller) { reader.current = null; setReading(false); }
    }
  }

  async function exportRecords(format: 'json' | 'csv' = 'json') {
    if (blocked || exportPending.current) return false;
    exportPending.current = true;
    setExporting(true); setError(''); setNotice('');
    try {
      const data = store.getState().data;
      const mode = await (format === 'csv' ? saveWorkoutCsv(data, Date.now()) : saveWorkoutBackup(createWorkoutBackup(data, Date.now())));
      const notices = {
        csv: { download: 'CSV download requested. Check your downloads for the file.',
          share: 'CSV share sheet closed. Check your chosen destination for the file.' },
        json: { download: 'Download requested. Keep the JSON file for recovery.',
          share: 'Backup share sheet closed. Keep your saved file for recovery.' },
      };
      if (mounted.current) setNotice(notices[format][mode]);
      return true;
    } catch (failure) {
      if (mounted.current) setError(failure instanceof WorkoutError ? failure.message :
        `${format === 'csv' ? 'CSV' : 'Backup'} export was not confirmed. Try again when ready.`);
      return false;
    } finally { exportPending.current = false; if (mounted.current) setExporting(false); }
  }

  async function restore() {
    if (!preview || blocked) return;
    if (store.getState().data !== preview.source) {
      setPreview(null); setError('Saved records changed. Choose the backup again.'); setFocusTo({ target: 'restore' }); return;
    }
    restoring.current = true;
    const result = await store.getState().restoreBackup(preview.backup, preview.source.revision).finally(() => { restoring.current = false; });
    if (!mounted.current) return;
    if (result.ok) { setPreview(null); setNotice('Backup additions saved on this device.'); }
    else if (!store.getState().error) setError(result.message);
    setFocusTo({ target: result.ok ? 'notice' : 'restore' });
  }

  if (importing) return <Suspense fallback={<p role="status">Opening CSV import…</p>}>
    <WorkoutImport store={store} onClose={() => { setImporting(false); setFocusTo({ target: 'import' }); }} />
  </Suspense>;

  return <div className="space-y-6">
    <PageBack onClick={onHome} />
    <div>
      <h1 className="text-3xl font-bold text-white">Backup and restore</h1>
      <p className="mt-2 text-sm text-slate-400">Keep a recovery copy of your workouts, routines, goals, body log and exercise notes.</p>
    </div>
    {!available && <p className="text-slate-400">Reload saved workouts to use backup and restore.</p>}
    <section aria-labelledby="backup-export-title" className="card space-y-3 p-4 sm:p-5">
      <h2 id="backup-export-title" className="text-lg font-semibold text-white">Save a backup</h2>
      <ReadMore title="What the file holds">
        <p>Includes completed workouts, routines, goals, body log, exercise notes and your active workout. The file contains readable JSON workout records.</p>
        <p>Your browser downloads the file. In the installed app, choose a destination in the share sheet, such as Save to Files. Keep the file somewhere you trust.</p>
      </ReadMore>
      <StorageProtectionNote />
      <button type="button" className="btn-primary" disabled={blocked} onClick={() => { void exportRecords(); }}>{exporting ? 'Opening export…' : 'Export backup'}</button>
    </section>
    <section aria-labelledby="backup-import-title" className="card min-w-0 space-y-3 p-4 sm:p-5">
      <h2 ref={restoreHeading} id="backup-import-title" tabIndex={-1} className="text-lg font-semibold text-white outline-none">Restore from a file</h2>
      {/* Matches mergeWorkoutBackup: additive only, saved records win, and a stop on a different active workout. */}
      <p className="text-sm text-slate-400">Restoring adds records from the backup and never changes or deletes what is already saved here. You review the additions before anything is saved.</p>
      <ReadMore title="When records are the same or differ">
        <p>Records that match what is already saved here are skipped. If you already have a goal for the same exercise, or a different note for the same exercise, the goal or note from the backup is skipped and yours is kept.
          {' '}If the backup holds another version of a workout, routine, goal or body entry saved here, yours is kept and the preview names it. A different active workout stops the restore, and nothing is saved.</p>
      </ReadMore>
      <label htmlFor="workout-backup-file" className="block text-sm text-slate-300">Choose backup JSON file</label>
      {/* The whole input opens the picker, so it and its button keep 44 px. Same classes as the CSV import picker. */}
      <input ref={fileInput} id="workout-backup-file" type="file" accept=".json,application/json" disabled={!available || state.busy || exporting}
        className="block min-h-11 w-full min-w-0 max-w-full rounded-lg text-sm text-slate-300 disabled:opacity-40 file:mr-3 file:min-h-11 file:rounded-lg file:border file:border-solid file:border-white/[.16] file:bg-transparent file:px-4 file:py-2.5 file:text-sm file:font-semibold file:text-slate-200 file:enabled:hover:bg-white/5 file:enabled:active:bg-white/5"
        onChange={event => {
          const files = Array.from(event.currentTarget.files ?? []);
          event.currentTarget.value = '';
          if (!files.length) return;
          if (files.length !== 1) { setError('Choose one backup file at a time.'); return; }
          void choose(files[0]);
        }} />
      <p className="text-xs text-slate-500">One UTF-8 .json file, up to 4 MiB.</p>
    </section>
    <BackupReminder blocked={blocked} onBackup={() => exportRecords()} />
    <section aria-labelledby="workout-csv-import-title" className="card space-y-3 p-4 sm:p-5">
      <h2 id="workout-csv-import-title" className="text-lg font-semibold text-white">Import from another workout app</h2>
      <p className="text-sm text-slate-400">Review supported Strong, Hevy or FitNotes CSV additions before saving them locally. Keep the original export for any information this importer cannot carry across.</p>
      <button ref={importButton} type="button" className="btn-ghost" disabled={blocked} onClick={() => {
        reader.current?.abort(); reader.current = null;
        setReading(false); setPreview(null); setError(''); setNotice(''); setImporting(true);
      }}>Import workout CSV</button>
    </section>
    <section aria-labelledby="csv-export-title" className="card space-y-3 p-4 sm:p-5">
      <h2 id="csv-export-title" className="text-lg font-semibold text-white">Export workout CSV</h2>
      <p className="text-sm text-slate-400">Every completed set, for a spreadsheet.</p>
      <ReadMore title="What the file holds">
        <p>All completed actual sets, including warm-ups, with workout and exercise names, IDs, UTC timestamps, original units and entered values. Oldest completions appear first.</p>
        <p>Open the CSV in a spreadsheet. Use a JSON backup for recovery and restore. Names beginning with spreadsheet formula characters receive a protective apostrophe.</p>
      </ReadMore>
      <button type="button" className="btn-ghost" disabled={blocked} onClick={() => { void exportRecords('csv'); }}>Export workout CSV</button>
    </section>
    {/* Visually hidden while empty, as in LiveStatus, so it adds no gap; it stays mounted so its messages are announced. */}
    <p ref={noticeText} role="status" aria-live="polite" tabIndex={-1} className={noticeMessage ? 'text-sm text-accent outline-none' : 'sr-only'}>{noticeMessage}</p>
    {error && <p role="alert" className="break-words text-sm text-warn">{error}</p>}
    {preview && <section ref={previewBox} aria-labelledby="backup-preview-title" className="space-y-4 border-t border-white/10 pt-5">
      <div>
        <h2 ref={previewHeading} id="backup-preview-title" tabIndex={-1} className="text-lg font-semibold text-white outline-none">Restore preview</h2>
        <p className="mt-1 break-all text-sm text-slate-300">{preview.filename}</p>
        <p className="mt-1 text-xs text-slate-500">Created {dayTimeText(preview.backup.exportedAt)}</p>
      </div>
      <dl className="grid grid-cols-2 gap-4 text-sm">
        <div><dt className="text-slate-400">Completed workouts to add</dt><dd className="mt-1 text-xl font-semibold text-white">{preview.merge.addedWorkouts}</dd></div>
        <div><dt className="text-slate-400">Routines to add</dt><dd className="mt-1 text-xl font-semibold text-white">{preview.merge.addedRoutines}</dd></div>
        <div><dt className="text-slate-400">Goals to add</dt><dd className="mt-1 text-xl font-semibold text-white">{preview.merge.addedGoals}</dd></div>
        <div><dt className="text-slate-400">Active workout to add</dt><dd className="mt-1 text-white">{preview.merge.addedActive ? 'Yes' : 'No'}</dd></div>
        {preview.merge.addedDetails && <div><dt className="text-slate-400">Goal, plan and details to add</dt><dd className="mt-1 text-white">Yes</dd></div>}
        <div><dt className="text-slate-400">Identical records skipped</dt><dd className="mt-1 text-white">{preview.merge.duplicates}</dd></div>
      </dl>
      <BackupBodyNoteCounts merge={preview.merge} />
      {preview.merge.skippedGoals > 0 && <p className="text-sm text-slate-300">{preview.merge.skippedGoals === 1 ? '1 goal' : `${preview.merge.skippedGoals} goals`} skipped:
        {' '}you already have a goal for that exercise. Your saved goal is kept.</p>}
      {preview.merge.differing.length > 0 && <div className="text-sm text-slate-300">
        <p>{preview.merge.differing.length === 1 ? '1 record is' : `${preview.merge.differing.length} records are`} different in the backup. {preview.merge.differing.length === 1 ? 'Yours is' : 'Yours are'} kept:</p>
        <ul role="list" className="mt-1 list-disc break-words pl-5">{preview.merge.differing.slice(0, DIFFERING_SHOWN).map((name, index) => <li key={index} className="first-letter:uppercase">{name}</li>)}
          {preview.merge.differing.length > DIFFERING_SHOWN && <li>{preview.merge.differing.length - DIFFERING_SHOWN} more</li>}</ul>
        <p className="mt-1 text-slate-400">To use the backup’s version of one instead, delete yours first, then choose the backup again.</p>
      </div>}
      {/* A skipped goal or note differs from the saved one, so it is not "already on this device"; with nothing added,
        skipped or identical, the backup holds no records. */}
      {preview.merge.data === preview.source && <p className="text-sm text-slate-400">
        {preview.merge.skippedGoals + preview.merge.skippedExerciseNotes + preview.merge.differing.length > 0 ? 'Nothing in this backup can be added. Your saved records are kept.'
          : preview.merge.duplicates === 0 ? 'This backup has no records to add.' : 'These records are already on this device.'}</p>}
      {/* A gap, not a margin on the second button, so a button that wraps onto its own line starts at the edge. */}
      <div className="flex flex-wrap gap-2">
        {preview.merge.data !== preview.source && <button type="button" className="btn-primary" disabled={blocked} onClick={() => { void restore(); }}>Restore additions</button>}
        <button type="button" className="btn-ghost" onClick={() => { setPreview(null); setFocusTo({ target: 'restore' }); }}>Cancel preview</button>
      </div>
    </section>}
  </div>;
}
