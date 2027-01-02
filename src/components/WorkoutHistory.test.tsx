import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { emptyWorkoutData } from '@/core/workouts';
import { createWorkoutRepository } from '@/store/workoutRepository';
import { createWorkoutStore, type WorkoutStore } from '@/store/useWorkoutStore';
import type { Workout } from '@/types/workout';
import { WorkoutHistory } from './WorkoutHistory';
import { clockText, fullDayText } from '@/core/dateText';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root;
let container: HTMLDivElement;
let store: WorkoutStore;
let repository: ReturnType<typeof createWorkoutRepository>;
const onSummary = vi.fn();
const analysis = { onAnalyze: vi.fn(), onView: vi.fn() };
function workout(index: number): Workout {
  return { id: `w${index}`, name: index === 0 ? 'Lower day' : `Upper ${index}`, unit: 'kg',
    startedAt: new Date(2026, 10, index + 1, 9).getTime(), finishedAt: new Date(2026, 10, index + 1, 10).getTime(),
    exercises: [{ id: `e${index}`, name: index === 0 ? 'Squat' : 'Bench press',
      sets: [{ id: `s${index}`, reps: 8, weight: 60 }] }] };
}
beforeEach(() => {
  repository = createWorkoutRepository(new IDBFactory());
  store = createWorkoutStore(repository);
  container = document.createElement('div'); document.body.append(container); root = createRoot(container);
});
afterEach(async () => { await act(async () => root.unmount()); container.remove(); vi.restoreAllMocks(); vi.clearAllMocks(); });
async function render(initialId?: string) {
  await act(async () => root.render(<WorkoutHistory store={store} initialId={initialId} onSummary={onSummary} analysis={analysis} />));
}
async function seed(count = 3) {
  await repository.save(0, { ...emptyWorkoutData(), history: Array.from({ length: count }, (_, i) => workout(i)) });
  await act(async () => { await store.getState().load(); }); await render();
}
async function fill(name: string, value: string) {
  const label = [...container.querySelectorAll('label')].find(el => el.textContent?.trim() === name);
  const input = label && document.getElementById(label.htmlFor) as HTMLInputElement;
  if (!input) throw new Error(`Missing input: ${name}`);
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}
async function click(name: string) {
  const button = [...container.querySelectorAll('button')].find(el => (el.getAttribute('aria-label') ?? el.textContent?.trim()) === name);
  if (!button) throw new Error(`Missing button: ${name}`);
  await act(async () => {
    button.click();
    if (store.getState().busy) await new Promise<void>(resolve => {
      const off = store.subscribe(state => { if (!state.busy) { off(); resolve(); } });
    });
  });
}
function rows() { return [...container.querySelectorAll('li button svg + span')].map(el => el.textContent); }
async function openFirst() { await act(async () => container.querySelector<HTMLButtonElement>('li button')!.click()); }

it('adds the finish time only to workouts that share a day, so same-named sessions can be told apart', async () => {
  const at = (day: number, hour: number) => new Date(2026, 11, day, hour, 5).getTime();
  const session = (id: string, day: number, hour: number): Workout => ({ ...workout(1), id, name: 'Upper', startedAt: at(day, hour - 1), finishedAt: at(day, hour) });
  await repository.save(0, { ...emptyWorkoutData(), history: [session('am', 14, 8), session('pm', 14, 19), session('other', 12, 8)] });
  await act(async () => { await store.getState().load(); }); await render();
  const details = [...container.querySelectorAll('li button span:last-child')].map(el => el.textContent);
  const time = (day: number, hour: number) => clockText(at(day, hour));
  const date = (day: number) => fullDayText(at(day, 8));
  expect(details).toEqual([`${date(14)}, ${time(14, 19)} · 1 exercise`, `${date(14)}, ${time(14, 8)} · 1 exercise`, `${date(12)} · 1 exercise`]);
});

