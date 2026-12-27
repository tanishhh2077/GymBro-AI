import { useEffect, useLayoutEffect, useRef } from 'react';
import type { WorkoutState, WorkoutStore } from '@/store/useWorkoutStore';

/** Calls `onReload` with the new state each time a reload of saved workouts succeeds. */
export function useAfterReload(store: WorkoutStore | undefined, onReload: (state: WorkoutState) => void) {
  const latest = useRef(onReload);
  useLayoutEffect(() => { latest.current = onReload; });
  // Only a successful load turns needsReload off: every save is refused while it is on.
  useEffect(() => store?.subscribe((next, previous) => {
    if (previous.needsReload && !next.needsReload && next.loaded) latest.current(next);
  }), [store]);
}

/**
 * Withdraws a form's message about a refused save once saved workouts reload. A save refused because the store needs
 * a reload (another tab changed the records, or a save could not be confirmed) leaves its message beside the typed
 * values, and Reload saved workouts reloads in place, so the message would stay until the next save while no longer
 * being true. Wrap a message the store returned in the returned function when showing it: it is remembered only when
 * the store needs a reload, and after the reload succeeds `clear` receives it, to remove it only if the form still
 * shows exactly that message. Typed values are untouched. Do not wrap a message that stays true after a reload, such
 * as a problem with a chosen file.
 */
export function useClearRefusalOnReload(store: WorkoutStore | undefined, clear: (message: string) => void) {
  const refused = useRef<string | null>(null);
  useAfterReload(store, () => {
    const message = refused.current;
    refused.current = null;
    if (message !== null) clear(message);
  });
  return (message: string) => {
    refused.current = store?.getState().needsReload ? message : null;
    return message;
  };
}
