import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react';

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
 *
 * A save the store could not confirm keeps every form disabled until saved workouts are reloaded, and no screen
 * places focus then. Focus `reload`, the one control that can help, and return to the pressed control once a
 * reload enables it again, unless it is a text field. Reload goes away as the reload starts, so with no control to
 * return to focus the heading in `screen`, as a change of screen does; a reload that fails brings Reload back with
 * focus. A screen's own Reload, marked `data-reloads-workouts`, counts as Reload too: it stays during the reload and
 * goes only once the reload works.
 */
export function useKeepFocusThroughSave(busy: boolean, recovery?: {
  reload: RefObject<HTMLElement | null>; screen: RefObject<HTMLElement | null>;
}) {
  const reload = recovery?.reload, screen = recovery?.screen;
  // A control inside a fieldset that React disables loses focus at once, before any effect of that render runs; a
  // control disabled itself keeps focus until Chromium's next rendering step, during or after the save. Either way it
  // is caught as it loses focus to nothing. Any later focus means the person or the screen moved on.
  const dropped = useRef<HTMLElement | null>(null);
  // The control whose refused save sent focus to Reload. Focus moving anywhere but Reload forgets it.
  const waiting = useRef<HTMLElement | null>(null);
  // Whether Reload holds focus. Removing a focused element fires no focus event, so this stays true as it goes.
  const onReload = useRef(false);
  useEffect(() => {
    function lost(event: FocusEvent) {
      if (!event.relatedTarget && event.target instanceof HTMLElement && event.target.matches(':disabled')) dropped.current = event.target;
    }
    function moved(event: FocusEvent) {
      dropped.current = null;
      onReload.current = event.target instanceof HTMLElement
        && ((!!reload?.current && event.target === reload.current) || event.target.hasAttribute('data-reloads-workouts'));
      if (!onReload.current) waiting.current = null;
    }
    document.addEventListener('focusout', lost);
    document.addEventListener('focusin', moved);
    return () => { document.removeEventListener('focusout', lost); document.removeEventListener('focusin', moved); };
  }, [reload]);
  const pressed = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
    const active = document.activeElement;
    if (busy) {
      pressed.current = dropped.current ?? (active instanceof HTMLElement && active.matches(':disabled') ? active : null);
      dropped.current = null; return;
    }
    const control = pressed.current ?? dropped.current;
    pressed.current = null; dropped.current = null;
    // Layout effects of the screens below run first, so focus a screen placed itself is left alone. A disabled control
    // still holding focus is about to lose it.
    if (active && active !== document.body && !(active === control && control.matches(':disabled'))) return;
    const offer = reload?.current;
    const offered = !!offer?.isConnected && !offer.matches(':disabled');
    if (waiting.current && !waiting.current.isConnected) waiting.current = null;
    const back = waiting.current;
    if (offered && control?.isConnected && control !== offer && control.matches(':disabled')) {
      waiting.current = control; offer!.focus(); return;
    }
    if (back && !back.matches(':disabled')) {
      waiting.current = null;
      // A text field would raise the phone keyboard again, so the screen's heading below takes focus instead.
      if (!takesTyping(back)) { back.focus(); return; }
    } else if (back && offered) {
      // A reload that failed brings Reload back while the control still waits for it.
      offer!.focus(); return;
    }
    if (onReload.current) {
      // The pressed Reload went as its reload started. It is back if that reload failed too.
      if (offered) { offer!.focus(); return; }
      if (!offer?.isConnected) {
        onReload.current = false;
        const heading = screen?.current?.querySelector<HTMLElement>('h1');
        if (heading && !heading.hasAttribute('tabindex')) heading.tabIndex = -1;
        (heading ?? screen?.current)?.focus();
        return;
      }
    }
    if (!control?.isConnected || control.matches(':disabled') || takesTyping(control)) return;
    control.focus();
  }, [busy, reload, screen]);
}
