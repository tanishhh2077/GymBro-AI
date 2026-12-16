import { act, StrictMode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { keys, type Keystroke } from '@/testDropped';
import { DURATION_DROPPED_TEXT } from './restDurationText';
import { WorkoutRestTimer, type WorkoutRestTimerHandle } from './WorkoutRestTimer';

// A dropped comma turns 1,5 custom minutes into 15, so the rest would run ten times too long without a warning.
// These tests use real timers: the keystroke helper waits for the hook's timer turns.
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
let root: Root; let container: HTMLDivElement; let handle: WorkoutRestTimerHandle | null;
const field = (name: 'minutes' | 'seconds') => container.querySelector<HTMLInputElement>(`input[aria-label="Custom ${name}"]`)!;
const alerts = () => [...container.querySelectorAll('[role=alert]')].map(alert => alert.textContent);
const remaining = () => container.querySelector('output[aria-label="Rest time remaining"]')!.textContent;
const status = () => container.querySelector('[role=status]')!.textContent;
const startButton = () => [...container.querySelectorAll('button')].find(el => el.textContent === 'Start rest timer')!;
/** Selecting the whole value and pressing Delete, which a number field reports only as a deletion. */
const CLEARED: readonly Keystroke[] = [['', '']];
async function chooseCustom() {
  const select = container.querySelector('select')!;
  await act(async () => { select.value = 'custom'; select.dispatchEvent(new Event('change', { bubbles: true })); });
}
beforeEach(async () => {
  container = document.createElement('div'); document.body.append(container); root = createRoot(container);
  await act(async () => root.render(<StrictMode><WorkoutRestTimer ref={value => { handle = value; }} /></StrictMode>));
  await chooseCustom();
});
afterEach(async () => { await act(async () => root.unmount()); container.remove(); vi.restoreAllMocks(); });

it('flags custom minutes that dropped a comma and refuses to start until they are retyped', async () => {
  const minutes = field('minutes');
  // Select the 1 and type 1,5 over it: the browser drops the comma and the field holds 15.
  await keys(minutes, [['1', '1'], [',', null], ['5', '15']]);
  expect(minutes.value).toBe('15');
  expect(alerts()).toContain(DURATION_DROPPED_TEXT.minutes);
  expect(minutes.getAttribute('aria-invalid')).toBe('true');
  expect(minutes.getAttribute('aria-describedby')).toContain(container.querySelector(`[role=alert]`)!.id);
  expect(remaining()).toBe('--:--');
  expect(startButton().disabled).toBe(true);
  // A click that reaches the handler anyway, as one queued behind the keystrokes can, still starts nothing.
  await act(async () => { startButton().disabled = false; startButton().click(); });
  expect(status()).toBe('Not started.');
  expect(minutes.value).toBe('15');
  // Selecting the whole value and retyping it withdraws the flag.
  await keys(minutes, [['2', '2']]);
  expect(alerts()).not.toContain(DURATION_DROPPED_TEXT.minutes);
  expect(remaining()).toBe('2:30');
  await act(async () => startButton().click());
  expect(status()).toBe('Resting…');
});

it('refuses a dropped character in the seconds when Start follows the last key with no timer turn in between', async () => {
  const seconds = field('seconds');
  await keys(seconds, CLEARED, 'deleteContentBackward');
  await act(async () => {
    seconds.dispatchEvent(new InputEvent('beforeinput', { bubbles: true, cancelable: true, inputType: 'insertText', data: '4' }));
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(seconds, '4');
    seconds.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: '4' }));
    seconds.dispatchEvent(new InputEvent('beforeinput', { bubbles: true, cancelable: true, inputType: 'insertText', data: ',' }));
    startButton().click();
  });
  expect(status()).toBe('Not started.');
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)); await new Promise(resolve => setTimeout(resolve, 0)); });
  expect(alerts()).toContain(DURATION_DROPPED_TEXT.seconds);
});

it('names both fields when both dropped a character', async () => {
  await keys(field('minutes'), [['1', '1'], [',', null]]);
  await keys(field('seconds'), [['3', '3'], [',', null]]);
  expect(alerts()).toContain(DURATION_DROPPED_TEXT.both);
  expect(field('minutes').getAttribute('aria-invalid')).toBe('true');
  expect(field('seconds').getAttribute('aria-invalid')).toBe('true');
});

it('withdraws the flag when the app fills the fields in for an exercise rest', async () => {
  await keys(field('minutes'), [['1', '1'], [',', null], ['5', '15']]);
  expect(alerts()).toContain(DURATION_DROPPED_TEXT.minutes);
  await act(async () => handle!.startForExercise(75, 'Bench press'));
  expect(status()).toBe('Resting…');
  expect(field('minutes').value).toBe('1');
  expect(field('seconds').value).toBe('15');
  expect(alerts()).toEqual([]);
  expect(field('minutes').getAttribute('aria-invalid')).toBe('false');
});

it('keeps the flag and typed value across a preset and back, and a preset still starts', async () => {
  await keys(field('minutes'), [['1', '1'], [',', null], ['5', '15']]);
  const select = container.querySelector('select')!;
  await act(async () => { select.value = '60'; select.dispatchEvent(new Event('change', { bubbles: true })); });
  expect(remaining()).toBe('1:00');
  await act(async () => startButton().click());
  expect(status()).toBe('Resting…');
  await act(async () => [...container.querySelectorAll('button')].find(el => el.textContent === 'Reset timer')!.click());
  await chooseCustom();
  expect(field('minutes').value).toBe('15');
  expect(alerts()).toContain(DURATION_DROPPED_TEXT.minutes);
  expect(startButton().disabled).toBe(true);
});

it.each([
  ['90 seconds', 'seconds', [['9', '9'], ['0', '90']]],
  ['3 minutes', 'minutes', [['3', '3']]],
] as const)('raises no flag for ordinary typing (%s)', async (_, name, typed) => {
  await keys(field(name), CLEARED, 'deleteContentBackward');
  await keys(field(name), typed);
  expect(alerts().filter(text => (Object.values(DURATION_DROPPED_TEXT) as string[]).includes(text!))).toEqual([]);
  expect(field(name).value).toBe(typed.at(-1)![1]);
});