it('names a one-exercise workout in the singular in the list', async () => {
  await seed(1);
  const row = container.querySelector('ul button')!;
  expect(row.textContent).toContain('1 exercise');
  expect(row.textContent).not.toContain('1 exercises');
});
it('moves keyboard focus with each History view instead of dropping it to the page', async () => {
  await seed(3);
  const press = async (target: HTMLElement) => { await act(async () => { target.focus(); target.click(); }); };
  const row = (name: string) => [...container.querySelectorAll<HTMLButtonElement>('ul button')].find(el => el.textContent?.startsWith(name))!;
  const named = (name: string) => [...container.querySelectorAll<HTMLButtonElement>('button')].find(el => el.textContent?.trim() === name)!;
  await press(row('Upper 1'));
  expect(document.activeElement).toBe(container.querySelector('h1'));
  expect(document.activeElement?.textContent).toBe('Upper 1');
  await press(named('Edit completed workout'));
  expect(document.activeElement?.tagName).toBe('H1');
  expect(document.activeElement?.textContent).toBe('Edit completed workout');
  await press(named('Cancel workout edit'));
  expect(document.activeElement?.textContent).toBe('Upper 1');
  await press(named('Back to history'));
  expect(document.activeElement).toBe(row('Upper 1'));
});

it('keeps focus on the list when Clear search or the last Show more removes the pressed button', async () => {
  await seed(25);
  const press = async (name: string) => {
    const target = [...container.querySelectorAll<HTMLButtonElement>('button')].find(el => (el.getAttribute('aria-label') ?? el.textContent?.trim()) === name)!;
    await act(async () => { target.focus(); target.click(); });
  };
  await press('Show more workouts');
  expect(document.activeElement).toBe(container.querySelector('li:nth-child(21) button'));
  await fill('Search workouts or exercises', 'upper');
  await press('Clear search');
  expect(document.activeElement).toBe(container.querySelector('input[type="search"]'));
});

it('stacks each set\'s analysis button in its set cell so the table needs no extra column on a narrow phone', async () => {
  // A separate action column needs about 300 px at 320 px with Larger text, where the table has 280 px.
  await seed(1); await openFirst();
  const table = container.querySelector('table')!;
  expect([...table.querySelectorAll('thead th')].map(th => th.textContent)).toEqual(['Set', 'Reps', 'Weight']);
  const button = [...table.querySelectorAll('button')].find(el => el.getAttribute('aria-label') === 'Analyze video for set 1 of Squat')!;
  expect(button.closest('td')).toBe(button.closest('tr')!.querySelector('td'));
  expect(button.closest('tr')!.children).toHaveLength(3);
});

it('keeps a gap after every set table column but the last, so squeezed values never run together', async () => {
  // At their narrowest the columns touched in Chromium ("9999.5 kg10", "RepsWeight").
  await seed(1); await openFirst();
  for (const row of container.querySelectorAll('table tr')) {
    const cells = [...row.children];
    expect(cells.slice(0, -1).map(cell => cell.classList.contains('pr-2'))).toEqual([true, true]);
    expect(cells.at(-1)!.classList.contains('pr-2')).toBe(false);
  }
});

it('shows an RPE column only for an exercise with a rated set', async () => {
  const base = workout(1), exercise = base.exercises[0];
  await repository.save(0, { ...emptyWorkoutData(), history: [{ ...base, exercises: [exercise,
    { id: 'rated', name: 'Row', sets: [{ id: 'r1', reps: 8, weight: 40, rpe: 8.5 }, { id: 'r2', reps: 8, weight: 40 }] }] }] });
  await act(async () => { await store.getState().load(); }); await render(base.id);
  const headers = [...container.querySelectorAll('table')].map(table => [...table.querySelectorAll('th')].map(th => th.textContent));
  expect(headers).toEqual([['Set', 'Reps', 'Weight'], ['Set', 'Reps', 'Weight', 'RPE']]);
  expect([...container.querySelectorAll('table')[1].querySelectorAll('tbody td:last-child')].map(td => td.textContent)).toEqual(['8.5', '—None']);
});

it('offers Clear filters only while a filter is set, and moves focus to the search box', async () => {
  await seed();
  const clear = () => [...container.querySelectorAll<HTMLButtonElement>('button')].find(el => el.textContent === 'Clear filters');
  expect(clear()).toBeUndefined();
  await fill('From', '2026-11-03');
  await act(async () => { clear()!.focus(); clear()!.click(); });
  expect(clear()).toBeUndefined();
  expect(document.activeElement).toBe(container.querySelector('input[type="search"]'));
});

