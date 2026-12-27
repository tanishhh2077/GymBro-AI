import { useCallback, useEffect, useRef, useState } from 'react';

export const DROPPED_TEXT = 'A typed character was not accepted, so this weight may be wrong. Select the weight and retype it with a point for decimals, or delete it.';

/**
 * Number fields silently drop a character their locale cannot read, so a keypad's "22,5" becomes 225 in Chromium
 * and WebKit when they expect a point, and still passes the weight limit. Whether a comma is read as a decimal is
 * left to the browser; this only notices a dropped keystroke: Chromium raises beforeinput and then no input event, or
 * over a selection an input event with empty data, and WebKit reports the inserted text as empty. Several characters
 * inserted at once, as by a paste, raise input even when part was dropped, so the field must then hold that text
 * intact, and so must text an IME composed, once it is committed. WebKit's event data has already lost the dropped
 * character, so there such a loss cannot be seen.
 * Deleting, undoing, or retyping the whole weight withdraws the flag, as the lifter is correcting it.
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
  let pending: { lost: (inserted?: string | null) => boolean; timer: number } | null = null;
  // Number fields report no selection, so a retype shows only as an insertion that replaces a whole, non-empty value
  // with the inserted text. Typing elsewhere, as after Home or an arrow key, keeps the flag, and so does typing into
  // a field that was already empty when a character dropped (",5" gives 5). `retyped` says whether the current
  // insertion replaced the whole value when it can withdraw the flag; the keystroke that raised the flag cannot.
  let retyped: (() => boolean) | null = null;
  // A keystroke over the whole value can leave only the start of a number ("-" or "."), which the field reports as
  // empty, exactly as it reports a "-" typed beside the old digits. `typed` then holds the kept keystrokes since, and
  // the flag goes only once the field holds exactly those characters, so no old digit remains.
  let typed: string | null = null;
  // An IME (a keyboard that composes text before committing it) inserts its text through composition events, and
  // the field drops what it cannot read only when the text is committed. Chromium raises the commit's input event
  // before compositionend, carrying only the characters it kept ("225" for "22,5", "" for ","); WebKit's editor
  // raises compositionend first and inserts the text afterwards. So the composed text is checked once it has been
  // committed, as a paste is: `earlier` is the value before the composition, `data` the last composition input's data.
  // WebKit's insertFromComposition data is not trusted, as its paste data repeats text the field dropped.
  let composition: { earlier: string; data?: string | null; text?: string; timer?: number } | null = null;
  /** Checks a committed composition, if one is waiting: raises the flag when it lost a character. */
  function composed() {
    const ended = composition;
    if (ended?.text === undefined) return;
    window.clearTimeout(ended.timer); composition = null;
    const check = landing(ended.earlier, ended.text, element);
    if (!check) return;
    // A kept "-", "." or "e" can leave no new digit to see ("22" stays 22 after "."; "-" reads as empty); Chromium's
    // commit then carries the composed text unchanged. Any new digit in the value has to show the text itself.
    const partial = ended.data === ended.text && (element.value === ended.earlier || element.value === '');
    if (!check.kept() && !partial) { typed = null; report(true); }
    else if (ended.earlier !== '' && check.whole()) report(false);
  }
  /** Settles the waiting insertion; true when it was lost and the field is now flagged. */
  function settle(kept: boolean, inserted?: string | null) {
    if (!pending) return false;
    window.clearTimeout(pending.timer);
    const { lost } = pending; pending = null;
    if (kept && !lost(inserted)) return false;
    typed = null;
    report(true);
    return true;
  }
  function rewrites(inputType: string) {
    // WebKit deletes the composed text to put the committed text in its place; the lifter deleted nothing.
    return (inputType.startsWith('delete') && inputType !== 'deleteCompositionText') || inputType.startsWith('history');
  }
  function before(event: Event) {
    const { inputType, data, dataTransfer } = event as InputEvent;
    if (inputType === 'deleteCompositionText' || inputType === 'insertFromComposition') return;
    // Any other insertion comes after the committed composition, whose value it is about to change.
    composed();
    const flagged = settle(false);
    retyped = null;
    const replacing = !flagged && element.value !== '';
    const since = typed; typed = null;
    if (rewrites(inputType)) { report(false); return; }
    let lost: ((inserted?: string | null) => boolean) | undefined;
    // When one insertText carries "22,5", as DevTools Input.insertText sends it, Chromium and the Android WebView
    // keep 225 and still raise input. Gboard's clipboard chip sends that kind of event, though it was seen only in
    // text fields, so text longer than one keystroke from any keyboard or tool is checked as a paste is. WebKit
    // strips what it drops from that event's data first, so there such a loss cannot be seen.
    const keystroke = inputType === 'insertText' && (data ?? '').length < 2;
    if (keystroke) {
      lost = inserted => !data || inserted === '';
      const text = !data ? null : replacing ? data : since === null ? null : since + data;
      retyped = text === null ? null : () => {
        if (element.value === text) return true;
        if (element.value === '') typed = text;
        return false;
      };
    }
    else if (inputType === 'insertText' || inputType === 'insertFromPaste' || inputType === 'insertFromDrop') {
      // Inserted text arrives whole, whether typed at once, pasted or dragged in, so it was kept when it sits intact
      // between a start and an end of the earlier value; a comma the field read shows as a point. Digits already in
      // the field must not stand in for lost ones.
      const check = landing(element.value, data ?? dataTransfer?.getData('text/plain') ?? '', element);
      if (check) { lost = () => !check.kept(); retyped = replacing ? check.whole : null; }
    }
    if (lost) pending = { lost, timer: window.setTimeout(() => settle(false)) };
  }
  function input(event: Event) {
    // Stepping by arrow keys or spin buttons ends with a plain Event, never an InputEvent; Chromium's beforeinput
    // carries the stepped value as inserted text, which would read as a retype. A step neither drops nor retypes.
    if (!(event instanceof InputEvent)) {
      if (pending) window.clearTimeout(pending.timer);
      pending = null; retyped = null;
      return;
    }
    if (composition && (event.inputType === 'insertCompositionText' || event.inputType === 'insertFromComposition')) {
      composition.data = event.inputType === 'insertCompositionText' ? event.data : undefined;
    }
    if (event.inputType === 'insertFromComposition') composed();
    const flagged = settle(true, event.data);
    if (!flagged && (rewrites(event.inputType) || retyped?.())) report(false);
    retyped = null;
  }
  function start() { composed(); composition = { earlier: element.value }; }
  function end(event: Event) {
    if (!composition) return;
    composition.text = (event as CompositionEvent).data ?? '';
    // WebKit's insertion follows in the same task and checks it then; in Chromium the value is already final.
    composition.timer = window.setTimeout(composed);
  }
  element.addEventListener('beforeinput', before);
  element.addEventListener('input', input);
  element.addEventListener('compositionstart', start);
  element.addEventListener('compositionend', end);
  return {
    // By the time a save runs, an insertion with no input event yet was dropped.
    flush: () => { composed(); settle(false); },
    release: () => {
      if (pending) window.clearTimeout(pending.timer);
      if (composition) window.clearTimeout(composition.timer);
      pending = null; composition = null;
      element.removeEventListener('beforeinput', before);
      element.removeEventListener('input', input);
      element.removeEventListener('compositionstart', start);
      element.removeEventListener('compositionend', end);
    },
  };
}

