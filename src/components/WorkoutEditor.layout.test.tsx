import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { emptyWorkoutData } from '@/core/workouts';
import { createWorkoutRepository } from '@/store/workoutRepository';
import { createWorkoutStore } from '@/store/useWorkoutStore';
import { WorkoutEditor } from './WorkoutEditor';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
let root: Root; let container: HTMLDivElement;
const field = (text: string) => {
  const label = [...container.querySelectorAll('label')].find(l => l.textContent === text)!;
  return document.getElementById(label.htmlFor)!;
};
beforeEach(async () => {
  const repository = createWorkoutRepository(new IDBFactory());
  await repository.save(0, { ...emptyWorkoutData(), active: { id: 'w', name: 'Synthetic', unit: 'kg', startedAt: 1000, finishedAt: null,
    exercises: [{ id: 'e', name: 'Bench', sets: [] }] } });
  const store = createWorkoutStore(repository); await store.getState().load();
  container = document.createElement('div'); document.body.append(container); root = createRoot(container);
  await act(async () => root.render(<WorkoutEditor store={store} onFinished={() => {}} />));
});
afterEach(async () => { await act(async () => root.unmount()); container.remove(); });

it('stacks the set type and RPE fields when the row is too narrow for "Warm-up" with room to spare', () => {
  // jsdom has no layout. In Chromium at 320 px with Larger text two equal columns left the Set type select 132.5 px,
  // and "Warm-up" with the select's padding and arrow needs 134 px (about 7rem at every text size), so the label
  // touched the arrow. Fields that start at 7.5rem in a wrapping row stack there and sit side by side at 360 px with
  // Larger text and at 390 px with any text size.
  const kind = field('Set type'); const rpe = field('RPE');
  const row = kind.parentElement!.parentElement!;
  expect(rpe.parentElement!.parentElement).toBe(row);
  expect(row.className).toMatch(/\bflex\b.*\bflex-wrap\b/);
  for (const input of [kind, rpe]) {
    expect(input.parentElement!.className).toContain('min-w-0');
    expect(Number(/flex-\[1_1_([\d.]+)rem\]/.exec(input.parentElement!.className)?.[1])).toBe(7.5);
  }
});
