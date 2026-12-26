import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { WorkoutError } from '@/core/workouts';
import { createWorkoutRepository } from '@/store/workoutRepository';
import { createWorkoutStore, type WorkoutStore } from '@/store/useWorkoutStore';
import { emulateChromiumDisabledBlur } from '@/testFocus';
import { waitUntil } from '@/testWait';
import { WorkoutRoutines } from './WorkoutRoutines';
import { REPEAT_GAP_MS } from './LiveStatus';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root;
let container: HTMLDivElement;
let store: WorkoutStore;
let repository: ReturnType<typeof createWorkoutRepository>;
let sequence: number;
beforeEach(async () => {
  sequence = 0; repository = createWorkoutRepository(new IDBFactory());
  store = createWorkoutStore(repository, { id: () => `id-${++sequence}`, now: () => 1000 });
  await store.getState().load();
  await store.getState().createRoutine({ name: 'Upper day', unit: 'kg', exercises: [
    { name: 'Bench press', targetSets: 3, targetReps: 8 }, { name: 'Row' },
  ] });
  container = document.createElement('div'); document.body.append(container); root = createRoot(container);
});
afterEach(async () => { await act(async () => root.unmount()); document.body.replaceChildren(); vi.restoreAllMocks(); });
async function render() {
  await act(async () => root.render(<WorkoutRoutines store={store} onStarted={() => {}} onResume={() => {}} />));
}
function button(name: string) {
  const found = [...container.querySelectorAll('button')].find(el => (el.getAttribute('aria-label') ?? el.textContent?.trim()) === name);
  expect(found, `Missing button ${name}`).toBeDefined(); return found!;
}
function idle() {
  if (!store.getState().busy) return Promise.resolve();
  return new Promise<void>(resolve => { const off = store.subscribe(state => { if (!state.busy) { off(); resolve(); } }); });
}
async function click(name: string) { await act(async () => { button(name).click(); await idle(); }); }

it('duplicates a routine through its accessible action and edits and starts the independent copy', async () => {
  await render(); const source = structuredClone(store.getState().data.routines![0]);
  await click('Duplicate routine Upper day');
  expect(container.querySelector('[role="status"]')?.textContent).toContain('Routine duplicated');
  expect(button('Duplicate routine Upper day (copy)')).toBeDefined();
  await click('Edit routine Upper day (copy)');
  const label = [...container.querySelectorAll('label')].find(el => el.textContent === 'Routine name')!;
  const name = document.getElementById(label.htmlFor) as HTMLInputElement;
  expect(name.value).toBe('Upper day (copy)');
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(name, 'My new plan');
    name.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await act(async () => {
    container.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); await idle();
  });
  expect(store.getState().data.routines![0]).toEqual(source);
  await click('Start routine My new plan');
  expect(store.getState().data.active).toMatchObject({ name: 'My new plan', unit: 'kg', exercises: [
    { name: 'Bench press', targetSets: 3, targetReps: 8, sets: [] }, { name: 'Row', sets: [] },
  ] });
});

it('permits duplication while a workout is active and preserves that workout', async () => {
  await store.getState().startRoutine(store.getState().data.routines![0].id);
  const before = structuredClone(store.getState().data.active); await render();
  expect(button('Start routine Upper day').disabled).toBe(true);
  expect(button('Duplicate routine Upper day').disabled).toBe(false);
  await click('Duplicate routine Upper day');
  expect(store.getState().data.active).toEqual(before);
});

it('waits for confirmation before showing a copy and prevents overlapping duplicate clicks', async () => {
  await render(); const save = repository.save;
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  vi.spyOn(repository, 'save').mockImplementationOnce(async (revision, next) => { await gate; return save(revision, next); });
  await act(async () => { button('Duplicate routine Upper day').click(); button('Duplicate routine Upper day').click(); });
  expect(button('Duplicate routine Upper day').disabled).toBe(true);
  expect(store.getState().data.routines).toHaveLength(1);
  expect(container.querySelector('[role="status"]')?.textContent).toBe('');
  await act(async () => { release(); await idle(); });
  expect(store.getState().data.routines).toHaveLength(2);
  expect(container.querySelector('[role="status"]')?.textContent).toContain('Routine duplicated');
});

