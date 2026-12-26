import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { emptyWorkoutData } from '@/core/workouts';
import { createWorkoutRepository } from '@/store/workoutRepository';
import { createWorkoutStore, type WorkoutStore } from '@/store/useWorkoutStore';
import { REPS_DROPPED_TEXT } from './repsDroppedText';
import { WorkoutEditor } from './WorkoutEditor';

// A number field silently drops a character its locale cannot read. In Chromium with a point locale, a typed ","
// raises beforeinput and then no input event, so "22,5" becomes 225 kg; WebKit reports the dropped text as empty.
// jsdom cannot drop characters, so these tests replay those event sequences on the real component.
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
const DROPPED = 'A typed character was not accepted, so this weight may be wrong. Select the weight and retype it with a point for decimals, or delete it.';
let root: Root; let container: HTMLDivElement; let store: WorkoutStore;
const field = (text: string) => {
  const label = [...container.querySelectorAll('label')].find(l => l.textContent === text)!;
  return document.getElementById(label.htmlFor) as HTMLInputElement;
};
async function type(input: HTMLInputElement, value: string) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}
/** Replays a keystroke: beforeinput, then the input event only when the field keeps the character. */
async function key(input: HTMLInputElement, data: string, kept: string | null, inputType = 'insertText', wait = true) {
  await act(async () => {
    input.dispatchEvent(new InputEvent('beforeinput', { bubbles: true, cancelable: true, inputType, data }));
    if (kept !== null) {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, kept);
      input.dispatchEvent(new InputEvent('input', { bubbles: true, inputType, data }));
    }
    // The hook settles a keystroke in one timer and reports it in the next; each wait is queued behind both.
    if (wait) for (let turn = 0; turn < 3; turn++) await new Promise(resolve => setTimeout(resolve, 0));
  });
}
async function settle() { while (store.getState().busy) await act(async () => { await new Promise(resolve => setTimeout(resolve, 1)); }); }
async function submit(name: string) {
  await act(async () => { container.querySelector<HTMLFormElement>(`form[aria-label="${name}"]`)!.requestSubmit(); });
  await settle();
}
const sets = () => store.getState().data.active!.exercises[0].sets;
const alerts = () => [...container.querySelectorAll('[role=alert]')].map(alert => alert.textContent);
beforeEach(async () => {
  const repository = createWorkoutRepository(new IDBFactory());
  await repository.save(0, { ...emptyWorkoutData(), active: { id: 'w', name: 'Synthetic', unit: 'kg', startedAt: 1000, finishedAt: null,
    exercises: [{ id: 'e', name: 'Bench', sets: [] }] } });
  store = createWorkoutStore(repository); await store.getState().load();
  container = document.createElement('div'); document.body.append(container); root = createRoot(container);
  await act(async () => root.render(<WorkoutEditor store={store} onFinished={() => {}} />));
});
afterEach(async () => { await act(async () => root.unmount()); container.remove(); vi.restoreAllMocks(); });

it('flags a comma the weight field dropped and refuses to log the changed number', async () => {
  const weight = field('Weight (kg)');
  await type(field('Reps'), '5');
  await key(weight, '2', '2'); await key(weight, '2', '22'); await key(weight, ',', null); await key(weight, '5', '225');
  expect(alerts()).toContain(DROPPED);
  expect(weight.getAttribute('aria-invalid')).toBe('true');
  await submit('Log a set for Bench');
  expect(sets()).toEqual([]);
  expect(alerts()).toContain('Set not saved. Retype the weight first.');
  // Deleting is how the lifter corrects it; the retyped weight then logs.
  await key(weight, '', '22', 'deleteContentBackward');
  expect(alerts()).not.toContain(DROPPED);
  await key(weight, '.', '22'); await key(weight, '5', '22.5');
  await submit('Log a set for Bench');
  expect(sets()).toMatchObject([{ reps: 5, weight: 22.5 }]);
});

it('refuses a weight whose comma was dropped from several characters inserted at once', async () => {
  // On the Android emulator, DevTools Input.insertText sent "22,5" as one insertText and the WebView kept 225.
  // Gboard's clipboard chip sends that kind of event, though it was seen only in text fields.
  const weight = field('Weight (kg)');
  await type(field('Reps'), '5');
  await key(weight, '22,5', '225');
  expect(alerts()).toContain(DROPPED);
  await submit('Log a set for Bench');
  expect(sets()).toEqual([]);
  // The lifter selects the whole weight first, so the inserted text replaces it.
  await key(weight, '22.5', '22.5');
  expect(alerts()).not.toContain(DROPPED);
  await submit('Log a set for Bench');
  expect(sets()).toMatchObject([{ reps: 5, weight: 22.5 }]);
});

