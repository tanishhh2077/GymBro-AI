import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { Capacitor } from '@capacitor/core';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createWorkoutRepository } from '@/store/workoutRepository';
import { createWorkoutStore, type WorkoutStore } from '@/store/useWorkoutStore';
import App from './App';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root;
let container: HTMLDivElement;
let store: WorkoutStore;
beforeEach(() => {
  vi.spyOn(Capacitor, 'isNativePlatform').mockReturnValue(false);
  localStorage.clear();
  store = createWorkoutStore(createWorkoutRepository(new IDBFactory()));
  container = document.createElement('div'); document.body.append(container); root = createRoot(container);
});
afterEach(async () => {
  await act(async () => root.unmount());
  document.body.replaceChildren(); localStorage.clear(); vi.restoreAllMocks();
});
async function render() {
  await act(async () => root.render(<App workouts={store} />));
  if (store.getState().busy) await act(async () => new Promise<void>(resolve => {
    const off = store.subscribe(state => { if (!state.busy) { off(); resolve(); } });
  }));
}
const dialog = () => container.querySelector<HTMLElement>('[role="dialog"]');
/** The current step's heading, below the intro's own title. */
const heading = () => dialog()!.querySelector('h3')!;
function button(name: string, scope: ParentNode = document) {
  const found = [...scope.querySelectorAll('button')].find(element => (element.getAttribute('aria-label') ?? element.textContent) === name);
  expect(found, `button ${name}`).toBeDefined();
  return found!;
}
const buttonNames = () => [...dialog()!.querySelectorAll('button')].map(element => element.textContent);
async function click(element: HTMLElement) { await act(async () => element.click()); }
async function press(key: string) {
  await act(async () => document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true })));
}
async function openIntro() { await click(button('Settings')); await click(button('Show intro again')); }

it('shows a labelled three-step intro from Settings, never by itself', async () => {
  await render();
  expect(dialog()).toBeNull();
  await openIntro();
  const intro = dialog();
  expect(intro, 'Settings opens the intro').not.toBeNull();
  expect(intro!.getAttribute('aria-modal')).toBe('true');
  const title = document.getElementById(intro!.getAttribute('aria-labelledby')!);
  expect(title?.textContent).toBe('Welcome to Narova');
  // DESIGN.md: no all-caps labels and no eyebrow text above headings. The welcome is the title.
  expect(title?.tagName).toBe('H2');
  expect(intro!.querySelector('.uppercase')).toBeNull();
  expect(intro!.textContent).toContain('Step 1 of 3');
  expect(heading().textContent).toBe('Log workouts and routines');
  expect(document.activeElement).toBe(heading());
  expect(buttonNames()).toEqual(['Skip intro', 'Next']);

  await click(button('Next', intro!));
  expect(dialog()!.textContent).toContain('Step 2 of 3');
  expect(heading().textContent).toBe('Progress, records and optional backups');
  expect(dialog()!.textContent).toContain('optional');
  expect(document.activeElement).toBe(heading());
  expect(buttonNames()).toEqual(['Skip intro', 'Back', 'Next']);

  await click(button('Back', dialog()!));
  expect(dialog()!.textContent).toContain('Step 1 of 3');
  await click(button('Next', dialog()!));
  await click(button('Next', dialog()!));
  expect(dialog()!.textContent).toContain('Step 3 of 3');
  expect(heading().textContent).toBe('Exercise video observations on this device');
  const text = dialog()!.textContent!;
  expect(text).toContain('31-entry catalog');
  expect(text).toContain('unvalidated');
  expect(text).toContain('never uploaded');
  expect(text).toContain('estimates');
  expect(buttonNames()).toEqual(['Skip intro', 'Back', 'Get started']);

  await click(button('Get started', dialog()!));
  expect(dialog()).toBeNull();
  expect(document.activeElement).toBe(button('Settings'));
});

