import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { Filesystem } from '@capacitor/filesystem';
import { useStore } from 'zustand';
import { mergeWorkoutBackup, type BackupMerge } from '@/core/workoutBackup';
import { createSafetyCopyKeeper, type SafetyCopyKeeper, type SafetyCopyStart } from '@/mobile/safetyCopyKeeper';
import type { WorkoutStore } from '@/store/useWorkoutStore';
import { LiveStatus } from './LiveStatus';
import { dayTimeText } from '@/core/dateText';

type KeeperFactory = (libraryName: string, onProblem: (message: string | null) => void) => SafetyCopyKeeper;
const nativeKeeper: KeeperFactory = (libraryName, onProblem) => createSafetyCopyKeeper({ fs: Filesystem, libraryName, onProblem });
type Held = Exclude<SafetyCopyStart, { kind: 'none' }>;

/**
 * Keeps this library's safety copy current on a phone (D-070) and, when the
 * library looks cleared or older than the copy, offers to restore from it.
 * Until the person chooses, the copy files are never written. Browser runs
 * are developer checks and keep no copy.
 */
export function SafetyCopyOffer({ store, libraryName, isNative = Capacitor.isNativePlatform(), createKeeper = nativeKeeper }: {
  store: WorkoutStore; libraryName: string; isNative?: boolean; createKeeper?: KeeperFactory;
}) {
  const state = useStore(store);
  const [held, setHeld] = useState<Held | null>(null);
  const [open, setOpen] = useState(true);
  // Each message is a new object, so a restore refused twice in the same words is said twice (LiveStatus's repeat key).
  // `done` marks the outcome of a choice, which is a confirmation rather than a warning.
  const [message, setMessage] = useState<{ text: string; done?: boolean }>({ text: '' });
  const keeper = useRef<SafetyCopyKeeper | null>(null);
  // Not now, Review safety copy, Restore and Replace each go away when pressed, which leaves keyboard focus on the
  // page body. Each request is a new object, so a repeat still runs; it moves focus only if focus was lost.
  const [focusTo, setFocusTo] = useState<{ target: 'review' | 'title' | 'outcome' } | null>(null);
  const reviewButton = useRef<HTMLButtonElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const outcome = useRef<HTMLDivElement>(null);
  // The outcome sits above every screen, so it goes once the person moves on from it or saves again.
  const outcomeShown = useRef(false);
  const clearOutcome = () => { if (outcomeShown.current) { outcomeShown.current = false; setMessage({ text: '' }); } };
  useLayoutEffect(() => {
    const active = document.activeElement;
    if (!focusTo || (active && active !== document.body)) return;
    ({ review: reviewButton, title, outcome })[focusTo.target].current?.focus();
  }, [focusTo]);

  useEffect(() => {
    if (!isNative) return;
    let live = true, started = false;
    const current = createKeeper(libraryName, problem => { if (live) { outcomeShown.current = false; setMessage({ text: problem ?? '' }); } });
    keeper.current = current;
    const begin = () => {
      const now = store.getState();
      if (started || !now.loaded || now.needsReload) return;
      started = true;
      void current.start(now.data).then(result => {
        if (!live) return;
        if (result.kind === 'none') current.schedule(store.getState().data);
        else { setHeld(result); setOpen(true); }
      }, () => { if (live) setMessage({ text: 'The safety copy on this phone could not be checked. Keep a backup file.' }); });
    };
    const unsubscribe = store.subscribe((next, previous) => {
      if (!started) { begin(); return; }
      if (next.loaded && !next.needsReload && next.data !== previous.data) {
        current.schedule(next.data);
        if (outcomeShown.current) { outcomeShown.current = false; setMessage({ text: '' }); }
      }
    });
    begin();
    const onHidden = () => { if (document.visibilityState === 'hidden') void current.flush(); };
    document.addEventListener('visibilitychange', onHidden);
    return () => {
      live = false; unsubscribe();
      document.removeEventListener('visibilitychange', onHidden);
      void current.dispose();
      if (keeper.current === current) keeper.current = null;
    };
  }, [store, libraryName, isNative, createKeeper]);

  if (!isNative) return null;
  // The region stays on the page, empty and out of the layout, so a problem arrives as a change a screen reader
  // announces; a region inserted with its text often is not.
  const status = <LiveStatus message={message.text} repeat={message} className={message.done ? 'text-accent' : 'text-warn'} />;
  // Focused after a restore or replace closes the offer, so its outcome is read even though this region is new then.
  if (!held) return <div ref={outcome} tabIndex={-1} onBlur={clearOutcome} className={message.text ? 'mb-4 text-sm outline-none' : 'text-sm outline-none'}>{status}</div>;

  const blocked = state.busy || !state.loaded || state.needsReload;
  function resolved(outcomeText: string) {
    keeper.current?.resolve(); keeper.current?.schedule(store.getState().data);
    outcomeShown.current = true; setMessage({ text: outcomeText, done: true }); setHeld(null); setFocusTo({ target: 'outcome' });
  }
  async function restore() {
    if (held?.kind !== 'offer') return;
    const result = await store.getState().restoreBackup(held.copy.backup, store.getState().data.revision, 'safety-copy');
    if (!result.ok) { setMessage({ text: result.message }); return; }
    resolved('Safety copy additions saved on this device.');
  }
  function replace() {
    if (!window.confirm('Replace the safety copy with the workouts currently on this phone? Records only in the older copy will be lost unless you have a backup file.')) return;
    // The files are written after this, so the outcome says what will happen; a failed write is reported instead.
    resolved('The safety copy will be replaced with the workouts on this phone.');
  }
  const replaceButton = <button type="button" className="btn-ghost" disabled={blocked} onClick={replace}>Replace safety copy</button>;

  if (!open) return <div className="mb-4 flex flex-wrap items-center gap-3 text-sm text-warn">
    <p>The safety copy is paused until you choose what to do with it.</p>
    <button ref={reviewButton} type="button" className="underline underline-offset-4" onClick={() => { setOpen(true); setFocusTo({ target: 'title' }); }}>Review safety copy</button>
  </div>;

  if (held.kind === 'unreadable') return <section aria-labelledby="safety-copy-title" className="card mb-5 space-y-3 border-warn/30 p-4 text-sm sm:p-5">
    <h2 ref={title} id="safety-copy-title" tabIndex={-1} className="text-lg font-semibold text-white outline-none">The safety copy could not be read</h2>
    <p className="text-slate-300">A safety copy file on this phone could not be read, for example because a newer app version wrote it. It is left unchanged, and new workouts are not copied until you choose. Keep a backup file.</p>
    {status}
    <div className="flex flex-wrap gap-3">{replaceButton}
      <button type="button" className="btn-ghost" onClick={() => { setOpen(false); setFocusTo({ target: 'review' }); }}>Not now</button></div>
  </section>;

  let preview: BackupMerge | null = null, conflict = '';
  try { preview = mergeWorkoutBackup(state.data, held.copy.backup, 'safety-copy'); }
  catch (error) { conflict = error instanceof Error ? error.message : 'This copy cannot be added to the current workouts.'; }
  // As on the Backup screen: a merge that adds nothing returns the open library itself, and restoring it would write
  // nothing, so Restore is not offered and the line says why.
  const adds = preview !== null && preview.data !== state.data;
  const saved = dayTimeText(held.copy.savedAt);
  const workouts = held.copy.backup.data.history.length;
  return <section aria-labelledby="safety-copy-title" className="card mb-5 space-y-3 border-warn/30 p-4 text-sm sm:p-5">
    <h2 ref={title} id="safety-copy-title" tabIndex={-1} className="text-lg font-semibold text-white outline-none">Restore from this phone’s safety copy?</h2>
    <p className="text-slate-300">This phone keeps a safety copy of your workouts from {saved} with {workouts} completed {workouts === 1 ? 'workout' : 'workouts'}. The workouts open now look empty or older, which can happen if the phone cleared the app’s storage.</p>
    {preview && adds && <p className="text-slate-300">Restoring adds {preview.addedWorkouts} {preview.addedWorkouts === 1 ? 'workout' : 'workouts'}, {preview.addedRoutines} {preview.addedRoutines === 1 ? 'routine' : 'routines'} and other missing records. Nothing on this phone is removed.</p>}
    {preview && adds && preview.differing.length > 0 && <p className="text-slate-300">{preview.differing.length === 1 ? '1 record is' : `${preview.differing.length} records are`} different in the copy. Yours {preview.differing.length === 1 ? 'is' : 'are'} kept, and sets that only the copy has are added to {preview.differing.length === 1 ? 'it' : 'them'}.</p>}
    {held.unreadable && <p className="text-warn">Another safety copy file could not be read. Restoring or replacing overwrites it.</p>}
    {preview && !adds && <p className="text-slate-400">
      {preview.skippedGoals + preview.skippedExerciseNotes + preview.differing.length > 0 ? 'Nothing in the safety copy can be added. Your saved records are kept.'
        : preview.duplicates === 0 ? 'The safety copy has no records to add.' : 'These records are already on this device.'}</p>}
    {conflict && <p className="text-warn">{conflict}</p>}
    <p className="text-slate-400">Until you choose, the safety copy is not changed.</p>
    {status}
    <div className="flex flex-wrap gap-3">
      {adds && <button type="button" className="btn-primary" disabled={blocked} onClick={() => { void restore(); }}>Restore from safety copy</button>}
      {replaceButton}
      <button type="button" className="btn-ghost" onClick={() => { setOpen(false); setFocusTo({ target: 'review' }); }}>Not now</button>
    </div>
  </section>;
}
