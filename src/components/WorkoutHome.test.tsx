import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { WorkoutData } from '@/types/workout';
import { emptyWorkoutData } from '@/core/workouts';
import { WorkoutHome } from './WorkoutHome';
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root, host: HTMLDivElement;
beforeEach(() => { host = document.createElement('div'); document.body.append(host); root = createRoot(host); });
afterEach(async () => { await act(async () => root.unmount()); host.remove(); });
const noop = () => {};
const render = (data: WorkoutData) => act(async () => root.render(<WorkoutHome data={data} available busy={false}
  onWorkout={noop} onRoutines={noop} onStartRoutine={noop} onHistory={noop} onBackup={noop} />));
/** The accessible description: the text of every element aria-describedby names, in order. */
const description = (element: Element) => (element.getAttribute('aria-describedby') ?? '').split(/\s+/).filter(Boolean)
  .map(id => document.getElementById(id)?.textContent ?? '').join(' ');

// The slab's aria-label replaces its content as the spoken name, so the detail line under the
// title (the active workout's name) was never announced. It is now the button's description.
it('describes the start slab with its visible detail line', async () => {
  await render(emptyWorkoutData());
  const start = host.querySelector('.training-start')!;
  expect(start.getAttribute('aria-label')).toBe('Start workout');
  expect(description(start)).toBe('Add exercises as you go.');
});

it('describes the resume slab with the active workout name', async () => {
  await render({ ...emptyWorkoutData(), active: { id: 'a', name: 'Synthetic leg day', unit: 'kg', startedAt: 1, finishedAt: null, exercises: [] } });
  const resume = host.querySelector('.training-start')!;
  expect(resume.getAttribute('aria-label')).toBe('Resume workout');
  expect(description(resume)).toBe('Synthetic leg day');
});

// A phone app resumed the next morning keeps its old render, so the date under the heading
// must follow the clock rather than the moment Home first appeared.
it('moves the date under the heading to the new day after midnight', async () => {
  vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
  try {
    vi.setSystemTime(new Date(2026, 11, 14, 23, 59, 30));
    await render(emptyWorkoutData());
    const date = () => host.querySelector('.page-heading p')!.textContent;
    expect(date()).toContain('14');
    await act(async () => vi.advanceTimersByTime(60_000));
    expect(date()).toContain('15');
    vi.setSystemTime(new Date(2026, 11, 16, 7, 0));
    await act(async () => document.dispatchEvent(new Event('visibilitychange')));
    expect(date()).toContain('16');
  } finally { vi.useRealTimers(); }
});

it('stops following the clock when Home closes', async () => {
  await render(emptyWorkoutData());
  const added = vi.spyOn(document, 'addEventListener');
  const removed = vi.spyOn(document, 'removeEventListener');
  const cleared = vi.spyOn(window, 'clearInterval');
  await act(async () => root.render(<></>));
  // Home and its backup reminder each listen for the app returning from the background.
  expect(removed.mock.calls.filter(([type]) => type === 'visibilitychange')).toHaveLength(2);
  expect(cleared).toHaveBeenCalled();
  expect(added).not.toHaveBeenCalled();
  vi.restoreAllMocks();
});

// A workout from last December read "Tue, Dec 16", the same as one from this December.
// History always shows the year, so the last-workout row does as well.
it('shows the year of the last workout', async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  try {
    vi.setSystemTime(new Date(2026, 11, 15, 9, 0));
    const workout = (finishedAt: number) => ({ id: 'w', name: 'Synthetic upper day', unit: 'kg' as const, startedAt: finishedAt - 60_000,
      finishedAt, exercises: [] });
    const row = () => host.querySelector('.last-session__row')!.textContent;
    await render({ ...emptyWorkoutData(), history: [workout(new Date(2025, 11, 16, 18, 0).getTime())] });
    expect(row()).toContain('2025');
    expect(row()).toContain('16');
    await render({ ...emptyWorkoutData(), history: [workout(new Date(2026, 11, 14, 18, 0).getTime())] });
    expect(row()).toContain('2026');
  } finally { vi.useRealTimers(); }
});

// A screen reader names the region when moving into it; "Saved routines" did not match the visible heading.
it('names the routines region by its visible Routines heading', async () => {
  await render(emptyWorkoutData());
  const region = host.querySelector('section.routine-section')!;
  expect(region.hasAttribute('aria-label')).toBe(false);
  const heading = document.getElementById(region.getAttribute('aria-labelledby') ?? '');
  expect(heading?.tagName).toBe('H2');
  expect(heading?.textContent).toBe('Routines');
  expect(region.contains(heading)).toBe(true);
});

// The section links reach 12 px into the page's 16 px margin so their text lines up with the cards. A focus ring
// 4 px outside the button then ran past the screen's right edge at 390 px, which cut off its right side.
it('draws the section links\' focus ring on the button edge, inside the screen', async () => {
  await render(emptyWorkoutData());
  const manage = [...host.querySelectorAll('button')].find(button => button.textContent === 'Manage routines')!;
  const tokens = manage.className.split(/\s+/);
  expect(tokens).toContain('-mx-3');
  expect(tokens).toContain('focus-visible:outline-offset-0');
});