it('closes with Skip intro or Escape on any step', async () => {
  await render();
  await openIntro();
  await click(button('Next', dialog()!));
  await click(button('Skip intro', dialog()!));
  expect(dialog()).toBeNull();
  expect(document.activeElement).toBe(button('Settings'));

  await click(button('Settings'));
  await click(button('Show intro again'));
  expect(dialog()!.textContent).toContain('Step 1 of 3');
  expect(document.activeElement).toBe(heading());
  await press('Escape');
  expect(dialog()).toBeNull();
  // The Settings sheet that held Show intro again has closed, so focus returns to the button that opened it.
  expect(document.activeElement).toBe(button('Settings'));
});

/**
 * The Settings sheet slides out for 150 ms and Radix decides where focus goes only when that animation ends.
 * jsdom runs no CSS animations, so the sheet would vanish at once and hide the window in which the intro can
 * close first. Report a running animation on the sheet until the test sends its end event. Undone by
 * vi.restoreAllMocks().
 */
function holdSheetCloseAnimation() {
  const computed = window.getComputedStyle.bind(window);
  vi.spyOn(window, 'getComputedStyle').mockImplementation((element, pseudo) => {
    const styles = computed(element, pseudo);
    if (!element.classList.contains('settings-sheet')) return styles;
    // Radix keeps the object it read when the sheet mounted. A browser's is live, and empty once the sheet is removed.
    return new Proxy(styles, {
      get: (target, key) => key !== 'animationName' ? Reflect.get(target, key)
        : element.isConnected ? `sheet-${element.getAttribute('data-state')}` : '',
    });
  });
  return async function endAnimation() {
    const sheet = document.querySelector<HTMLElement>('.settings-sheet[data-state="closed"]');
    expect(sheet, 'a closing Settings sheet').not.toBeNull();
    const end = Object.assign(new Event('animationend'), { animationName: 'sheet-closed' });
    await act(async () => { sheet!.dispatchEvent(end); });
    // Radix returns focus in a zero-delay timer after the sheet unmounts.
    await act(async () => { vi.runAllTimers(); });
    expect(document.querySelector('.settings-sheet')).toBeNull();
  };
}

// Android's back button reaches the intro as an Escape keydown on its focused element (nativeBackButton.ts).
it.each([
  ['before the Settings sheet has finished closing', true],
  ['after the Settings sheet has finished closing', false],
])('returns focus to the Settings button when back closes a reopened intro %s', async (_when, early) => {
  await render();
  const endAnimation = holdSheetCloseAnimation();
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  try {
    await click(button('Settings'));
    await click(button('Show intro again'));
    expect(document.activeElement).toBe(heading());
    if (!early) await endAnimation();
    await press('Escape');
    expect(dialog()).toBeNull();
    expect(document.activeElement).toBe(button('Settings'));
    if (early) await endAnimation();
    expect(document.activeElement).toBe(button('Settings'));
  } finally { vi.useRealTimers(); }
});

it('still returns focus to the Settings button when the sheet closes without the intro', async () => {
  await render();
  const endAnimation = holdSheetCloseAnimation();
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  try {
    // The first close follows an intro that was opened and closed from Settings, so its choice must not linger.
    await click(button('Settings'));
    await click(button('Show intro again'));
    await press('Escape');
    await endAnimation();
    await click(button('Settings'));
    await press('Escape');
    await endAnimation();
    expect(document.activeElement).toBe(button('Settings'));
  } finally { vi.useRealTimers(); }
});

it('keeps Tab focus inside the open intro', async () => {
  await render();
  await openIntro();
  await click(button('Next', dialog()!));
  const [skip, , next] = dialog()!.querySelectorAll('button');
  next.focus();
  await press('Tab');
  expect(document.activeElement).toBe(skip);
  await act(async () => skip.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true })));
  expect(document.activeElement).toBe(next);
});

it('returns focus to the Settings button after Get started', async () => {
  await render();
  await openIntro();
  for (const step of ['Next', 'Next', 'Get started']) await click(button(step, dialog()!));
  expect(document.activeElement).toBe(button('Settings'));
});
