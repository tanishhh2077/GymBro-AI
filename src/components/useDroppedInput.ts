import { useCallback, useRef, useState } from 'react';

export const DROPPED_TEXT = 'A typed character was dropped. Delete and retype the weight, using a point for decimals.';

/**
 * Number fields silently drop a character their locale cannot read, so a keypad's "22,5" becomes 225 in Chromium
 * and WebKit when they expect a point, and still passes the weight limit. Whether a comma is read as a decimal is
 * left to the browser; this only notices a dropped keystroke: Chromium raises beforeinput and then no input event,
 * and WebKit reports the inserted text as empty. A deletion withdraws the flag, as the lifter is correcting it.
 */
export function useDroppedInput() {
  const [flagged, setFlagged] = useState<ReadonlySet<string>>(() => new Set());
  const refs = useRef(new Map<string, (element: HTMLInputElement | null) => void>());
  const update = useCallback((key: string, on: boolean) => setFlagged(current => {
    if (current.has(key) === on) return current;
    const next = new Set(current);
    if (on) next.add(key); else next.delete(key);
    return next;
  }), []);
  /** A stable ref callback per field, so re-renders do not detach and reattach its listeners. */
  const watch = useCallback((key: string) => {
    let ref = refs.current.get(key);
    if (!ref) {
      let release: (() => void) | undefined;
      ref = element => { release?.(); release = element ? listen(element, on => update(key, on)) : undefined; };
      refs.current.set(key, ref);
    }
    return ref;
  }, [update]);
  return { watch, flagged: (key: string) => flagged.has(key), clear: (key: string) => update(key, false) };
}

function listen(element: HTMLInputElement, report: (dropped: boolean) => void) {
  // The last insertion still waiting for its input event. The next keystroke can arrive before any timer runs,
  // so its beforeinput also settles the previous one.
  let pending: { data: string | null; timer: number } | null = null;
  function settle(kept: boolean) {
    if (!pending) return;
    window.clearTimeout(pending.timer);
    const { data } = pending; pending = null;
    if (!kept || !data) report(true);
  }
  function before(event: Event) {
    const { inputType, data } = event as InputEvent;
    settle(false);
    if (inputType.startsWith('delete')) report(false);
    else if (inputType === 'insertText') pending = { data, timer: window.setTimeout(() => settle(false)) };
  }
  const input = () => settle(true);
  element.addEventListener('beforeinput', before);
  element.addEventListener('input', input);
  return () => {
    if (pending) window.clearTimeout(pending.timer);
    pending = null;
    element.removeEventListener('beforeinput', before);
    element.removeEventListener('input', input);
  };
}