/** Types keys and submits in one task, as Chromium does when queued keystrokes and Enter run ahead of timers. */
async function typeAndSubmit(input: HTMLInputElement, keys: readonly (readonly [string, string | null])[], form: string) {
  await act(async () => {
    for (const [data, kept] of keys) {
      input.dispatchEvent(new InputEvent('beforeinput', { bubbles: true, cancelable: true, inputType: 'insertText', data }));
      if (kept === null) continue;
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, kept);
      input.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data }));
    }
    container.querySelector<HTMLFormElement>(`form[aria-label="${form}"]`)!.requestSubmit();
  });
  await settle();
}

it('refuses a dropped comma when Log set follows the last key with no timer turn in between', async () => {
  await type(field('Reps'), '5');
  await typeAndSubmit(field('Weight (kg)'), [['2', '2'], ['2', '22'], [',', null], ['5', '225']], 'Log a set for Bench');
  expect(sets()).toEqual([]);
});

it('refuses a trailing dropped comma when Log set is the next thing that happens', async () => {
  await type(field('Reps'), '5');
  await typeAndSubmit(field('Weight (kg)'), [['2', '2'], ['2', '22'], [',', null]], 'Log a set for Bench');
  expect(sets()).toEqual([]);
});

it('refuses to rebuild the warm-up ramp from a dropped comma with no timer turn in between', async () => {
  await act(async () => { container.querySelector<HTMLButtonElement>('button[aria-label="Suggest warm-up sets for Bench"]')!.click(); });
  await type(field('Working weight (kg)'), '100');
  await submit('Warm-up suggestion for Bench');
  expect(field('Warm-up 2 weight (kg)').value).toBe('60');
  await typeAndSubmit(field('Working weight (kg)'), [['1', '1001'], [',', null]], 'Warm-up suggestion for Bench');
  expect(field('Warm-up 2 weight (kg)').value).toBe('60');
});

it('withdraws the flag when the lifter selects the whole weight and types over it', async () => {
  const weight = field('Weight (kg)');
  await type(field('Reps'), '5');
  await key(weight, '2', '2'); await key(weight, '2', '22'); await key(weight, ',', null); await key(weight, '5', '225');
  expect(alerts()).toContain(DROPPED);
  // A number field reports no selection, so the replacement shows only in the new value: "2" no longer starts with "22".
  await key(weight, '2', '2');
  expect(alerts()).not.toContain(DROPPED);
  await key(weight, '2', '22'); await key(weight, '.', '22'); await key(weight, '5', '22.5');
  await submit('Log a set for Bench');
  expect(sets()).toMatchObject([{ reps: 5, weight: 22.5 }]);
});

it.each([
  ['2,5', [['2', '2'], [',', null], ['5', '25']], [['2', '2'], ['.', '2'], ['5', '2.5']], 2.5],
  ['7,5', [['7', '7'], [',', null], ['5', '75']], [['7', '7'], ['.', '7'], ['5', '7.5']], 7.5],
  [',5', [[',', null], ['5', '5']], [['0', '0'], ['.', '0'], ['5', '0.5']], 0.5],
] as const)('withdraws the flag when %s is selected and retyped correctly', async (_, typed, retyped, saved) => {
  const weight = field('Weight (kg)');
  await type(field('Reps'), '5');
  for (const [data, kept] of typed) await key(weight, data, kept);
  expect(alerts()).toContain(DROPPED);
  // Select all, then type: the first key's input event leaves the whole value equal to that key.
  for (const [data, kept] of retyped) await key(weight, data, kept);
  expect(alerts()).not.toContain(DROPPED);
  await submit('Log a set for Bench');
  expect(sets()).toMatchObject([{ reps: 5, weight: saved }]);
});

it('keeps the flag when a digit is added elsewhere in the weight', async () => {
  const weight = field('Weight (kg)');
  await type(field('Reps'), '5');
  await key(weight, '2', '2'); await key(weight, '2', '22'); await key(weight, ',', null); await key(weight, '5', '225');
  // Home, then 1: the field holds 1225, which is not a retype of the whole weight.
  await key(weight, '1', '1225');
  expect(alerts()).toContain(DROPPED);
  await submit('Log a set for Bench');
  expect(sets()).toEqual([]);
});