it('leaves focus alone when History opens directly on a workout', async () => {
  await repository.save(0, { ...emptyWorkoutData(), history: [workout(0)] });
  await act(async () => { await store.getState().load(); });
  const outside = document.createElement('button'); document.body.append(outside); outside.focus();
  await render('w0');
  expect(container.querySelector('h1')?.textContent).toBe('Lower day');
  expect(document.activeElement).toBe(outside);
  outside.remove();
});

it('combines name and date filters, shows counts and clears without saving', async () => {
  await seed(); const before = store.getState().data;
  await fill('Search workouts or exercises', 'bEnCh');
  expect(rows()).toEqual(['Upper 2', 'Upper 1']);
  expect(container.textContent).toContain('2 of 3 workouts match');
  await fill('From', '2026-11-03'); await fill('To', '2026-11-03');
  expect(rows()).toEqual(['Upper 2']);
  expect(container.textContent).toContain('1 of 3 workouts match');
  await click('Clear filters');
  expect(rows()).toEqual(['Upper 2', 'Upper 1', 'Lower day']);
  expect(container.querySelector('p[role="status"]')?.textContent).toBe('3 workouts');
  expect(store.getState().data).toBe(before);
  expect(await repository.load()).toEqual(before);
});

it('distinguishes empty history, no matches and reversed date ranges', async () => {
  await store.getState().load(); await render();
  expect(container.textContent).toContain('Finish a workout to see it here.');
  await seed(); await fill('Search workouts or exercises', 'absent');
  expect(container.textContent).toContain('No workouts match these filters.');
  expect(container.textContent).toContain('0 of 3 workouts match');
  await fill('From', '2026-11-04'); await fill('To', '2026-11-02');
  expect(container.querySelector('[role=alert]')?.textContent).toBe('From date must be on or before To date.');
  expect(rows()).toEqual([]);
  expect(container.textContent).not.toContain('0 of 3 workouts match');
  await fill('To', '2026-11-04');
  expect(container.querySelector('[role=alert]')).toBeNull();
});

it('filters all saved workouts before pagination and resets paging when filters change', async () => {
  await seed(25);
  expect(rows()).toHaveLength(20); expect(rows()[0]).toBe('Upper 24');
  await click('Show more workouts'); expect(rows()).toHaveLength(25);
  await fill('Search workouts or exercises', 'upper'); expect(rows()).toHaveLength(20);
  expect(container.textContent).toContain('24 of 25 workouts match');
  await click('Show more workouts'); expect(rows()).toHaveLength(24);
  await fill('To', '2026-11-23'); expect(rows()).toHaveLength(20);
  await click('Show more workouts'); expect(rows()).toHaveLength(22);
  await fill('From', '2026-11-03'); expect(rows()).toHaveLength(20);
  await click('Clear filters'); expect(rows()).toHaveLength(20);
  await fill('Search workouts or exercises', 'lower'); expect(rows()).toEqual(['Lower day']);
});

it('retains filters on return, while direct workout links bypass them', async () => {
  await seed(); await fill('Search workouts or exercises', 'upper'); await openFirst();
  await click('View summary'); expect(onSummary).toHaveBeenCalledWith('w2');
  await click('Analyze video for set 1 of Bench press');
  expect(analysis.onAnalyze).toHaveBeenCalledWith({ workoutId: 'w2', exerciseId: 'e2', setId: 's2' });
  await click('Back to history'); expect(rows()).toEqual(['Upper 2', 'Upper 1']);
  await render('w0');
  expect(container.querySelector('h1')?.textContent).toBe('Lower day');
  await click('View summary'); expect(onSummary).toHaveBeenLastCalledWith('w0');
  await click('Back to history'); expect(rows()).toEqual(['Upper 2', 'Upper 1']);
});

