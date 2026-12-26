import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { beforeEach, afterEach, expect, it, vi } from 'vitest';
import { ExercisePicker } from './ExercisePicker';
import { emptyWorkoutData } from '@/core/workouts';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let container: HTMLDivElement;
let root: Root;
beforeEach(() => { container = document.createElement('div'); document.body.append(container); root = createRoot(container); });
afterEach(() => { act(() => root.unmount()); container.remove(); vi.restoreAllMocks(); });

it('favorites without selecting or submitting, filters equipment and exposes session fallback', () => {
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('blocked'); });
  const change = vi.fn();
  const data = { ...emptyWorkoutData(), routines: [{ id: 'routine', name: 'Plan', unit: 'kg' as const,
    exercises: [{ id: 'one', name: 'My exercise' }] }] };
  act(() => root.render(<ExercisePicker id="exercise" label="Exercise" value="" onChange={change} data={data} />));
  act(() => container.querySelector('summary')!.click());
  const favorite = container.querySelector<HTMLButtonElement>('[aria-label="Favorite Bench press"]')!;
  expect(favorite).not.toBeNull();
  expect(favorite.type).toBe('button');
  act(() => favorite.click());
  expect(change).not.toHaveBeenCalled();
  expect(container.querySelector('li')!.textContent).toContain('Bench press');
  expect(container.textContent).toContain('session');
  expect(container.querySelector('[role=status]')!.classList.contains('text-warn')).toBe(true);
  const select = container.querySelector('select')!;
  act(() => { select.value = 'Dumbbell'; select.dispatchEvent(new Event('change', { bubbles: true })); });
  expect(container.querySelector('[aria-label="Use Bench press"]')).toBeNull();
  const search = container.querySelector('input[type="search"]')!;
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(search, 'My exercise');
    search.dispatchEvent(new Event('input', { bubbles: true }));
  });
  const custom = container.querySelector<HTMLButtonElement>('[aria-label="Use My exercise"]')!;
  expect(custom).not.toBeNull();
  act(() => custom.click());
  expect(change).toHaveBeenCalledWith('My exercise');
});

it('mounts the library controls only while the panel is open and keeps the search between openings', () => {
  const change = vi.fn();
  act(() => root.render(<ExercisePicker id="exercise" label="Exercise" value="" onChange={change} data={emptyWorkoutData()} />));
  const details = container.querySelector('details')!;
  const summary = container.querySelector('summary')!;
  // A long routine renders one picker per row, so a closed panel must not build its list.
  expect(details.open).toBe(false);
  expect(container.querySelector('input[type="search"], select, li')).toBeNull();
  act(() => summary.click());
  expect(details.open).toBe(true);
  const search = container.querySelector<HTMLInputElement>('input[type="search"]')!;
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(search, 'bench');
    search.dispatchEvent(new Event('input', { bubbles: true }));
  });
  act(() => summary.click());
  expect(details.open).toBe(false);
  expect(container.querySelector('input[type="search"]')).toBeNull();
  act(() => summary.click());
  expect(container.querySelector<HTMLInputElement>('input[type="search"]')!.value).toBe('bench');
  act(() => container.querySelector<HTMLButtonElement>('[aria-label="Use Bench press"]')!.click());
  expect(change).toHaveBeenCalledWith('Bench press');
  expect(details.open).toBe(false);
  expect(container.querySelector('li')).toBeNull();
  expect(document.activeElement).toBe(container.querySelector('#exercise'));
});

it('follows an opening the browser makes without a summary click', async () => {
  act(() => root.render(<ExercisePicker id="exercise" label="Exercise" value="" onChange={vi.fn()} data={emptyWorkoutData()} />));
  const details = container.querySelector('details')!;
  details.open = true;
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)); });
  expect(container.querySelector('input[type="search"]')).not.toBeNull();
});

it('names the custom-exercise button with the words it shows', () => {
  act(() => root.render(<ExercisePicker id="exercise" label="Exercise" value="" onChange={vi.fn()} data={emptyWorkoutData()} />));
  act(() => container.querySelector('summary')!.click());
  const search = container.querySelector('input[type="search"]')!;
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(search, 'Synthetic sled push');
    search.dispatchEvent(new Event('input', { bubbles: true }));
  });
  const button = [...container.querySelectorAll('button')].find(item => item.textContent === 'Use “Synthetic sled push” as a custom exercise')!;
  // Voice control reaches a button by its visible words, so its accessible name is those words.
  expect(button.getAttribute('aria-label') ?? button.textContent).toBe('Use “Synthetic sled push” as a custom exercise');
});