it('withdraws the flag on undo', async () => {
  const weight = field('Weight (kg)');
  await key(weight, '2', '2'); await key(weight, '2', '22'); await key(weight, ',', null); await key(weight, '5', '225');
  expect(alerts()).toContain(DROPPED);
  await key(weight, '', '22', 'historyUndo');
  expect(alerts()).not.toContain(DROPPED);
});

it('keeps the flag while the lifter only types more digits after the drop', async () => {
  const weight = field('Weight (kg)');
  await key(weight, '2', '2'); await key(weight, '2', '22'); await key(weight, ',', null); await key(weight, '5', '225'); await key(weight, '0', '2250');
  expect(alerts()).toContain(DROPPED);
});

it('flags a dropped comma even when the next key arrives before any timer runs', async () => {
  const weight = field('Weight (kg)');
  await key(weight, '2', '2', 'insertText', false); await key(weight, ',', null, 'insertText', false); await key(weight, '5', '25');
  expect(alerts()).toContain(DROPPED);
});

it('flags a doubled point with wording that fits any dropped character', async () => {
  const weight = field('Weight (kg)');
  await key(weight, '2', '2'); await key(weight, '2', '22'); await key(weight, '.', '22'); await key(weight, '.', null); await key(weight, '5', '22.5');
  expect(alerts()).toContain(DROPPED);
});

it('flags a pasted weight the field did not keep as pasted', async () => {
  const weight = field('Weight (kg)');
  await key(weight, '22,5', '225', 'insertFromPaste');
  expect(alerts()).toContain(DROPPED);
  await key(weight, '', '', 'deleteContentBackward');
  await key(weight, '102.5', '102.5', 'insertFromPaste');
  expect(alerts()).not.toContain(DROPPED);
});

it('leaves a pasted comma alone where the field reads it', async () => {
  await key(field('Weight (kg)'), '22,5', '22.5', 'insertFromPaste');
  expect(alerts()).not.toContain(DROPPED);
});

it('flags the empty insertion WebKit reports for a dropped comma', async () => {
  const weight = field('Weight (kg)');
  await key(weight, '2', '2'); await key(weight, '', '2');
  expect(alerts()).toContain(DROPPED);
});

it('leaves a comma alone where the field accepts it', async () => {
  const weight = field('Weight (kg)');
  await type(field('Reps'), '5');
  await key(weight, '2', '2'); await key(weight, '2', '22'); await key(weight, ',', '22'); await key(weight, '5', '22.5');
  expect(alerts()).not.toContain(DROPPED);
  await submit('Log a set for Bench');
  expect(sets()).toMatchObject([{ reps: 5, weight: 22.5 }]);
});

it('flags a dropped comma in the warm-up suggestion and adds nothing until it is retyped', async () => {
  await act(async () => { container.querySelector<HTMLButtonElement>('button[aria-label="Suggest warm-up sets for Bench"]')!.click(); });
  await type(field('Working weight (kg)'), '100');
  await submit('Warm-up suggestion for Bench');
  const row = field('Warm-up 2 weight (kg)');
  await key(row, '6', '6'); await key(row, '0', '60'); await key(row, ',', null); await key(row, '5', '605');
  expect(alerts()).toContain(DROPPED);
  await act(async () => { [...container.querySelectorAll('button')].find(b => b.textContent === 'Add these warm-up sets')!.click(); });
  await settle();
  expect(sets()).toEqual([]);
  const working = field('Working weight (kg)');
  await key(working, '1', '1001'); await key(working, ',', null);
  await submit('Warm-up suggestion for Bench');
  expect(field('Warm-up 2 weight (kg)').value).toBe('605');
});

// Chromium drops the comma or space of a rep range "8,12" and keeps 812, which passes the 1000-rep limit.
const REPS_DROPPED = [['8', '8'], [',', null], ['1', '81'], ['2', '812']] as const;
const REPS_RETYPED = [['1', '1'], ['0', '10']] as const;
const click = async (label: string) => {
  await act(async () => { container.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)!.click(); });
  await settle();
};

it('flags reps that dropped a character and logs nothing until they are retyped', async () => {
  const reps = field('Reps');
  await type(field('Weight (kg)'), '60');
  for (const [data, kept] of REPS_DROPPED) await key(reps, data, kept);
  expect(reps.value).toBe('812');
  expect(alerts()).toContain(REPS_DROPPED_TEXT);
  expect(reps.getAttribute('aria-invalid')).toBe('true');
  expect(reps.getAttribute('aria-describedby')).toBe(container.querySelector('[role=alert]')!.id);
  await submit('Log a set for Bench');
  expect(sets()).toEqual([]);
  expect(alerts()).toContain('Set not saved. Retype the reps first.');
  for (const [data, kept] of REPS_RETYPED) await key(reps, data, kept);
  expect(alerts()).not.toContain(REPS_DROPPED_TEXT);
  expect(reps.getAttribute('aria-invalid')).toBeNull();
  await submit('Log a set for Bench');
  expect(sets()).toMatchObject([{ reps: 10, weight: 60 }]);
});

