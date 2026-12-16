import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ExercisePicker } from './ExercisePicker';
import { REPEAT_GAP_MS } from './LiveStatus';
import { emptyWorkoutData } from '@/core/workouts';

// Its own file: the favorites controller is shared for the whole module, so a notice from another test would remain.
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let container: HTMLDivElement;
let root: Root;
beforeEach(() => { container = document.createElement('div'); document.body.append(container); root = createRoot(container); });
afterEach(() => { act(() => root.unmount()); container.remove(); vi.restoreAllMocks(); vi.useRealTimers(); });

// A screen reader announces a status region when its text changes, not when the region is inserted with its text.
it('says the favorites notice in a region already in the open panel, and again for the next unsaved favorite', () => {
  vi.useFakeTimers();
  act(() => root.render(<ExercisePicker id="exercise" label="Exercise" value="" onChange={vi.fn()} data={emptyWorkoutData()} />));
  act(() => container.querySelector('summary')!.click());
  const regions = () => [...container.querySelectorAll('[role="status"]')];
  expect(regions()).toHaveLength(2);
  const notice = regions()[0];
  expect(notice.textContent).toBe('');
  expect(regions()[1].textContent).toMatch(/^Showing/);
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('blocked'); });
  act(() => container.querySelector<HTMLButtonElement>('[aria-label="Favorite Bench press"]')!.click());
  expect(regions()[0]).toBe(notice);
  expect(notice.textContent).toContain('Favorites apply for this session.');
  expect(notice.className).toBe('text-xs text-warn');
  act(() => container.querySelector<HTMLButtonElement>('[aria-label="Unfavorite Bench press"]')!.click());
  expect(notice.textContent).toBe('');
  act(() => { vi.advanceTimersByTime(REPEAT_GAP_MS); });
  expect(regions()[0]).toBe(notice);
  expect(notice.textContent).toContain('Favorites apply for this session.');
});
