import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { Capacitor } from '@capacitor/core';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createWorkoutRepository } from '@/store/workoutRepository';
import { createWorkoutStore, type WorkoutStore } from '@/store/useWorkoutStore';
import App from './App';
import { settleLoadingScreen } from './testNavigation';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root;
let container: HTMLDivElement;
let store: WorkoutStore;
beforeEach(() => {
  vi.spyOn(Capacitor, 'isNativePlatform').mockReturnValue(false);
  store = createWorkoutStore(createWorkoutRepository(new IDBFactory()));
  container = document.createElement('div'); document.body.append(container); root = createRoot(container);
});
afterEach(async () => { await act(async () => root.unmount()); document.body.replaceChildren(); vi.restoreAllMocks(); });
function idle() {
  if (!store.getState().busy) return Promise.resolve();
  return new Promise<void>(resolve => { const off = store.subscribe(s => { if (!s.busy) { off(); resolve(); } }); });
}
async function tab(name: string) {
  const nav = container.querySelector('nav[aria-label="Main navigation"]')!;
  const found = [...nav.querySelectorAll('button')].find(el => el.textContent?.trim() === name)!;
  await act(async () => { found.click(); await idle(); });
  await settleLoadingScreen();
}
const screen = () => container.querySelector('main .screen-fade');

it('shows each screen in a fresh fading wrapper so the fade replays on every change', async () => {
  await act(async () => root.render(<App workouts={store} />)); await act(idle);
  const home = screen();
  expect(home?.textContent).toContain('Workout');
  await tab('History');
  const history = screen();
  expect(history?.textContent).toContain('Workout history');
  expect(history).not.toBe(home);
  expect(container.querySelectorAll('main .screen-fade')).toHaveLength(1);
});

