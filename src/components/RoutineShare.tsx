import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useStore } from 'zustand';
import { APP_NAME } from '@/core/names';
import { createRoutineShare, readRoutineShareFile, routineShareFilename } from '@/core/routineShare';
import { saveRoutineFile } from '@/mobile/workoutBackupExport';
import { WorkoutError } from '@/core/workouts';
import type { WorkoutStore } from '@/store/useWorkoutStore';
import type { WorkoutData } from '@/types/workout';
import type { RoutineExerciseInput, RoutineInput, WeightUnit, WorkoutRoutine } from '@/types/workout';
import { plannedTarget } from './plannedTarget';
import { supersetNames } from './trainingDetailText';
import { useClearRefusalOnReload } from './useClearRefusalOnReload';

const RELOAD_FIRST = 'Reload saved workouts, then choose the routine file again.';

export interface RoutineShareProps {
  store: WorkoutStore;
  routine?: WorkoutRoutine;
  onExport?: (text: string, filename: string) => void;
}

interface Preview {
  readonly routine: RoutineInput;
  readonly filename: string;
  readonly source: WorkoutData;
}

/** Words the exercise as the Routines list will once it is imported. Display only; nothing parses it. */
function formatExerciseTargets(ex: RoutineExerciseInput, unit: WeightUnit, groups: ReadonlyMap<string, string>): string {
  const parts = [plannedTarget(ex, unit) || 'No targets specified'];
  // A zero added-load target already reads "Bodyweight".
  if (ex.bodyweight && ex.targetWeight !== 0) parts.push('Bodyweight');
  if (ex.superset !== undefined) parts.push(groups.get(ex.superset)!);
  return parts.join(' · ');
}