it('clears an earlier success notice when a duplicate fails and disables further writes', async () => {
  await render(); await click('Duplicate routine Upper day');
  const before = store.getState().data;
  vi.spyOn(repository, 'save').mockRejectedValueOnce(new WorkoutError('storage', 'Reload required'));
  await click('Duplicate routine Upper day');
  expect(store.getState().data).toBe(before);
  expect(container.querySelector('[role="status"]')?.textContent).toBe('');
  expect(button('Duplicate routine Upper day').disabled).toBe(true);
});

it.each([{ busy: true }, { needsReload: true }])('disables duplicate when the library is unavailable (%j)', async unavailable => {
  store.setState(unavailable); await render();
  expect(button('Duplicate routine Upper day').disabled).toBe(true);
});

it('hides saved-routine actions until the library loads', async () => {
  store.setState({ loaded: false }); await render();
  expect(container.querySelector('[aria-label="Duplicate routine Upper day"]')).toBeNull();
  expect(button('New routine').disabled).toBe(true);
});

it('disables duplication at the routine limit', async () => {
  for (let count = 1; count < 100; count++) await store.getState().createRoutine({ name: `Plan ${count}`, unit: 'lb', exercises: [{ name: 'Row' }] });
  await render(); expect(button('Duplicate routine Upper day').disabled).toBe(true);
  expect(container.textContent).toContain('100 routines');
});

async function search(value: string) {
  const input = container.querySelector('input[type="search"]'); expect(input).not.toBeNull();
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value);
    input!.dispatchEvent(new Event('input', { bubbles: true }));
  });
}
it('filters routine and exercise names case-insensitively and clears an empty match without writes', async () => {
  await store.getState().createRoutine({ name: 'Leg day', unit: 'lb', exercises: [{ name: 'Squat' }] });
  await render(); const before = structuredClone(store.getState().data);
  await search(' bEnCh ');
  expect(container.querySelectorAll('section')).toHaveLength(1);
  expect(button('Edit routine Upper day')).toBeDefined();
  await search('LEG'); expect(button('Edit routine Leg day')).toBeDefined();
  await search('missing'); expect(container.textContent).toContain('No routines match');
  await click('Clear routine filters'); expect(container.querySelectorAll('section')).toHaveLength(2);
  expect(store.getState().data).toEqual(before);
});
it('sorts a copy by name and restores saved creation order while retaining original editor records', async () => {
  await store.getState().createRoutine({ name: 'Alpha', unit: 'lb', exercises: [{ name: 'Squat' }] });
  await render(); const before = structuredClone(store.getState().data);
  const names = () => [...container.querySelectorAll('h2')].map(el => el.textContent);
  expect(names()).toEqual(['Upper day', 'Alpha']);
  const select = container.querySelector('select')!;
  await act(async () => { select.value = 'name'; select.dispatchEvent(new Event('change', { bubbles: true })); });
  expect(names()).toEqual(['Alpha', 'Upper day']);
  expect(store.getState().data).toEqual(before);
  await click('Clear routine filters'); expect(names()).toEqual(['Upper day', 'Alpha']);
});

it('shows a friendly empty state with a create routine action when no routines exist', async () => {
  const emptyRepository = createWorkoutRepository(new IDBFactory());
  const emptyStore = createWorkoutStore(emptyRepository, { id: () => 'id-1', now: () => 1000 });
  await emptyStore.getState().load();
  await act(async () => root.render(<WorkoutRoutines store={emptyStore} onStarted={() => {}} onResume={() => {}} />));

  expect(container.textContent).toContain('No routines yet');
  expect(container.textContent).toContain('Save a routine to reuse your exercise plan');
  const createBtn = button('Create routine');
  expect(createBtn).toBeDefined();
  expect(createBtn.disabled).toBe(false);

  // DESIGN.md: plate yellow marks a screen's one primary action (New routine), and sections are not boxed.
  expect([...container.querySelectorAll('.btn-primary')].map(el => el.textContent)).toEqual(['New routine']);
  expect(createBtn.closest('.card')).toBeNull();

  await act(async () => { createBtn.click(); });
  expect(container.querySelector('form')).not.toBeNull();
  const label = [...container.querySelectorAll('label')].find(el => el.textContent === 'Routine name')!;
  const name = document.getElementById(label.htmlFor) as HTMLInputElement;
  expect(name.value).toBe('');
});

it.each([{ busy: true }, { needsReload: true }])('disables the empty-state create routine button when library is unavailable (%j)', async unavailable => {
  const emptyRepository = createWorkoutRepository(new IDBFactory());
  const emptyStore = createWorkoutStore(emptyRepository, { id: () => 'id-1', now: () => 1000 });
  await emptyStore.getState().load();
  emptyStore.setState(unavailable);
  await act(async () => root.render(<WorkoutRoutines store={emptyStore} onStarted={() => {}} onResume={() => {}} />));

  expect(button('Create routine').disabled).toBe(true);
});