it('refuses dropped reps when Log set follows the last key with no timer turn in between', async () => {
  await type(field('Weight (kg)'), '60');
  await typeAndSubmit(field('Reps'), REPS_DROPPED, 'Log a set for Bench');
  expect(sets()).toEqual([]);
});

it('refuses dropped reps in an edited set and keeps the saved set', async () => {
  await type(field('Reps'), '5'); await type(field('Weight (kg)'), '60');
  await submit('Log a set for Bench');
  await click('Edit set 1 for Bench');
  for (const [data, kept] of REPS_DROPPED) await key(field('Reps'), data, kept);
  await submit('Log a set for Bench');
  expect(sets()).toMatchObject([{ reps: 5, weight: 60 }]);
  expect(alerts()).toContain('Set not saved. Retype the reps first.');
});

it('withdraws the reps flag when Edit fills in a saved set', async () => {
  await type(field('Reps'), '5'); await type(field('Weight (kg)'), '60');
  await submit('Log a set for Bench');
  for (const [data, kept] of REPS_DROPPED) await key(field('Reps'), data, kept);
  expect(alerts()).toContain(REPS_DROPPED_TEXT);
  vi.spyOn(window, 'confirm').mockReturnValue(true);
  await click('Edit set 1 for Bench');
  expect(field('Reps').value).toBe('5');
  expect(alerts()).not.toContain(REPS_DROPPED_TEXT);
  expect(field('Reps').getAttribute('aria-invalid')).toBeNull();
  await submit('Log a set for Bench');
  expect(sets()).toMatchObject([{ reps: 5, weight: 60 }]);
  expect(alerts()).toEqual([]);
});

it('names the reps before the weight when both dropped a character', async () => {
  for (const [data, kept] of REPS_DROPPED) await key(field('Reps'), data, kept);
  await key(field('Weight (kg)'), '22,5', '225');
  await submit('Log a set for Bench');
  expect(alerts()).toContain('Set not saved. Retype the reps first.');
  for (const [data, kept] of REPS_RETYPED) await key(field('Reps'), data, kept);
  await submit('Log a set for Bench');
  expect(alerts()).toContain('Set not saved. Retype the weight first.');
  expect(sets()).toEqual([]);
});

async function buildRamp() {
  await act(async () => { container.querySelector<HTMLButtonElement>('button[aria-label="Suggest warm-up sets for Bench"]')!.click(); });
  await type(field('Working weight (kg)'), '100');
  await submit('Warm-up suggestion for Bench');
}
const addRamp = () => [...container.querySelectorAll('button')].find(b => b.textContent === 'Add these warm-up sets')!;

it('flags warm-up reps that dropped a character and adds nothing until they are retyped', async () => {
  await buildRamp();
  const reps = field('Warm-up 2 reps');
  // Select all, then type "8,12" over the suggested reps.
  for (const [data, kept] of REPS_DROPPED) await key(reps, data, kept);
  expect(reps.value).toBe('812');
  expect(alerts()).toContain(REPS_DROPPED_TEXT);
  expect(alerts()).not.toContain(DROPPED);
  expect(reps.getAttribute('aria-invalid')).toBe('true');
  await act(async () => { addRamp().click(); });
  await settle();
  expect(sets()).toEqual([]);
  for (const [data, kept] of REPS_RETYPED) await key(reps, data, kept);
  expect(alerts()).not.toContain(REPS_DROPPED_TEXT);
  expect(reps.getAttribute('aria-invalid')).toBeNull();
  await act(async () => { addRamp().click(); });
  await settle();
  expect(sets()[1]).toMatchObject({ reps: 10, kind: 'warmup' });
});

it('refuses dropped warm-up reps when Add follows the last key with no timer turn in between', async () => {
  await buildRamp();
  const reps = field('Warm-up 2 reps');
  await act(async () => {
    for (const [data, kept] of REPS_DROPPED) {
      reps.dispatchEvent(new InputEvent('beforeinput', { bubbles: true, cancelable: true, inputType: 'insertText', data }));
      if (kept === null) continue;
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(reps, kept);
      reps.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data }));
    }
    addRamp().click();
  });
  await settle();
  expect(sets()).toEqual([]);
});
