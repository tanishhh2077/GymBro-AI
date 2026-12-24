import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createWorkoutRepository } from '@/store/workoutRepository';
import { createWorkoutStore, type WorkoutStore } from '@/store/useWorkoutStore';
import { waitUntil } from '@/testWait';
import { DROPPED_COMMA, RETYPED, keys, keysThenSubmit } from '@/testDropped';
import { DROPPED_TEXT } from './useDroppedInput';
import { BodyEntryForm } from './BodyEntryForm';

// A dropped comma turns 72,5 kg into 725 kg, or a 22,5 cm arm into 225 cm, and both pass the field limits once a
// digit follows; the entry must not save until the number is retyped.
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
let root: Root; let container: HTMLDivElement; let store: WorkoutStore; let close: ReturnType<typeof vi.fn<(saved: boolean) => void>>;
const field = (text: string) => {
  const label = [...container.querySelectorAll('label')].find(l => l.textContent?.trim() === text)!;
  return document.getElementById(label.htmlFor) as HTMLInputElement;
};
const alerts = () => [...container.querySelectorAll('[role=alert]')].map(alert => alert.textContent);
const entries = () => store.getState().data.bodyLog ?? [];
async function save() {
  await act(async () => { container.querySelector('form')!.requestSubmit(); });
  await waitUntil(() => !store.getState().busy, 'the save settles');
}
beforeEach(async () => {
  store = createWorkoutStore(createWorkoutRepository(new IDBFactory())); await store.getState().load();
  close = vi.fn<(saved: boolean) => void>();
  container = document.createElement('div'); document.body.append(container); root = createRoot(container);
  await act(async () => root.render(<BodyEntryForm store={store} editing={{ id: null, revision: store.getState().data.revision }}
    onReopen={() => {}} onClose={close} />));
});
afterEach(async () => { await act(async () => root.unmount()); container.remove(); vi.restoreAllMocks(); });

it('flags a body weight that dropped a comma and saves nothing until it is retyped', async () => {
  const weight = field('Body weight (lb)');
  await keys(weight, DROPPED_COMMA);
  expect(weight.value).toBe('225');
  expect(alerts()).toEqual([DROPPED_TEXT]);
  expect(weight.getAttribute('aria-invalid')).toBe('true');
  expect(weight.getAttribute('aria-describedby')).toBe(container.querySelector('[role=alert]')!.id);
  await save();
  expect(entries()).toEqual([]);
  expect(close).not.toHaveBeenCalled();
  expect(weight.value).toBe('225');
  expect(alerts()).toContain('Entry not saved. Retype the flagged weight first.');
  expect(document.activeElement).toBe(weight);
  await keys(weight, RETYPED);
  expect(alerts()).not.toContain(DROPPED_TEXT);
  await save();
  expect(close).toHaveBeenCalledWith(true);
  expect(entries()).toMatchObject([{ weight: 22.5, unit: 'lb' }]);
});

it('flags a measurement that dropped a comma and saves nothing until it is retyped', async () => {
  const arm = field('Left arm');
  await keys(arm, DROPPED_COMMA);
  expect(alerts()).toEqual(['A typed character was not accepted, so the left arm measurement may be wrong. '
    + 'Select it and retype it with a point for decimals, or delete it.']);
  expect(arm.getAttribute('aria-invalid')).toBe('true');
  expect(arm.getAttribute('aria-describedby')).toBe(container.querySelector('[role=alert]')!.id);
  expect(field('Waist').hasAttribute('aria-invalid')).toBe(false);
  await save();
  expect(entries()).toEqual([]);
  expect(arm.value).toBe('225');
  expect(alerts()).toContain('Entry not saved. Retype the flagged measurement first.');
  expect(document.activeElement).toBe(arm);
  await keys(arm, RETYPED);
  expect(alerts().filter(alert => alert?.includes('not accepted'))).toEqual([]);
  await save();
  expect(entries()).toMatchObject([{ measurements: { leftArm: 22.5 }, lengthUnit: 'in' }]);
});

it.each([['body weight', 'Body weight (lb)'], ['measurement', 'Waist']])(
  'refuses a dropped comma in the %s when Save follows the last key with no timer turn in between', async (_, label) => {
    await keysThenSubmit(field(label), DROPPED_COMMA);
    await waitUntil(() => !store.getState().busy, 'the save settles');
    expect(entries()).toEqual([]);
  });

it.each([['102.5', [['1', '1'], ['0', '10'], ['2', '102'], ['.', '102'], ['5', '102.5']], 102.5], ['.5', [['.', ''], ['5', '.5']], 0.5]] as const)(
  'saves an ordinary typed body weight and measurement %s with no flag', async (_, typed, saved) => {
    await keys(field('Body weight (lb)'), typed);
    await keys(field('Chest'), typed);
    expect(alerts()).toEqual([]);
    await save();
    expect(entries()).toMatchObject([{ weight: saved, measurements: { chest: saved } }]);
  });

it('names every flagged measurement in the one alert under the grid', async () => {
  await keys(field('Waist'), DROPPED_COMMA);
  await keys(field('Left arm'), DROPPED_COMMA);
  expect(alerts()).toEqual(['A typed character was not accepted, so the waist and left arm measurements may be wrong. '
    + 'Select each one and retype it with a point for decimals, or delete it.']);
});

it('keeps the body weight and unit fields level when the weight label wraps or the dropped-text alert shows', async () => {
  // jsdom has no layout. In Chromium at 320 px with Large or Larger text "Body weight (lb)" took two lines and
  // "Weight unit" one, so the weight input sat 22 to 25 px higher. Bottom-aligned fields keep the inputs level only
  // if nothing sits under an input inside its field, so the alert is the row's next item.
  const weight = field('Body weight (lb)'); const unit = field('Weight unit');
  const row = weight.parentElement!.parentElement!;
  expect(unit.parentElement!.parentElement).toBe(row);
  expect(row.className).toMatch(/\bitems-end\b/);
  expect(row.className).not.toMatch(/(^|\s)gap-\d/);
  await keys(weight, DROPPED_COMMA);
  for (const input of [weight, unit]) expect(input.parentElement!.lastElementChild).toBe(input);
  const alert = container.querySelector('[role=alert]')!;
  expect([...row.children]).toEqual([weight.parentElement, unit.parentElement, alert]);
});

it('stacks the weight unit under the body weight when the row is too narrow for the unit\'s option labels', async () => {
  // jsdom has no layout. In Chromium at 320 px with Larger text two equal columns left the unit select 109 px wide,
  // so "Pounds (lb)" showed as "Pound"; "Kilograms (kg)" needs 9.1rem with the select's padding and arrow. Fields
  // with starting widths in a wrapping row stack on a narrow phone and sit side by side at 390 px with Normal text.
  const weight = field('Body weight (lb)'); const unit = field('Weight unit');
  const row = weight.parentElement!.parentElement!;
  expect(row.className).toMatch(/\bflex\b.*\bflex-wrap\b/);
  const basis = (input: Element) => {
    expect(input.parentElement!.className).toContain('min-w-0');
    return Number(/flex-\[1_1_([\d.]+)rem\]/.exec(input.parentElement!.className)?.[1]);
  };
  expect(basis(unit)).toBeGreaterThanOrEqual(9.1);
  expect(basis(weight)).toBeGreaterThanOrEqual(6.1);
  await keys(weight, DROPPED_COMMA);
  // The alert takes a line of its own under both fields.
  expect(container.querySelector('[role=alert]')!.className).toContain('basis-full');
});
