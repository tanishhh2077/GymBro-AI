import { useEffect, useLayoutEffect, useRef } from 'react';
import type { WorkoutStore } from '@/store/useWorkoutStore';

/**
 * Withdraws a form's message about a refused save once saved workouts reload. A save refused because the store needs
 * a reload (another tab changed the records, or a save could not be confirmed) leaves its message beside the typed
 * values, and Reload saved workouts reloads in place, so the message would stay until the next save while no longer
 * being true. Wrap the message in the returned function when showing it: it is remembered only when the store needs a
 * reload, and after the reload succeeds `clear` receives it, to remove it only if the form still shows exactly that
 * message. Typed values are untouched.
 */
export function useClearRefusalOnReload(store: WorkoutStore | undefined, clear: (message: string) => void) {
  const refused = useRef<string | null>(null);
  const latest = useRef(clear);
  useLayoutEffect(() => { latest.current = clear; });
  // Only a successful load turns needsReload off: every save is refused while it is on.
  useEffect(() => store?.subscribe((next, previous) => {
    if (!previous.needsReload || next.needsReload || !next.loaded || refused.current === null) return;
    const message = refused.current;
    refused.current = null;
    latest.current(message);
  }), [store]);
  return (message: string) => {
    refused.current = store?.getState().needsReload ? message : null;
    return message;
  };
}
