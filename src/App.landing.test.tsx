import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { Capacitor } from '@capacitor/core';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createWorkoutRepository } from '@/store/workoutRepository';
import { createWorkoutStore, type WorkoutStore } from '@/store/useWorkoutStore';
import { settleLoadingScreen } from './testNavigation';
import App from './App';

// The shared test setup hides the landing page from every other App test; this file
// checks the real first-run behaviour.
vi.unmock('@/components/introPreference');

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
const landing = () => container.querySelector<HTMLElement>('.landing');
const shell = () => container.firstElementChild as HTMLElement;
function button(name: string, scope: ParentNode = document) {
  const found = [...scope.querySelectorAll('button')].find(element => (element.getAttribute('aria-label') ?? element.textContent) === name);
  expect(found, `button ${name}`).toBeDefined();
  return found!;
}
async function click(element: HTMLElement) { await act(async () => element.click()); }
const homeHeading = () => [...container.querySelectorAll('h1')].find(element => element.textContent === 'Workout')!;


it('shows the landing page instead of the app on first run, and remembers Open app', async () => {
  await render();
  const page = landing();
  expect(page, 'first run shows the landing page').not.toBeNull();
  // A page, not a pop-up over the app.
  expect(container.querySelector('[role="dialog"]')).toBeNull();
  expect(shell().hidden).toBe(true);
  expect(document.activeElement).toBe(page!.querySelector('h1'));
  const text = page!.textContent!;
  for (const claim of ['31 exercises', 'unvalidated', 'never uploaded', 'Estimates', 'not a verdict on your form',
    'Saved on this device', 'optional', 'guest', 'Drawn example, not a real recording']) expect(text).toContain(claim);

  await click(button('Open app', page!));
  expect(landing()).toBeNull();
  expect(shell().hidden).toBe(false);
  expect(localStorage.getItem('gymbro-intro-v2')).toBe('seen');
  expect(document.activeElement).toBe(homeHeading());
});

it('opens the workout log or video analysis from its two actions', async () => {
  await render();
  await click(button('Analyze a video', landing()!));
  expect(landing()).toBeNull();
  await settleLoadingScreen();
  expect(container.querySelector('nav [aria-current="page"]')!.textContent).toBe('Analyze');
  await click(button('Settings'));
  await click(button('Show welcome page'));
  await click(button('Start logging', landing()!));
  expect(container.querySelector('nav [aria-current="page"]')!.textContent).toBe('Workout');
});

it('leads with logging on a phone and video analysis on a wide screen', async () => {
  const primary = () => landing()!.querySelector('.btn-primary')!.textContent;
  await render();
  expect(primary()).toBe('Start logging');
  await act(async () => root.unmount());
  vi.stubGlobal('matchMedia', (media: string) => ({ media, matches: media.includes('min-width'), addEventListener() {}, removeEventListener() {} }));
  root = createRoot(container);
  await render();
  expect(primary()).toBe('Analyze a video');
  vi.unstubAllGlobals();
});

it('keeps the app and its state mounted while the landing page is open again', async () => {
  localStorage.setItem('gymbro-intro-v2', 'seen');
  await render();
  expect(landing()).toBeNull();
  const main = shell().querySelector('main');
  await click(button('Settings'));
  await click(button('Show welcome page'));
  expect(landing()).not.toBeNull();
  await act(async () => landing()!.querySelector('h1')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
  expect(landing()).toBeNull();
  expect(shell().querySelector('main')).toBe(main);
  expect(document.activeElement).toBe(homeHeading());
});

it('shows the landing page when the device setting cannot be read', async () => {
  vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new DOMException('blocked', 'SecurityError'); });
  await render();
  expect(landing()).not.toBeNull();
});

// A screen reader announces a status region when its text changes, not when the region is inserted with its text.
it('says when the device cannot remember the choice, and again after the next visit', async () => {
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new DOMException('full', 'QuotaExceededError'); });
  await render();
  const notice = 'The welcome page may show again next time you open the app.';
  const main = shell().querySelector('main')!;
  const regions = [...main.querySelectorAll(':scope > [role="status"]')];
  expect(regions.map(region => region.textContent)).not.toContain(notice);
  await click(button('Open app', landing()!));
  const region = [...main.querySelectorAll('[role="status"]')].find(element => element.textContent === notice);
  expect(regions).toContain(region);
  await click(button('Settings'));
  await click(button('Show welcome page'));
  expect(region!.textContent).toBe('');
  await click(button('Open app', landing()!));
  expect(region!.textContent).toBe(notice);
});
