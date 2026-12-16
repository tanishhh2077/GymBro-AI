import { useLayoutEffect, useRef, useState } from 'react';

/** How long a repeated message stays away, so a screen reader sees the region empty before the text returns. */
export const REPEAT_GAP_MS = 150;

/**
 * True for a short moment after `message` is said again with a new `repeat` value: the caller
 * empties its own region then, so the same content returns as a change. For a region whose content
 * is more than one line of text; LiveStatus uses it for its message.
 */
export function useRepeatGap(message: string, repeat: unknown): boolean {
  const [blank, setBlank] = useState(false);
  const said = useRef({ message, repeat });
  // A layout effect, so the region is emptied before the browser paints the repeated content.
  useLayoutEffect(() => {
    const before = said.current;
    said.current = { message, repeat };
    if (!message || before.message !== message || Object.is(before.repeat, repeat)) return;
    setBlank(true);
    const timer = window.setTimeout(() => setBlank(false), REPEAT_GAP_MS);
    return () => { window.clearTimeout(timer); setBlank(false); };
  }, [message, repeat]);
  return blank;
}