it('counts one match in the singular and other counts in the plural', () => {
  const data = { ...emptyWorkoutData(), routines: [{ id: 'routine', name: 'Plan', unit: 'kg' as const,
    exercises: [{ id: 'one', name: 'Synthetic sled push' }] }] };
  act(() => root.render(<ExercisePicker id="exercise" label="Exercise" value="" onChange={vi.fn()} data={data} />));
  act(() => container.querySelector('summary')!.click());
  const search = container.querySelector('input[type="search"]')!;
  const count = () => [...container.querySelectorAll('[role="status"]')].at(-1)!.textContent;
  const type = (text: string) => act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(search, text);
    search.dispatchEvent(new Event('input', { bubbles: true }));
  });
  type('Synthetic sled');
  expect(count()).toBe('Showing 1 of 1 matching exercise.');
  type('Synthetic nothing');
  expect(count()).toBe('Showing 0 of 0 matching exercises.');
  type('press');
  expect(count()).toMatch(/^Showing 8 of \d+ matching exercises\.$/);
});

it('moves an action beside the name field to its own line when both do not fit', () => {
  // jsdom has no layout. In Chromium at 320 px with Larger text a zero-basis field beside "Add exercise" never let the
  // button wrap, so the field shrank to 121 px and "Bench press" was cut off. A 12rem starting width wraps the button
  // below the field on a narrow phone and keeps both on one line at 390 px with Normal text.
  act(() => root.render(<ExercisePicker id="exercise" label="Exercise" value="Bench press" onChange={() => {}} data={emptyWorkoutData()}>
    <button type="submit">Add exercise</button>
  </ExercisePicker>));
  const field = container.querySelector('#exercise')!;
  expect(field.parentElement!.className).toMatch(/\bflex\b.*\bflex-wrap\b/);
  expect(field.className).toContain('min-w-0');
  expect(field.className).toContain('flex-[1_1_12rem]');
});

it('keeps keyboard focus in the list when Show more or an unfavorited row goes away', () => {
  localStorage.clear();
  act(() => root.render(<ExercisePicker id="exercise" label="Exercise" value="" onChange={vi.fn()} data={emptyWorkoutData()} />));
  act(() => container.querySelector('summary')!.click());
  const search = container.querySelector('input[type="search"]')!;
  const find = (text: string) => act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(search, text);
    search.dispatchEvent(new Event('input', { bubbles: true }));
  });
  find('dumbbell');
  const button = (name: string) => [...container.querySelectorAll('button')].find(b => (b.getAttribute('aria-label') ?? b.textContent) === name);
  const uses = () => [...container.querySelectorAll('li')].map(li => li.querySelector('button')!);
  expect(uses()).toHaveLength(8);
  // The last Show more goes once every match is shown: focus the first newly shown exercise.
  while (button('Show more exercises')) {
    const shown = uses().length;
    button('Show more exercises')!.focus(); act(() => button('Show more exercises')!.click());
    expect(document.activeElement).toBe(uses()[shown]);
  }
  find('front squat'); act(() => button('Favorite Front squat')!.click()); find('');
  // Front squat is now a favorite near the top; unfavorited, it sorts past the eight shown rows and its buttons go.
  const at = uses().findIndex(use => use.getAttribute('aria-label') === 'Use Front squat');
  expect(at).toBeGreaterThanOrEqual(0);
  button('Unfavorite Front squat')!.focus(); act(() => button('Unfavorite Front squat')!.click());
  expect(button('Use Front squat')).toBeUndefined();
  expect(document.activeElement).toBe(container.querySelectorAll('li')[at].querySelector('button:last-child'));
  // A favorited row moves to the top and keeps its focus.
  const eighth = container.querySelectorAll('li')[7].querySelector<HTMLButtonElement>('button:last-child')!;
  eighth.focus(); act(() => eighth.click());
  expect(document.activeElement).toBe(eighth);
  expect(eighth.getAttribute('aria-pressed')).toBe('true');
});
