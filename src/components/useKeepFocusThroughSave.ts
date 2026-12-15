import { useEffect, useLayoutEffect, useRef } from 'react';

/** Fields that bring up the phone keyboard; the set form blurs these after a save on purpose. */
function takesTyping(element: Element) {
  return element instanceof HTMLTextAreaElement || (element instanceof HTMLInputElement
    && !['checkbox', 'radio', 'button', 'submit', 'reset'].includes(element.type));
}

/**
 * Screens guard against double submits by disabling their forms while the workout store saves. Chromium then
 * moves keyboard focus from the pressed control to the page body, and leaves it there when the form is enabled
 * again, so a keyboard or screen-reader user starts again from the top. Focus the control again when the save
 * ends, but only if focus is still on the body and the control is still on screen and enabled. A screen that
 * removes the control, or keeps it disabled, places focus itself.
 */
export function useKeepFocusThroughSave(busy: boolean) {
  // Chromium takes focus away while React disables the form, before any effect of that render runs, so the
  // control is caught as it loses focus to nothing. Any later focus means the person or the screen moved on.
  const dropped = useRef<HTMLElement | null>(null);
  useEffect(() => {
    function lost(event: FocusEvent) {
      if (!event.relatedTarget && event.target instanceof HTMLElement && event.target.matches(':disabled')) dropped.current = event.target;
    }
    function moved() { dropped.current = null; }
    document.addEventListener('focusout', lost);
    document.addEventListener('focusin', moved);
    return () => { document.removeEventListener('focusout', lost); document.removeEventListener('focusin', moved); };
  }, []);
  const pressed = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
    if (busy) { pressed.current = dropped.current; dropped.current = null; return; }
    const control = pressed.current;
    pressed.current = null;
    // Layout effects of the screens below run first, so focus a screen placed itself is left alone.
    const active = document.activeElement;
    if (!control?.isConnected || control.matches(':disabled') || takesTyping(control) || (active && active !== document.body)) return;
    control.focus();
  }, [busy]);
}
