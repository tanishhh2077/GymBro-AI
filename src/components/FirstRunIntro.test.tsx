import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { FirstRunIntro, ShowIntroAgain } from './FirstRunIntro';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root;
let container: HTMLDivElement;
beforeEach(() => { container = document.createElement('div'); document.body.append(container); root = createRoot(container); });
afterEach(async () => { await act(async () => root.unmount()); container.remove(); });

const intro = { open: false, notice: '', show: () => {}, close: () => {} };
const status = () => container.querySelector('[role="status"]');

// A screen reader announces a status region when its text changes, not when the region is inserted with its text.
it('keeps the intro notice region beside Show intro again, empty until the notice arrives in the same node', async () => {
  await act(async () => root.render(<ShowIntroAgain intro={intro} />));
  const region = status()!;
  expect(region.textContent).toBe('');
  expect(region.className).toBe('sr-only');
  await act(async () => root.render(<ShowIntroAgain intro={{ ...intro, notice: 'The intro may show again next time you open the app.' }} />));
  expect(status()).toBe(region);
  expect(region.textContent).toBe('The intro may show again next time you open the app.');
  expect(region.className).toBe('text-xs text-slate-500');
});

// A tap on the dimmed backdrop, or on the intro's text, used to move focus to the page body. Escape then did nothing,
// and Shift+Tab reached the hidden page behind the intro, where Enter pressed a control the person could not see.
it('keeps focus in the intro after a tap beside it or on its text', async () => {
  const close = vi.fn();
  await act(async () => root.render(<FirstRunIntro onClose={close} />));
  const dialog = container.querySelector<HTMLElement>('[role="dialog"]')!;
  const backdrop = dialog.parentElement!;
  const press = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
  backdrop.dispatchEvent(press);
  expect(press.defaultPrevented, 'a press on the backdrop leaves focus where it was').toBe(true);
  // A browser focuses the nearest focusable ancestor of tapped text, which must be the dialog itself.
  expect(dialog.tabIndex).toBe(-1);
  dialog.focus();
  await act(async () => dialog.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true, cancelable: true })));
  expect(document.activeElement?.textContent).toBe('Next');
  dialog.focus();
  await act(async () => dialog.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })));
  expect(close).toHaveBeenCalledOnce();
});

// At 320 x 640 with Larger text the third step is taller than the screen. The intro sits at the bottom, so its title
// rose above the top edge where nothing could scroll to it. It now scrolls inside the screen instead (checked in Chromium).
it('lets an intro taller than the screen scroll inside it', async () => {
  await act(async () => root.render(<FirstRunIntro onClose={() => {}} />));
  const classes = container.querySelector('[role="dialog"]')!.classList;
  expect(classes.contains('max-h-full')).toBe(true);
  expect(classes.contains('overflow-y-auto')).toBe(true);
});