/**
 * Checks text inserted whole into a field that held `earlier`, or gives null when there is no text. The text was kept
 * when it sits intact in place of some run of the earlier value, a comma the field read showing as a point, or when the
 * whole value is the number the text means (`whole`, which over a non-empty value is a retype).
 */
function landing(earlier: string, inserted: string, field: HTMLInputElement) {
  const pasted = inserted.trim();
  if (!pasted) return null;
  const text = pasted.replace(/,/g, '.');
  const number = tidied(pasted);
  const whole = () => field.value === text || field.value === number;
  return { kept: () => spliced(earlier, field.value, text) || whole(), whole };
}

/**
 * Whether `after` is `text` put in place of some run of the field's earlier text, which a number field shows but
 * does not report: no caret or selection is readable, so any placement counts. The earlier value can lack what the
 * field shows: a trailing point ("5." reports 5), or a lone "-", "." or "-." (reported as empty).
 */
function spliced(before: string, after: string, text: string) {
  const shown = before === '' ? ['', '.', '-', '-.'] : before.includes('.') ? [before] : [before, `${before}.`];
  return shown.some(earlier => {
    for (let at = after.indexOf(text); at !== -1; at = after.indexOf(text, at + 1)) {
      const head = after.slice(0, at); const tail = after.slice(at + text.length);
      if (head.length + tail.length <= earlier.length && earlier.startsWith(head) && earlier.endsWith(tail)) return true;
    }
    return false;
  });
}

/**
 * The value a number field holds for a pasted number it tidied, or null for any other text. Chromium and WebKit keep
 * "+5" and "5." as 5, and WebKit reads a typographic minus as "-", so the number survives; letters, commas and
 * anything else the field drops may carry meaning ("50 lb" in a kg field, "1,000"), so those pastes stay flagged.
 */
function tidied(text: string) {
  const match = /^([+\u2212-]?)(\d+(?:\.\d+|\.)?)$/.exec(text);
  if (!match) return null;
  return (match[1] === '+' || match[1] === '' ? '' : '-') + match[2].replace(/\.$/, '');
}
