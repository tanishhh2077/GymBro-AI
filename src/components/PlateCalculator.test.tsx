import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { PROFILE_KEY, saveProfiles } from '@/core/localUtilities';
import { emulateChromiumDisabledBlur, runFocusFixup } from '@/testFocus';
import { PlateCalculator } from './PlateCalculator';
import { REPEAT_GAP_MS } from './LiveStatus';
import { WorkoutEditor } from './WorkoutEditor';
import { createWorkoutStore } from '@/store/useWorkoutStore';
import { IDBFactory } from 'fake-indexeddb';
import { createWorkoutRepository } from '@/store/workoutRepository';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root;
let container: HTMLDivElement;
beforeEach(() => { container = document.createElement('div'); document.body.append(container); root = createRoot(container); });
afterEach(async () => { await act(async () => root.unmount()); document.body.replaceChildren(); vi.restoreAllMocks(); localStorage.clear(); });
// The calculator body is built only while its panel is open, so tests open it as a user would.
async function openCalculator() {
  const summary = [...container.querySelectorAll('summary')].find(el => el.textContent === 'Plate calculator');
  expect(summary).toBeTruthy();
  await act(async () => summary!.click());
}
async function render(unit: 'lb' | 'kg' = 'lb', open = true) {
  await act(async () => root.render(<PlateCalculator unit={unit} />));
  if (open) await openCalculator();
}
async function input(label: string, value: string) {
  const field = [...container.querySelectorAll('input')].find(el => el.labels?.[0]?.textContent === label);
  expect(field, label).toBeTruthy();
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(field, value);
    field!.dispatchEvent(new Event('input', { bubbles: true }));
  });
}
async function calculate() {
  await act(async () => container.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })));
}
it('starts collapsed and uses the supplied workout unit', async () => {
  await render('kg', false);
  expect(container.querySelector('details')?.open).toBe(false);
  expect([...container.querySelectorAll('summary')].some(el => el.textContent === 'Plate calculator')).toBe(true);
  await openCalculator();
  await input('Total target weight (kg)', '25'); await calculate();
  expect(container.querySelector('output')?.textContent).toContain('Resulting total: 25 kg');
  expect(container.querySelector('output')?.textContent).toContain('2.5 kg');
  expect(container.textContent).toContain('does not log');
});
it('clears stale results on edits and explains invalid and impossible targets', async () => {
  await render(); await input('Total target weight (lb)', '45'); await calculate();
  expect(container.querySelector('output')?.textContent).toContain('Bar only');
  await input('Bar weight (lb)', '46');
  expect(container.querySelector('output')?.textContent).toBe('');
  await calculate(); expect(container.querySelector('[role=alert]')?.textContent).toContain('below');
  await input('Total target weight (lb)', '47'); await calculate();
  expect(container.querySelector('details > p[role=status]')?.textContent).toContain('No exact balanced loading');
  await input('Available pairs 1', '-1'); await calculate();
  expect(container.querySelector('[role=alert]')?.textContent).toContain('whole numbers');
});
it('edits denominations and pair counts, supports adding/removing rows and resets on remount', async () => {
  await render('kg'); await input('Total target weight (kg)', '22.5');
  await input('Plate weight 1 (kg)', '1.25'); await input('Available pairs 1', '1'); await calculate();
  expect(container.querySelector('output')?.textContent).toContain('1 × 1.25 kg');
  const click = async (name: string) => act(async () => { [...container.querySelectorAll('button')].find(el => el.textContent === name)!.click(); });
  const count = container.querySelectorAll('input').length;
  await click('Add denomination'); expect(container.querySelectorAll('input')).toHaveLength(count + 2);
  await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="Remove plate denomination 7"]')!.click());
  expect(container.querySelectorAll('input')).toHaveLength(count);
  await act(async () => root.render(null)); await render('kg');
  expect(container.querySelector('output')?.textContent).toBe('');
  expect(container.querySelector<HTMLInputElement>('input')?.value).toBe('');
});
it('is integrated without modifying workout records or logging a set', async () => {
  const repository = createWorkoutRepository(new IDBFactory());
  const store = createWorkoutStore(repository);
  await store.getState().load();
  await store.getState().startWorkout('Calculator test', 'kg');
  const before = JSON.stringify(store.getState().data);
  await act(async () => root.render(<WorkoutEditor store={store} onFinished={() => {}} />));
  await openCalculator();
  await input('Total target weight (kg)', '25');
  await act(async () => container.querySelector('form[aria-label="Plate calculator"]')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })));
  expect(container.querySelector('output')?.textContent).toContain('25 kg');
  expect(JSON.stringify(store.getState().data)).toBe(before);
  expect(await repository.load()).toEqual(store.getState().data);
});
it('saves and explicitly loads equipment while preserving the target draft', async () => {
  localStorage.clear(); await render();
  await input('Equipment profile name', 'Garage');
  await input('Bar weight (lb)', '35');
  await act(async () => [...container.querySelectorAll('button')].find(b => b.textContent === 'Save equipment profile')!.click());
  await input('Bar weight (lb)', '45'); await input('Total target weight (lb)', '135');
  await act(async () => [...container.querySelectorAll('button')].find(b => b.textContent === 'Load Garage')!.click());
  expect([...container.querySelectorAll('input')].find(i => i.labels?.[0]?.textContent === 'Bar weight (lb)')!.value).toBe('35');
  expect([...container.querySelectorAll('input')].find(i => i.labels?.[0]?.textContent === 'Total target weight (lb)')!.value).toBe('135');
});
it.each(['save', 'delete'])('never resumes profile writes after fallback on %s', async operation => {
  localStorage.clear();
  await render();
  const click = async (name: string) => act(async () => { [...container.querySelectorAll('button')].find(b => b.textContent === name)!.click(); });
  await input('Equipment profile name', 'Screen only');
  const failingWrite = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('quota'); });
  await click('Save equipment profile');
  expect(container.textContent).toContain('Changes last only while this screen is open');
  failingWrite.mockRestore();
  saveProfiles([{ name: 'Other tab', unit: 'lb', bar: '45', inventory: [] }]);
  const persisted = localStorage.getItem(PROFILE_KEY);
  const write = vi.spyOn(Storage.prototype, 'setItem');
  if (operation === 'save') {
    await input('Equipment profile name', 'Another local');
    await click('Save equipment profile');
    expect(container.textContent).toContain('Load Another local');
  } else {
    await click('Delete Screen only');
    expect(container.textContent).not.toContain('Load Screen only');
  }
  expect(write).not.toHaveBeenCalled();
  expect(localStorage.getItem(PROFILE_KEY)).toBe(persisted);
  // The notice is said again for this second unsaved change, after a short empty gap.
  await act(async () => { await new Promise(resolve => setTimeout(resolve, REPEAT_GAP_MS)); });
  expect(container.textContent).toContain('Changes last only while this screen is open');
});
it('builds no hidden controls while closed and keeps entries and results across closing', async () => {
  await render('kg', false);
  const details = container.querySelector('details')!;
  expect(details.querySelectorAll('input, button, form')).toHaveLength(0);
  await openCalculator();
  expect(details.open).toBe(true);
  await input('Total target weight (kg)', '25'); await calculate();
  await openCalculator();
  expect(details.open).toBe(false);
  expect(details.querySelectorAll('input, button, form')).toHaveLength(0);
  await openCalculator();
  expect([...container.querySelectorAll('input')].find(i => i.labels?.[0]?.textContent === 'Total target weight (kg)')!.value).toBe('25');
  expect(container.querySelector('output')?.textContent).toContain('Resulting total: 25 kg');
});
it('follows openings the browser makes without a summary click', async () => {
  await render('kg', false);
  const details = container.querySelector('details')!;
  await act(async () => { details.open = true; details.dispatchEvent(new Event('toggle')); });
  expect(container.querySelector('form[aria-label="Plate calculator"]')).not.toBeNull();
});