it('transitions to empty state after deleting the only routine and clears notice on create action', async () => {
  await render();
  vi.spyOn(window, 'confirm').mockReturnValue(true);
  await click('Delete routine Upper day');
  expect(container.querySelector('[role="status"]')?.textContent).toContain('Routine deleted');
  expect(container.textContent).toContain('No routines yet');
  const createBtn = button('Create routine');
  expect(createBtn.disabled).toBe(false);

  await act(async () => { createBtn.click(); });
  expect(container.textContent).not.toContain('Routine deleted');
  expect(container.querySelector('form')).not.toBeNull();
});


// Focus the button first, as a keyboard user's Enter would, so a dropped focus shows up as the page body.
// Leaving act() after the click renders the saving state on its own, as a phone does.
async function press(name: string) {
  await act(async () => { const target = button(name); target.focus(); target.click(); });
  await act(idle);
}
async function type(labelText: string, value: string) {
  const label = [...container.querySelectorAll('label')].find(el => el.textContent?.trim() === labelText);
  expect(label, `Missing field ${labelText}`).toBeDefined();
  const input = document.getElementById(label!.htmlFor) as HTMLInputElement;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}
async function save() {
  await act(async () => { container.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); await idle(); });
}
function focusedHeading() {
  expect(document.activeElement?.tagName).toBe('H1');
  return document.activeElement?.textContent;
}

it('moves keyboard focus into the routine editor and back to the routine instead of dropping it to the page', async () => {
  await render();
  await press('Edit routine Upper day');
  expect(focusedHeading()).toBe('Edit routine');
  await press('Cancel routine edit');
  expect(document.activeElement).toBe(button('Edit routine Upper day'));
  await press('Edit routine Upper day');
  await type('Routine name', 'Push day'); await save();
  expect(document.activeElement).toBe(button('Edit routine Push day'));
});

it('returns focus to New routine after a cancelled create and to the new routine after saving it', async () => {
  await render();
  await press('New routine');
  expect(focusedHeading()).toBe('New routine');
  await press('Cancel routine edit');
  expect(document.activeElement).toBe(button('New routine'));
  await press('New routine');
  await type('Routine name', 'Leg day'); await type('Exercise 1 name', 'Squat'); await save();
  expect(store.getState().data.routines).toHaveLength(2);
  expect(document.activeElement).toBe(button('Edit routine Leg day'));
});

it('returns focus to Create routine, or to the first routine once saved, from the empty state', async () => {
  await act(async () => { await store.getState().deleteRoutine(store.getState().data.routines![0].id); });
  await render();
  await press('Create routine');
  expect(focusedHeading()).toBe('New routine');
  await press('Cancel routine edit');
  expect(document.activeElement).toBe(button('Create routine'));
  await press('Create routine');
  await type('Routine name', 'Leg day'); await type('Exercise 1 name', 'Squat'); await save();
  expect(document.activeElement).toBe(button('Edit routine Leg day'));
});

it('focuses the Routines heading when a search hides the routine just created', async () => {
  await render(); await search('bench');
  await press('New routine');
  await type('Routine name', 'Leg day'); await type('Exercise 1 name', 'Squat'); await save();
  expect(store.getState().data.routines).toHaveLength(2);
  expect(focusedHeading()).toBe('Routines');
});

it('moves focus to the Routines heading after deleting a routine', async () => {
  await store.getState().createRoutine({ name: 'Leg day', unit: 'lb', exercises: [{ name: 'Squat' }] });
  await render(); vi.spyOn(window, 'confirm').mockReturnValue(true);
  await press('Delete routine Upper day');
  expect(store.getState().data.routines!.map(routine => routine.name)).toEqual(['Leg day']);
  expect(focusedHeading()).toBe('Routines');
});

// A failed duplicate leaves the button in place, and App returns focus to it (App.focus.test.tsx).
it('moves focus to the new copy after Duplicate, ready to edit it, after Chromium dropped it to the page', async () => {
  await render(); emulateChromiumDisabledBlur();
  await press('Duplicate routine Upper day');
  expect(store.getState().data.routines!.map(routine => routine.name)).toEqual(['Upper day', 'Upper day (copy)']);
  expect(document.activeElement).toBe(button('Edit routine Upper day (copy)'));
});