it('deletes a filtered workout only after confirmation and updates matching counts', async () => {
  await seed(); await fill('Search workouts or exercises', 'Upper 2'); await openFirst();
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
  await click('Delete workout'); expect(store.getState().data.history).toHaveLength(3);
  confirm.mockReturnValue(true); await click('Delete workout');
  expect(rows()).toEqual([]); expect(container.textContent).toContain('0 of 2 workouts match');
  expect((await repository.load()).history.map(w => w.id)).toEqual(['w0', 'w1']);
});

it('clears only the search query when Clear search is clicked, preserving date bounds', async () => {
  await seed();
  await fill('From', '2026-11-02');
  await fill('Search workouts or exercises', 'bench');
  expect(rows()).toEqual(['Upper 2', 'Upper 1']);
  const clearBtn = container.querySelector<HTMLButtonElement>('button[aria-label="Clear search"]');
  expect(clearBtn).not.toBeNull();
  await click('Clear search');
  expect(rows()).toEqual(['Upper 2', 'Upper 1']);
  expect(container.textContent).toContain('2 of 3 workouts match');
  const searchInput = container.querySelector<HTMLInputElement>('input[type="search"]');
  expect(searchInput?.value).toBe('');
  expect(container.querySelector('button[aria-label="Clear search"]')).toBeNull();
  expect([...container.querySelectorAll('button')].some(b => b.textContent?.trim() === 'Clear search')).toBe(false);
});

it('clears the search query when Escape is pressed in the search box', async () => {
  await seed();
  await fill('Search workouts or exercises', 'bench');
  expect(rows()).toEqual(['Upper 2', 'Upper 1']);
  const searchInput = container.querySelector<HTMLInputElement>('input[type="search"]')!;
  await act(async () => {
    searchInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  });
  expect(searchInput.value).toBe('');
  expect(rows()).toEqual(['Upper 2', 'Upper 1', 'Lower day']);
  expect(container.querySelector('p[role="status"]')?.textContent).toBe('3 workouts');
});

it('shows an empty library one way to start instead of filters that have nothing to filter', async () => {
  const onWorkout = vi.fn();
  await store.getState().load();
  await act(async () => root.render(<WorkoutHistory store={store} onWorkout={onWorkout} />));
  expect(container.textContent).toContain('Finish a workout to see it here.');
  expect(container.querySelector('input')).toBeNull();
  expect(container.querySelector('[aria-expanded]')).toBeNull();
  expect(container.textContent).not.toContain('workouts match');
  await click('Start workout');
  expect(onWorkout).toHaveBeenCalledTimes(1);
  store.setState(s => ({ ...s, data: { ...s.data, active: { id: 'a', name: 'Now', unit: 'kg', startedAt: 1, finishedAt: null, exercises: [] } } }));
  await act(async () => {});
  expect([...container.querySelectorAll('button')].map(b => b.textContent)).toEqual(['Resume workout']);
});

it('does not call the library empty before saved workouts have opened', async () => {
  await render();
  expect(container.textContent).not.toContain('Finish a workout to see it here.');
  expect(container.textContent).toContain('Open saved workouts to view history.');
  expect(container.querySelector('input')).toBeNull();
  expect(container.querySelectorAll('button')).toHaveLength(0);
});

it('only counts finished workouts in history matches and empty state', async () => {
  const unfinished: Workout = { id: 'unfin', name: 'Draft', unit: 'kg', startedAt: 1000, finishedAt: null, exercises: [] };
  store.setState(s => ({ ...s, loaded: true, data: { ...emptyWorkoutData(), history: [unfinished] } }));
  await render();
  expect(container.textContent).toContain('Finish a workout to see it here.');
  expect(container.textContent).not.toContain('0 of 1 workouts match');
  expect(container.textContent).not.toContain('No workouts match these filters.');
});

it('shows clear search button when search matches nothing and clears to restore workouts', async () => {
  await seed();
  await fill('Search workouts or exercises', 'nonexistent workout');
  expect(container.textContent).toContain('No workouts match these filters.');
  expect(container.textContent).toContain('0 of 3 workouts match');
  await click('Clear search');
  expect(rows()).toEqual(['Upper 2', 'Upper 1', 'Lower day']);
  expect(container.querySelector('p[role="status"]')?.textContent).toBe('3 workouts');
});
