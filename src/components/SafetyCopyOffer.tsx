import { useEffect, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { Filesystem } from '@capacitor/filesystem';
import { useStore } from 'zustand';
import { mergeWorkoutBackup, type BackupMerge } from '@/core/workoutBackup';
import type { SafetyCopy } from '@/core/safetyCopy';
import { createSafetyCopyKeeper, type SafetyCopyKeeper } from '@/mobile/safetyCopyKeeper';
import type { WorkoutStore } from '@/store/useWorkoutStore';

type KeeperFactory = (libraryName: string, onError: (message: string) => void) => SafetyCopyKeeper;
const nativeKeeper: KeeperFactory = (libraryName, onError) => createSafetyCopyKeeper({ fs: Filesystem, libraryName, onError });

/**
 * Keeps this library's safety copy current on a phone (D-070) and, when the
 * library looks cleared or older than the copy, offers to restore from it.
 * Browser runs are developer checks and keep no copy.
 */
export function SafetyCopyOffer({ store, libraryName, isNative = Capacitor.isNativePlatform(), createKeeper = nativeKeeper }: {
  store: WorkoutStore; libraryName: string; isNative?: boolean; createKeeper?: KeeperFactory;
}) {
  const state = useStore(store);
  const [offer, setOffer] = useState<SafetyCopy | null>(null);
  const [message, setMessage] = useState('');
  const keeper = useRef<SafetyCopyKeeper | null>(null);

  useEffect(() => {
    if (!isNative) return;
    let live = true, started = false;
    const current = createKeeper(libraryName, problem => { if (live) setMessage(problem); });
    keeper.current = current;
    const begin = () => {
      const now = store.getState();
      if (started || !now.loaded || now.needsReload) return;
      started = true;
      void current.start(now.data).then(copy => {
        if (!live) return;
        if (copy) setOffer(copy); else current.schedule(store.getState().data);
      }, () => { if (live) setMessage('The safety copy on this phone could not be checked. Keep a backup file.'); });
    };
    const unsubscribe = store.subscribe((next, previous) => {
      if (!started) { begin(); return; }
      if (next.loaded && !next.needsReload && next.data !== previous.data) current.schedule(next.data);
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

  if (!isNative || (!offer && !message)) return null;
  if (!offer) return <p role="status" className="mb-4 text-sm text-warn">{message}</p>;

  let preview: BackupMerge | null = null, conflict = '';
  try { preview = mergeWorkoutBackup(state.data, offer.backup); }
  catch (error) { conflict = error instanceof Error ? error.message : 'This copy cannot be added to the current workouts.'; }
  const saved = new Date(offer.savedAt).toLocaleString();
  const workouts = offer.backup.data.history.length;
  const blocked = state.busy || !state.loaded || state.needsReload;

  async function restore() {
    const result = await store.getState().restoreBackup(offer!.backup, store.getState().data.revision);
    if (!result.ok) { setMessage(result.message); return; }
    keeper.current?.allowWrites(); keeper.current?.schedule(store.getState().data);
    setOffer(null); setMessage('');
  }
  function replace() {
    if (!window.confirm('Replace the safety copy with the workouts currently on this phone? Records only in the older copy will be lost unless you have a backup file.')) return;
    keeper.current?.allowWrites(); keeper.current?.schedule(store.getState().data);
    setOffer(null); setMessage('');
  }

  return <section aria-labelledby="safety-copy-title" className="card mb-5 space-y-3 border-warn/30 p-4 text-sm sm:p-5">
    <h2 id="safety-copy-title" className="text-lg font-semibold text-white">Restore from this phone’s safety copy?</h2>
    <p className="text-slate-300">This phone keeps a safety copy of your workouts from {saved} with {workouts} completed {workouts === 1 ? 'workout' : 'workouts'}. The workouts open now look empty or older, which can happen if the phone cleared the app’s storage.</p>
    {preview && <p className="text-slate-300">Restoring adds {preview.addedWorkouts} {preview.addedWorkouts === 1 ? 'workout' : 'workouts'}, {preview.addedRoutines} {preview.addedRoutines === 1 ? 'routine' : 'routines'} and other missing records. Nothing on this phone is removed.</p>}
    {conflict && <p className="text-warn">{conflict}</p>}
    <p className="text-slate-400">Until you choose, the safety copy is not changed.</p>
    {message && <p role="status" className="text-warn">{message}</p>}
    <div className="flex flex-wrap gap-3">
      {preview && <button type="button" className="btn-primary" disabled={blocked} onClick={() => { void restore(); }}>Restore from safety copy</button>}
      <button type="button" className="btn-ghost" disabled={blocked} onClick={replace}>Replace safety copy</button>
      <button type="button" className="btn-ghost" onClick={() => setOffer(null)}>Not now</button>
    </div>
  </section>;
}
