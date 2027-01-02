import { act, useEffect, useLayoutEffect, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { emulateChromiumDisabledBlur, emulateWebKitDisabledBlur, nextFocusFixup, runFocusFixup } from './testFocus';

// These tests encode what Chromium 156 and Playwright's WebKit 27.2 did on 2026-12-25 with React 18.3 when a
// focused button became disabled or hidden. Each event is logged with what document.activeElement was then.
let log: string[];
const name = (target: EventTarget | null) => target === document.body ? 'body' : target instanceof HTMLElement ? target.id || target.tagName.toLowerCase() : String(target);
function record(event: Event) {
  const related = (event as FocusEvent).relatedTarget;
  log.push(`${event.type} ${name(event.target)} related=${name(related)} active=${name(document.activeElement)}`);
}
beforeEach(() => {
  log = [];
  for (const type of ['focus', 'blur', 'focusin', 'focusout']) window.addEventListener(type, record, true);
  document.body.innerHTML = '<div id="wrap"><fieldset id="set"><button id="save" type="button">Save</button></fieldset></div>';
  document.getElementById('save')!.focus();
  log = [];
});
afterEach(() => {
  for (const type of ['focus', 'blur', 'focusin', 'focusout']) window.removeEventListener(type, record, true);
  vi.restoreAllMocks(); document.body.replaceChildren();
});
const save = () => document.getElementById('save')!;
const frame = () => new Promise(resolve => requestAnimationFrame(resolve));
// Both engines fire exactly these, with focus already on the body; nothing receives focus or focusin.
const dropped = ['blur save related=null active=body', 'focusout save related=null active=body'];

describe('Chromium', () => {
  beforeEach(() => emulateChromiumDisabledBlur());

  it('moves focus to the body inside the call that disables the fieldset, firing one blur and one focusout', () => {
    document.getElementById('set')!.setAttribute('disabled', '');
    expect(document.activeElement).toBe(document.body);
    expect(log).toEqual(dropped);
  });

  it('keeps focus on a button disabled itself through microtasks and the next frame callbacks', async () => {
    save().setAttribute('disabled', '');
    await Promise.resolve();
    expect(document.activeElement).toBe(save());
    // A callback requested after the change runs in the same frame as the style update that drops focus.
    await frame();
    expect(document.activeElement).toBe(save());
    expect(log).toEqual([]);
    await nextFocusFixup();
    expect(document.activeElement).toBe(document.body);
    expect(log).toEqual(dropped);
  });

  it('does nothing in a step left pending once the test file is over and its page is gone', async () => {
    save().setAttribute('disabled', '');
    const fixup = nextFocusFixup();
    vi.restoreAllMocks(); await frame();
    vi.stubGlobal('Element', undefined); vi.stubGlobal('document', undefined);
    try { await fixup; } finally { vi.unstubAllGlobals(); }
    expect(log).toEqual([]);
  });

  it('drops focus from a button inside an element that is hidden, a frame later', async () => {
    document.getElementById('wrap')!.setAttribute('hidden', '');
    expect(document.activeElement).toBe(save());
    await nextFocusFixup();
    expect(document.activeElement).toBe(document.body);
    expect(log).toEqual(dropped);
  });

  it('leaves focus alone, with no events, when the button is usable again before the frame', async () => {
    save().setAttribute('disabled', '');
    save().removeAttribute('disabled');
    await nextFocusFixup();
    expect(document.activeElement).toBe(save());
    expect(log).toEqual([]);
  });

  it('runs the late step at once when a test asks, as a forced style update or an early frame would', () => {
    save().setAttribute('disabled', '');
    runFocusFixup();
    expect(document.activeElement).toBe(document.body);
    expect(log).toEqual(dropped);
  });

  it('does nothing once restored', async () => {
    save().setAttribute('disabled', '');
    vi.restoreAllMocks();
    await new Promise(resolve => setTimeout(resolve, 50));
    expect(document.activeElement).toBe(save());
  });
});

describe('WebKit', () => {
  beforeEach(() => emulateWebKitDisabledBlur());

  it('keeps focus in a disabled fieldset until a frame later', async () => {
    document.getElementById('set')!.setAttribute('disabled', '');
    expect(document.activeElement).toBe(save());
    await frame();
    expect(log).toEqual([]);
    await nextFocusFixup();
    expect(document.activeElement).toBe(document.body);
    expect(log).toEqual(dropped);
  });
});

describe('with React', () => {
  let root: Root;
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  beforeEach(() => { document.body.replaceChildren(); root = createRoot(document.body.appendChild(document.createElement('div'))); });
  afterEach(async () => { await act(async () => root.unmount()); });

  function Form({ own }: { own: boolean }) {
    const [busy, setBusy] = useState(false);
    useLayoutEffect(() => { log.push(`layout effect busy=${busy} active=${name(document.activeElement)}`); });
    useEffect(() => { log.push(`effect busy=${busy} active=${name(document.activeElement)}`); });
    const button = <button id="save" type="button" disabled={own && busy} onClick={() => setBusy(true)}>Save</button>;
    return own ? button : <fieldset disabled={busy}>{button}</fieldset>;
  }
  async function click(own: boolean) {
    emulateChromiumDisabledBlur();
    await act(async () => root.render(<Form own={own} />));
    save().focus(); log = [];
    await act(async () => save().click());
  }

  it('drops focus from a fieldset as React commits, before the layout effects run', async () => {
    await click(false);
    expect(log).toEqual([...dropped, 'layout effect busy=true active=body', 'effect busy=true active=body']);
  });

  it('drops focus from a button disabled itself only after the layout and passive effects of that commit', async () => {
    await click(true);
    expect(log).toEqual(['layout effect busy=true active=save', 'effect busy=true active=save']);
    await act(() => nextFocusFixup());
    expect(log.slice(2)).toEqual(dropped);
  });
});
