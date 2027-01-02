import { vi } from 'vitest';

interface Emulation {
  engine: 'chromium' | 'webkit';
  /** Kept, because a step can outlive the test file, and Vitest then takes the Element global away. */
  prototype: Element;
  setAttribute: Element['setAttribute'];
  spy: unknown;
  frame?: number;
  timer?: ReturnType<typeof setTimeout>;
  waiters: (() => void)[];
}
let current: Emulation | null = null;

/**
 * jsdom keeps focus on a control that becomes disabled or hidden, so a test of focus around a save could pass there
 * and fail in the app. Measured on 2026-12-25 with React 18.3 (Chromium 156, Playwright's WebKit 27.2):
 *
 * - Chromium moves focus to the page body inside the call that disables a fieldset around the focused control, so
 *   before the layout effects of the React commit that disabled it.
 * - A control disabled itself, or inside an element that is hidden, keeps focus through the rest of that task, its
 *   microtasks, both kinds of React effect and the next frame's animation callbacks. Focus leaves in a task just
 *   after that frame's style update (or one the page forces by reading layout), and stays if the control is usable
 *   again by then. WebKit treats a disabled fieldset this way too.
 * - Either way exactly one blur and then one bubbling focusout fire on the control, with no related target, while
 *   document.activeElement is already the body. Nothing receives focus or focusin.
 *
 * React 18 sets disabled and hidden with setAttribute, so watch that call and do what the browser does: drop focus at
 * once for a Chromium fieldset, otherwise a frame and a task later. `runFocusFixup` runs that late step now and
 * `nextFocusFixup` waits for it. Undone by vi.restoreAllMocks().
 */
export function emulateChromiumDisabledBlur() { install('chromium'); }

/** As emulateChromiumDisabledBlur, but a disabled fieldset also drops focus only a frame later, as iOS's WebKit does. */
export function emulateWebKitDisabledBlur() { install('webkit'); }

function install(engine: Emulation['engine']) {
  const setAttribute = Element.prototype.setAttribute;
  const emulation: Emulation = { engine, prototype: Element.prototype, setAttribute, spy: null, waiters: [] };
  emulation.spy = vi.spyOn(Element.prototype, 'setAttribute').mockImplementation(function (this: Element, name: string, value: string) {
    setAttribute.call(this, name, value);
    if (name !== 'disabled' && name !== 'hidden') return;
    const focused = document.activeElement;
    if (!(focused instanceof HTMLElement) || !this.contains(focused)) return;
    if (engine === 'chromium' && name === 'disabled' && this !== focused && focused.matches(':disabled')) drop(emulation, focused);
    else schedule(emulation);
  });
  current = emulation;
}

function drop({ setAttribute }: Emulation, control: HTMLElement) {
  // jsdom's blur() fires exactly the browser's events but refuses a disabled control; a tabindex lets it through.
  const tabIndex = control.getAttribute('tabindex');
  if (tabIndex === null) setAttribute.call(control, 'tabindex', '-1');
  try { control.blur(); } finally { if (tabIndex === null) control.removeAttribute('tabindex'); }
}

function schedule(emulation: Emulation) {
  if (emulation.frame !== undefined || emulation.timer !== undefined) return;
  // Requested now, this callback runs before any the page requests later for the same frame, as the browser's style
  // update follows them all; the timer is the task after that update.
  emulation.frame = requestAnimationFrame(() => {
    emulation.frame = undefined;
    emulation.timer = setTimeout(() => { emulation.timer = undefined; fixup(emulation); }, 0);
  });
}

function fixup(emulation: Emulation) {
  // After vi.restoreAllMocks() the emulation is gone, and so is any step it left pending.
  if (current === emulation && emulation.prototype.setAttribute === emulation.spy) {
    const focused = document.activeElement;
    if (focused instanceof HTMLElement && focused !== document.body && (focused.matches(':disabled') || focused.closest('[hidden]'))) drop(emulation, focused);
  }
  for (const done of emulation.waiters.splice(0)) done();
}

/** Runs the late focus step now, as a style update the page forces, or an early frame, would. */
export function runFocusFixup() {
  if (!current) return;
  if (current.frame !== undefined) cancelAnimationFrame(current.frame);
  clearTimeout(current.timer);
  current.frame = undefined; current.timer = undefined;
  fixup(current);
}

/** Resolves once the pending late focus step has run, or at once when none is pending. */
export function nextFocusFixup() {
  const emulation = current;
  if (!emulation || (emulation.frame === undefined && emulation.timer === undefined)) return Promise.resolve();
  return new Promise<void>(resolve => emulation.waiters.push(resolve));
}
