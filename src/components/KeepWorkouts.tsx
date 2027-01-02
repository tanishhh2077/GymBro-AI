import { useEffect, useRef, useState } from 'react';
import { useStore } from 'zustand';
import { mergeWorkoutBackup, type WorkoutBackup } from '@/core/workoutBackup';
import { hasRecords } from '@/core/safetyCopy';
import { moveLibrary, readLibrary, withoutRecordsOf } from '@/store/deviceLibrary';
import type { WorkoutStore } from '@/store/useWorkoutStore';
import { readStoredLibrary } from '@/store/storedLibraryReader';
import { EntryScreen, EntryWait } from './EntryScreen';
import { LibraryRescue } from './LibraryRescue';
import { countOf } from './trainingDetailText';

/** 'empty': there was nothing to ask about. 'left': the records stay where they are. */
export type KeepOutcome = 'added' | 'left' | 'empty';

function question({ data }: WorkoutBackup): string {
  const workouts = data.history.length + (data.active ? 1 : 0), routines = data.routines?.length ?? 0;
  const parts = [...(workouts ? [countOf(workouts, 'workout')] : []), ...(routines ? [countOf(routines, 'routine')] : [])];
  const one = workouts + routines === 1;
  return parts.length ? `${parts.join(' and ')} ${one ? 'was' : 'were'} saved here before you signed in. Add ${one ? 'it' : 'them'} to your account?`
    : 'Some details were saved here before you signed in. Add them to your account?';
}
/**
 * Asked once after a sign-in on a device that already holds workouts, because they could be someone else's. Nothing is
 * removed until the account library has it.
 */
export function KeepWorkouts({ store, libraryName, scope, factory, onDone }: {
  store: WorkoutStore; libraryName: string; /** The account they go to, for what is kept beside its library. */ scope: string; factory: IDBFactory; onDone: (outcome: KeepOutcome) => void;
}) {
  const { loaded, loadFailed, busy, data } = useStore(store);
  const [found, setFound] = useState<WorkoutBackup | null>(null);
  const [unread, setUnread] = useState(false); const [attempt, setAttempt] = useState(0);
  const [working, setWorking] = useState(false); const [error, setError] = useState('');
  const done = useRef(onDone);
  useEffect(() => { done.current = onDone; });
  useEffect(() => {
    let live = true;
    void store.getState().load();
    readLibrary(factory, libraryName).then(backup => {
      if (!live) return;
      if (hasRecords(backup.data)) setFound(backup); else done.current('empty');
      // An unreadable library is left exactly as it is, and the person hears of it: otherwise their workouts seem gone.
    }, () => { if (live) setUnread(true); });
    return () => { live = false; };
  }, [store, factory, libraryName, attempt]);
  // The app itself explains a damaged account library and offers its rescue; the question waits on the account page.
  useEffect(() => { if (loadFailed) done.current('left'); }, [loadFailed]);
  if (unread) return <EntryScreen title="Some workouts can’t be opened" note={<span role="alert">Workouts saved here before you signed in could not be read. They are still on this device and nothing was changed.</span>}>
    <button type="button" className="lift-go" onClick={() => { setUnread(false); setAttempt(count => count + 1); }}>Try again</button>
    <LibraryRescue read={() => readStoredLibrary(factory, libraryName)} />
    <button type="button" className="lift-quiet entry-link" onClick={() => done.current('left')}>Not now</button>
  </EntryScreen>;
  if (!found || !loaded) return <EntryWait>Opening your workouts…</EntryWait>;
  let replaced = false;
  // A preview that cannot be made is explained when the person asks to add the records.
  try {
    const merge = mergeWorkoutBackup(data, withoutRecordsOf(data, found), 'guest');
    replaced = merge.skippedGoals + merge.skippedExerciseNotes > 0;
  } catch { /* moveLibrary reports it. */ }
  async function keep() {
    setWorking(true); setError('');
    try { await moveLibrary(factory, libraryName, store, scope); done.current('added'); }
    catch (failure) {
      setError(failure instanceof Error ? failure.message : 'They could not be added. Try again.');
      setWorking(false);
    }
  }
  return <EntryScreen title="Keep these workouts?" note={`${question(found)}${
    replaced ? ' If both have a goal or note for the same exercise, your account’s stays.' : ''}`}>
    <p role="alert" className="lift-problem">{error}</p>
    <button type="button" className="lift-go" disabled={working || busy} onClick={() => { void keep(); }}>{working ? 'Adding…' : 'Add to my account'}</button>
    <button type="button" className="lift-quiet entry-link" disabled={working} onClick={() => done.current('left')}>Not now</button>
  </EntryScreen>;
}
