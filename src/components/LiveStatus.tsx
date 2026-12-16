import { useLayoutEffect, useRef, useState } from 'react';

/** How long a repeated message stays away, so a screen reader sees the region empty before the text returns. */
export const REPEAT_GAP_MS = 150;

/**
 * A polite status region that stays on the page and only swaps its text. Screen readers announce
 * changes inside a live region they already know; a region inserted together with its text is
 * often not announced at all. Empty, the region is visually hidden and out of the layout, so the
 * page does not move until a message arrives.
 *
 * Setting the same text again changes nothing a screen reader can notice. A caller whose message
 * can be said twice passes a new `repeat` value with each saying (any value that changes, such as
 * a fresh object): the region empties for a moment and the same text comes back as a change.
 *
 * `quiet` keeps the text but stops announcing its changes, for a copy that another region on
 * screen is saying at the same time. Turning it off later announces nothing, because the text
 * does not change then.
 */
export function LiveStatus({ message, repeat, className, quiet = false }: {
  message: string; repeat?: unknown; className?: string; quiet?: boolean;
}) {
  const [blank, setBlank] = useState(false);
  const said = useRef({ message, repeat });
  // A layout effect, so the region is emptied before the browser paints the repeated text.
  useLayoutEffect(() => {
    const before = said.current;
    said.current = { message, repeat };
    if (!message || before.message !== message || Object.is(before.repeat, repeat)) return;
    setBlank(true);
    const timer = window.setTimeout(() => setBlank(false), REPEAT_GAP_MS);
    return () => { window.clearTimeout(timer); setBlank(false); };
  }, [message, repeat]);
  const text = blank ? '' : message;
  return <p role="status" aria-live={quiet ? 'off' : 'polite'} className={text ? className : 'sr-only'}>{text}</p>;
}