// A screen reader announces a status region when its text changes, not when the region is inserted with its text.
it('says an unsaved profile notice in a region already in the panel, and again for the next unsaved change', async () => {
  vi.useFakeTimers();
  try {
    await render();
    const region = container.querySelector('section[aria-label="Equipment profiles"] [role="status"]')!;
    expect(region.textContent).toBe('');
    expect(region.className).toBe('sr-only');
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('quota'); });
    const save = () => act(async () => [...container.querySelectorAll('button')].find(b => b.textContent === 'Save equipment profile')!.click());
    await input('Equipment profile name', 'First'); await save();
    expect(container.querySelector('section[aria-label="Equipment profiles"] [role="status"]')).toBe(region);
    expect(region.textContent).toContain('Changes last only while this screen is open');
    expect(region.className).toBe('text-sm text-warn');
    await input('Equipment profile name', 'Second'); await save();
    expect(region.textContent).toBe('');
    await act(async () => { vi.advanceTimersByTime(REPEAT_GAP_MS); });
    expect(container.querySelector('section[aria-label="Equipment profiles"] [role="status"]')).toBe(region);
    expect(region.textContent).toContain('Changes last only while this screen is open');
  } finally { vi.useRealTimers(); }
});
it('says each calculation in regions already in the panel, including the same answer again', async () => {
  vi.useFakeTimers();
  try {
    await render('kg');
    const output = container.querySelector('output')!;
    const impossible = container.querySelector('details > p[role="status"]')!;
    expect(output.textContent).toBe('');
    expect(output.className).toBe('sr-only');
    expect(output.getAttribute('aria-live')).toBe('polite');
    expect(impossible.textContent).toBe('');
    await input('Total target weight (kg)', '25'); await calculate();
    expect(container.querySelector('output')).toBe(output);
    expect(output.textContent).toContain('Resulting total: 25 kg');
    expect(output.className).toBe('mt-4 block space-y-2 text-sm text-slate-300');
    await calculate();
    expect(output.textContent).toBe('');
    await act(async () => { vi.advanceTimersByTime(REPEAT_GAP_MS); });
    expect(container.querySelector('output')).toBe(output);
    expect(output.textContent).toContain('Resulting total: 25 kg');
    await input('Total target weight (kg)', '21'); await calculate();
    expect(output.textContent).toBe('');
    expect(container.querySelector('details > p[role="status"]')).toBe(impossible);
    expect(impossible.textContent).toContain('No exact balanced loading');
    await calculate();
    expect(impossible.textContent).toBe('');
    await act(async () => { vi.advanceTimersByTime(REPEAT_GAP_MS); });
    expect(impossible.textContent).toContain('No exact balanced loading');
  } finally { vi.useRealTimers(); }
});