it('returns focus to the button that opened routine sharing when sharing closes', async () => {
  await render();
  await press('Share routine Upper day');
  await press('Close routine sharing');
  expect(document.activeElement).toBe(button('Share routine Upper day'));
  await press('Import routine file');
  await press('Close routine sharing');
  expect(document.activeElement).toBe(button('Import routine file'));
});

// Sharing opens above the list, so a Share press further down showed no change on a phone until focus moved there.
it('moves focus into routine sharing when Share or Import opens it, so the browser scrolls it into view', async () => {
  await store.getState().createRoutine({ name: 'Leg day', unit: 'lb', exercises: [{ name: 'Squat' }] });
  await render();
  await press('Share routine Leg day');
  // RoutineShare loads lazily; once it shows, focus must still be where opening sharing put it.
  await waitUntil(() => !!container.querySelector('button[aria-label="Export routine Leg day"]'), 'the sharing panel loads');
  expect(document.activeElement).toBe(button('Close routine sharing'));
  await press('Share routine Upper day');
  expect(document.activeElement).toBe(button('Close routine sharing'));
  await press('Close routine sharing');
  await press('Import routine file');
  expect(document.activeElement).toBe(button('Close routine sharing'));
});

it('leaves focus alone when Routines first renders', async () => {
  const outside = document.createElement('button'); document.body.append(outside); outside.focus();
  await render();
  expect(document.activeElement).toBe(outside);
});

it('says Bodyweight once for a bodyweight exercise whose planned added load is zero', async () => {
  await store.getState().createRoutine({ name: 'Calisthenics', unit: 'lb', exercises: [
    { name: 'Dips', targetSets: 3, targetWeight: 0, bodyweight: true },
    { name: 'Pull-up', targetWeight: 20, bodyweight: true },
    { name: 'Chin-up', bodyweight: true },
  ] });
  await render();
  const items = [...container.querySelectorAll('section[aria-labelledby] ol li')].map(item => item.textContent);
  expect(items).toContain('Dips · 3\u00a0sets · Bodyweight');
  expect(items).toContain('Pull-up · +20\u00a0lb · Bodyweight');
  expect(items).toContain('Chin-up · Bodyweight');
});

it('keeps each target count with its unit so a narrow line cannot strand "reps per set"', async () => {
  await store.getState().createRoutine({ name: 'Strength', unit: 'lb', exercises: [
    { name: 'Romanian deadlift', targetSets: 1, targetReps: 10 },
    { name: 'Back squat', targetSets: 5, targetReps: 1, targetWeight: 315 },
  ] });
  await render();
  const items = [...container.querySelectorAll('section[aria-labelledby] ol li')].map(item => item.textContent);
  // Larger text at 360 px wrapped "10" at the end of one line and "reps per set" onto the next.
  expect(items).toEqual(expect.arrayContaining(['Romanian deadlift · 1\u00a0set · 10\u00a0reps per set', 'Back squat · 5\u00a0sets · 1\u00a0rep per set · 315\u00a0lb']));
});

// A screen reader announces a status region when its text changes, not when the region is inserted with its text.
it('keeps one notice region through the editor, so saving and each deletion are text changes in it', async () => {
  await render();
  const notice = () => container.querySelector(':scope > div > p[role="status"]');
  const region = notice()!;
  expect(region.textContent).toBe('');
  expect(region.className).toBe('sr-only');
  await click('Edit routine Upper day');
  expect(container.querySelector('form[aria-label="Save routine"]')).not.toBeNull();
  expect(notice()).toBe(region);
  await act(async () => { container.querySelector<HTMLFormElement>('form[aria-label="Save routine"]')!.requestSubmit(); await idle(); });
  expect(container.querySelector('form[aria-label="Save routine"]')).toBeNull();
  expect(notice()).toBe(region);
  expect(region.textContent).toBe('Routine saved.');
  expect(region.className).toBe('text-sm text-accent');
  await click('Duplicate routine Upper day');
  vi.spyOn(window, 'confirm').mockReturnValue(true);
  await click('Delete routine Upper day (copy)');
  expect(region.textContent).toBe('Routine deleted.');
  // A second deletion says the same words, so the region empties for a moment first.
  await click('Delete routine Upper day');
  expect(region.textContent).toBe('');
  await act(async () => { await new Promise(resolve => setTimeout(resolve, REPEAT_GAP_MS)); });
  expect(notice()).toBe(region);
  expect(region.textContent).toBe('Routine deleted.');
});
