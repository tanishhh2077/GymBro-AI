import { useCallback, useEffect, useRef, useState } from 'react';

export const DROPPED_TEXT = 'A typed character was not accepted, so this weight may be wrong. Retype it, with a point for decimals.';

/**
 * Number fields silently drop a character their locale cannot read, so a keypad's "22,5" becomes 225 in Chromium
 * and WebKit when they expect a point, and still passes the weight limit. Whether a comma is read as a decimal is
 * left to the browser; this only notices a dropped keystroke: Chromium raises beforeinput and then no input event,
 * and WebKit reports the inserted text as empty. An edit that rewrites the text the character dropped from
 * withdraws the flag, as the lifter is correcting it.
 */
export function useDroppedInput() {
  // Save checks read `marked`, which the listeners update at once: Chromium can run queued keystrokes and Enter ahead
  // of any timer, so a refusal must not wait for a re-render. `shown` only drives the alert and aria-invalid.
  const marked = useRef(new Set<string>());
  const [shown, setShown] = useState<ReadonlySet<string>>(() => new Set());
  const fields = useRef(new Map<string, { ref: (element: HTMLInputElement | null) => void; flush?: () => void }>());
  const renders = useRef(new Set<number>());
  useEffect(() => () => { renders.current.forEach(timer => window.clearTimeout(timer)); }, []);
  const mark = useCallback((key: string, on: boolean, later: boolean) => {
    if (marked.current.has(key) === on) return;
    if (on) marked.current.add(key); else marked.current.delete(key);
    const show = () => setShown(new Set(marked.current));
    if (!later) { show(); return; }
    // A state change flushed between a listener and React's own input handler re-renders the controlled field with
    // its old value, which swallowed the first key typed over a selected weight; render after the event instead.
    const timer = window.setTimeout(() => { renders.current.delete(timer); show(); });
    renders.current.add(timer);
  }, []);
  /** A stable ref callback per field, so re-renders do not detach and reattach its listeners. */
  const watch = useCallback((key: string) => {
    let field = fields.current.get(key);
    if (!field) {
      let release: (() => void) | undefined;
      const entry: { ref: (element: HTMLInputElement | null) => void; flush?: () => void } = { ref: element => {
        release?.(); release = undefined; entry.flush = undefined;
        if (!element) return;
        const listener = listen(element, on => mark(key, on, true));
        release = listener.release; entry.flush = listener.flush;
      } };
      field = entry;
      fields.current.set(key, field);
    }
    return field.ref;
  }, [mark]);
  return {
    watch,
    /** For rendering the alert; it can trail a keystroke by one timer turn. */
    flagged: (key: string) => shown.has(key),
    /** For save checks: settles a keystroke still waiting for its input event, then reads the current flag. */
    blocked: (key: string) => { fields.current.get(key)?.flush?.(); return marked.current.has(key); },
    clear: (key: string) => mark(key, false, false),
  };
}

function listen(element: HTMLInputElement, report: (dropped: boolean) => void) {
  // The last insertion still waiting for its input event; `lost` then says whether the field failed to keep it.
  // The next keystroke can arrive before any timer runs, so its beforeinput also settles the previous one.
  let pending: { lost: () => boolean; timer: number } | null = null;
  // The value the character was dropped from. Typing on after it keeps the flag; an edit that replaces or removes
  // that text (select all and retype, undo, delete) withdraws it. Number fields report no selection to read.
  let droppedFrom: string | null = null;
  function flag() { droppedFrom = element.value; report(true); }
  function withdraw() { droppedFrom = null; report(false); }
  function settle(kept: boolean) {
    if (!pending) return;
    window.clearTimeout(pending.timer);
    const { lost } = pending; pending = null;
    if (!kept || lost()) flag();
  }
  function rewrites(inputType: string) { return inputType.startsWith('delete') || inputType.startsWith('history'); }
  function before(event: Event) {
    const { inputType, data, dataTransfer } = event as InputEvent;
    settle(false);
    if (rewrites(inputType)) { withdraw(); return; }
    let lost: (() => boolean) | undefined;
    if (inputType === 'insertText') lost = () => !data;
    else if (inputType === 'insertFromPaste') {
      // A paste arrives whole, so it was kept when the field now holds it; a comma the field read shows as a point.
      const text = (data ?? dataTransfer?.getData('text/plain') ?? '').trim().replace(/,/g, '.');
      if (text) lost = () => !element.value.includes(text);
    }
    if (lost) pending = { lost, timer: window.setTimeout(() => settle(false)) };
  }
  function input(event: Event) {
    settle(true);
    if (droppedFrom !== null && (rewrites((event as InputEvent).inputType ?? '') || !element.value.startsWith(droppedFrom))) withdraw();
  }
  element.addEventListener('beforeinput', before);
  element.addEventListener('input', input);
  return {
    // By the time a save runs, an insertion with no input event yet was dropped.
    flush: () => settle(false),
    release: () => {
      if (pending) window.clearTimeout(pending.timer);
      pending = null;
      element.removeEventListener('beforeinput', before);
      element.removeEventListener('input', input);
    },
  };
}