it('gives each plate row field a starting width so the remove button wraps instead of squeezing the fields', async () => {
  // jsdom has no layout. In Chromium at 320 px with Larger text two zero-basis fields beside "Remove" never let the
  // button wrap, so each field was 48 px wide and "45" and "2.5" were cut off. A plate weight such as "1234.125"
  // needs about 5.6rem with the field's padding, so each field starts at 6rem and the row wraps.
  await render();
  const weight = container.querySelector('input[id$="-plate-0"]')!;
  const pairs = container.querySelector('input[id$="-pairs-0"]')!;
  const row = weight.parentElement!.parentElement!;
  expect(pairs.parentElement!.parentElement).toBe(row);
  expect(row.className).toMatch(/\bflex\b.*\bflex-wrap\b.*\bitems-end\b/);
  for (const input of [weight, pairs]) {
    const [, basis] = /flex-\[1_1_([\d.]+)rem\]/.exec(input.parentElement!.className) ?? [];
    expect(Number(basis), input.id).toBeGreaterThanOrEqual(5.6);
    expect(input.parentElement!.className).toContain('min-w-0');
  }
});
it('keeps keyboard focus in the calculator when a row, a profile or the Add button goes away', async () => {
  emulateChromiumDisabledBlur();
  localStorage.clear(); await render('kg');
  const button = (name: string) => [...container.querySelectorAll('button')].find(b => (b.getAttribute('aria-label') ?? b.textContent) === name)!;
  const field = (label: string) => [...container.querySelectorAll('input')].find(el => el.labels?.[0]?.textContent === label);
  const press = async (name: string) => { button(name).focus(); await act(async () => button(name).click()); await act(async () => runFocusFixup()); };
  // The removed row's Remove goes with it: focus the plate weight now in that place, or the one before the end.
  await press('Remove plate denomination 2');
  expect(document.activeElement).toBe(field('Plate weight 2 (kg)')); expect(field('Plate weight 2 (kg)')!.value).toBe('15');
  await press('Remove plate denomination 5');
  expect(document.activeElement).toBe(field('Plate weight 4 (kg)'));
  for (let row = 4; row >= 1; row--) await press('Remove plate denomination 1');
  expect(document.activeElement).toBe(button('Add denomination'));
  // The twelfth row disables Add denomination, which drops focus; focus the new row's weight instead.
  for (let row = 1; row <= 11; row++) await press('Add denomination');
  expect(document.activeElement).toBe(button('Add denomination'));
  await press('Add denomination');
  expect(button('Add denomination').disabled).toBe(true);
  expect(document.activeElement).toBe(field('Plate weight 12 (kg)'));
  // Delete takes the profile's buttons away: focus the next profile's Load, the one before it, or Save.
  for (let row = 12; row >= 2; row--) await press(`Remove plate denomination ${row}`);
  await input('Plate weight 1 (kg)', '20'); await input('Available pairs 1', '1');
  for (const name of ['Home', 'Gym', 'Club']) { await input('Equipment profile name', name); await press('Save equipment profile'); }
  await press('Delete Home');
  expect(document.activeElement).toBe(button('Load Gym'));
  await press('Delete Club');
  expect(document.activeElement).toBe(button('Load Gym'));
  await press('Delete Gym');
  expect(document.activeElement).toBe(button('Save equipment profile'));
});
