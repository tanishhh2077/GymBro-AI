import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { Capacitor } from '@capacitor/core';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { emptyWorkoutData } from '@/core/workouts';
import { createWorkoutRepository } from '@/store/workoutRepository';
import { createWorkoutStore } from '@/store/useWorkoutStore';
import App from './App';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root;
let container: HTMLDivElement;
beforeEach(() => {
  vi.spyOn(Capacitor, 'isNativePlatform').mockReturnValue(false);
  container = document.createElement('div'); document.body.append(container); root = createRoot(container);
});
afterEach(async () => { await act(async () => root.unmount()); document.body.replaceChildren(); vi.restoreAllMocks(); });

function putRaw(factory: IDBFactory, value: unknown) {
  return new Promise<void>(resolve => {
    const open = factory.open('gymbro-workouts', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('library');
    open.onsuccess = () => {
      const tx = open.result.transaction('library', 'readwrite');
      tx.objectStore('library').put(value, 'current');
      tx.oncomplete = () => { open.result.close(); resolve(); };
    };
  });
}
const rescueButton = () => [...container.querySelectorAll('button')].find(b => b.textContent === 'Save unreadable data as a file');

it('offers a rescue file when the saved library cannot be opened', async () => {
  const factory = new IDBFactory();
  await putRaw(factory, { ...emptyWorkoutData(), history: 'not a list' });
  const store = createWorkoutStore(createWorkoutRepository(factory));
  await act(async () => { root.render(<App workouts={store} />); });
  await act(async () => { await store.getState().load(); });
  expect(container.querySelector('[role="alert"]')?.textContent).toMatch(/could not be opened/);
  expect(rescueButton()).toBeDefined();
});

it('does not offer a rescue file when the library opens normally', async () => {
  const store = createWorkoutStore(createWorkoutRepository(new IDBFactory()));
  await act(async () => { root.render(<App workouts={store} />); });
  await act(async () => { await store.getState().load(); });
  expect(rescueButton()).toBeUndefined();
});