export function RoutineShare({ store, routine, onExport }: RoutineShareProps) {
  const state = useStore(store);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [reading, setReading] = useState(false);
  const [importing, setImporting] = useState(false);
  const [exporting, setExporting] = useState(false);
  const exportPending = useRef(false);
  const [error, setError] = useState('');
  const refused = useClearRefusalOnReload(store, message => setError(current => current === message ? '' : current));
  const [notice, setNotice] = useState('');

  const reader = useRef<AbortController | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const mounted = useRef(false);
  const watched = useRef(store);
  // A read disables the file input, an import disables its button and its save start closes the preview, and Cancel
  // takes itself away, which leaves focus on the page. Focus the preview once it shows, the input after a failed read,
  // the saved message after an import, and the import heading after Cancel or a failed import. A read moves focus only
  // if it was lost, as the person may have moved on, or is still on the file input: a browser keeps focus on a disabled
  // input until its next frame, and on the input if a quick read enabled it again by then. Each request is a new
  // object, so a repeat still runs.
  const [focusTo, setFocusTo] = useState<{ target: 'heading' | 'input' | 'notice' | 'preview'; ifLost?: boolean } | null>(null);
  const importHeading = useRef<HTMLHeadingElement>(null);
  const noticeText = useRef<HTMLParagraphElement>(null);
  const previewHeading = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => {
    const active = document.activeElement;
    if (!focusTo || (focusTo.ifLost && active && active !== document.body && active !== fileInputRef.current)) return;
    ({ heading: importHeading, input: fileInputRef, notice: noticeText, preview: previewHeading })[focusTo.target].current?.focus();
  }, [focusTo]);

  const available = state.loaded && !state.needsReload;
  const blocked = !available || state.busy || reading || importing || exporting;

  useEffect(() => {
    mounted.current = true;
    watched.current = store;
    const unsubscribe = store.subscribe((next, previous) => {
      if (next.busy || next.needsReload || next.data !== previous.data) {
        reader.current?.abort();
        reader.current = null;
        setReading(false);
        setPreview(null);
      }
    });
    // Abort without clearing reader, so chooseFile() can tell this cleanup from a newer choice or a reset. The cleanup
    // also runs while the screen stays (StrictMode's development replay, or a new store), and then chooseFile() must
    // end the read itself.
    return () => {
      mounted.current = false;
      unsubscribe();
      reader.current?.abort();
    };
  }, [store]);

  async function exportRoutine() {
    if (!routine || blocked || exportPending.current) return;
    exportPending.current = true; setExporting(true);
    setError('');
    setNotice('');
    try {
      const text = createRoutineShare(routine);
      const filename = routineShareFilename(routine.name);
      if (onExport) {
        onExport(text, filename);
        setNotice(`Exported ${filename}.`);
      } else {
        const mode = await saveRoutineFile(text);
        if (mounted.current) setNotice(mode === 'share' ? 'Routine share sheet closed. Check your chosen destination for the file.' : `Routine export requested: ${filename}`);
      }
    } catch (failure) {
      if (mounted.current) setError(failure instanceof Error ? failure.message : 'The routine could not be exported.');
    } finally { exportPending.current = false; if (mounted.current) setExporting(false); }
  }

  async function chooseFile(file: File) {
    reader.current?.abort();
    const controller = new AbortController();
    reader.current = controller;
    setReading(true);
    setPreview(null);
    setError('');
    setNotice('');

    try {
      const parsed = await readRoutineShareFile(file, controller.signal);
      if (!mounted.current || reader.current !== controller) return;
      // The cleanup may abort after the file was already read.
      if (controller.signal.aborted) throw new DOMException('Routine selection cancelled', 'AbortError');
      const current = store.getState();
      if (!current.loaded || current.needsReload || current.busy) {
        throw new WorkoutError('validation', RELOAD_FIRST);
      }
      setPreview({ routine: parsed, filename: file.name, source: current.data });
      setFocusTo({ target: 'preview', ifLost: true });
    } catch (failure) {
      if (!mounted.current || reader.current !== controller) return;
      if (!controller.signal.aborted) {
        const message = failure instanceof Error ? failure.message : 'The routine file could not be read. Choose it again.';
        // Only the reload refusal is withdrawn by a reload; a problem with the chosen file is still true after one.
        setError(message === RELOAD_FIRST ? refused(message) : message);
        setFocusTo({ target: 'input', ifLost: true });
      } else if (watched.current === store) {
        // Only the effect cleanup aborts and leaves this read current, and the screen is still here. With the same
        // store nothing the preview depends on changed, so read the person's choice again.
        void chooseFile(file);
      } else {
        setError('Saved workouts changed while the routine file was being read. Choose it again.');
      }
    } finally {
      if (mounted.current && reader.current === controller) {
        reader.current = null;
        setReading(false);
      }
    }
  }

  async function confirmImport() {
    if (!preview || blocked) return;
    if (store.getState().data !== preview.source) {
      setPreview(null); setError('Saved records changed. Choose the routine file again.'); setFocusTo({ target: 'heading' }); return;
    }
    setImporting(true);
    setError('');
    setNotice('');

    try {
      const result = await store.getState().createRoutine(preview.routine);
      if (!mounted.current) return;
      if (result.ok) {
        const importedName = preview.routine.name;
        setPreview(null);
        if (fileInputRef.current) fileInputRef.current.value = '';
        setNotice(`Routine "${importedName}" imported successfully.`);
        setFocusTo({ target: 'notice' });
      } else {
        setError(refused(result.message));
        setFocusTo({ target: 'heading' });
      }
    } catch (failure) {
      if (mounted.current) {
        setError(failure instanceof Error ? failure.message : 'Import failed. Please try again.');
        setFocusTo({ target: 'heading' });
      }
    } finally {
      if (mounted.current) {
        setImporting(false);
      }
    }
  }

  function cancelPreview() {
    setPreview(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
    setFocusTo({ target: 'heading' });
  }

  return (
    <div className="space-y-6 min-w-0 max-w-full">
      {routine && (
        <section aria-labelledby="routine-share-export-title" className="card min-w-0 max-w-full space-y-3 p-4 sm:p-5">
          <h2 id="routine-share-export-title" className="text-lg font-semibold text-white">
            Export routine
          </h2>
          <p className="break-words text-sm text-slate-300">
            Share <span className="font-medium text-white">{routine.name}</span> as a portable .json file.
          </p>
          <button
            type="button"
            className="btn-primary"
            disabled={blocked}
            aria-label={`Export routine ${routine.name}`}
            onClick={() => { void exportRoutine(); }}
          >
            Export routine
          </button>
        </section>
      )}

      <section aria-labelledby="routine-share-import-title" className="card min-w-0 max-w-full space-y-3 p-4 sm:p-5">
        <h2 ref={importHeading} id="routine-share-import-title" tabIndex={-1} className="text-lg font-semibold text-white outline-none">
          Import routine
        </h2>
        <p className="text-sm text-slate-300">Choose a {APP_NAME} routine .json file to preview and import.</p>
        <label htmlFor="routine-share-file-input" className="block text-sm text-slate-300">
          Choose routine JSON file
        </label>
        {/* The whole input opens the picker, so it and its button keep 44 px. Same classes as the backup and CSV import pickers. */}
        <input
          ref={fileInputRef}
          id="routine-share-file-input"
          type="file"
          accept=".json,application/json"
          disabled={blocked}
          className="block min-h-11 w-full min-w-0 max-w-full rounded-lg text-sm text-slate-300 disabled:opacity-40 file:mr-3 file:min-h-11 file:rounded-lg file:border file:border-solid file:border-white/[.16] file:bg-transparent file:px-4 file:py-2.5 file:text-sm file:font-semibold file:text-slate-200 file:enabled:hover:bg-white/5 file:enabled:active:bg-white/5"
          onChange={event => {
            const files = Array.from(event.currentTarget.files ?? []);
            event.currentTarget.value = '';
            if (!files.length) return;
            if (files.length !== 1) {
              setError('Choose one routine file at a time.');
              return;
            }
            void chooseFile(files[0]);
          }}
        />
        <p className="text-xs text-slate-400">One UTF-8 .json routine file, up to 64 KiB.</p>
      </section>

      <p ref={noticeText} role="status" aria-live="polite" tabIndex={-1} className="text-sm text-accent outline-none">
        {reading ? 'Reading routine file...' : importing ? 'Importing routine...' : exporting ? 'Opening routine export...' : notice}
      </p>

      {error && (
        <p role="alert" className="break-words text-sm text-warn">
          {error}
        </p>
      )}

      {preview && (
        <section
          aria-labelledby="routine-share-preview-title"
          className="card min-w-0 max-w-full space-y-4 p-4 sm:p-5 border-t border-white/10"
        >
          <div>
            <h3 ref={previewHeading} id="routine-share-preview-title" tabIndex={-1} className="text-lg font-semibold text-white outline-none">
              Routine preview
            </h3>
            <p className="break-all text-xs text-slate-400 mt-0.5">{preview.filename}</p>
          </div>

          <div className="space-y-1">
            <h4 className="break-words text-base font-medium text-white">{preview.routine.name}</h4>
            <p className="text-sm text-slate-300">
              {preview.routine.exercises.length} {preview.routine.exercises.length === 1 ? 'exercise' : 'exercises'} · Unit:{' '}
              {preview.routine.unit}
            </p>
          </div>

          <ul
            role="list"
            className="divide-y divide-white/5 rounded-lg border border-white/10 bg-white/5 p-3 space-y-2 text-sm max-w-full overflow-hidden"
            aria-label="Exercises in preview"
          >
            {preview.routine.exercises.map((ex, index) => (
              <li key={index} className="pt-2 first:pt-0">
                <p className="break-words font-medium text-white">{ex.name}</p>
                <p className="text-xs text-slate-300">
                  {formatExerciseTargets(ex, preview.routine.unit, supersetNames(preview.routine.exercises))}
                </p>
              </li>
            ))}
          </ul>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              className="btn-primary"
              disabled={blocked}
              onClick={() => {
                void confirmImport();
              }}
            >
              {importing ? 'Importing…' : 'Import this routine'}
            </button>
            <button
              type="button"
              className="btn-ghost"
              disabled={blocked}
              aria-label="Cancel preview"
              onClick={cancelPreview}
            >
              Cancel
            </button>
          </div>
        </section>
      )}
    </div>
  );
}
