import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { emulateChromiumDisabledBlur, runFocusFixup } from '@/testFocus';
import { WorkoutRestTimer } from './WorkoutRestTimer';

// Reset takes itself away and the adjust buttons are disabled once a rest completes, which leaves keyboard focus on
// the page. The timer's main button, which starts the next rest, is where a keyboard user continues.
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root; let container: HTMLDivElement;
const epoch = 1_800_000_000_000;
beforeEach(async () => {
  vi.useFakeTimers(); vi.setSystemTime(epoch);
  emulateChromiumDisabledBlur();
  container = document.createElement('div'); document.body.append(container);
  root = createRoot(container);
  await act(async () => root.render(<><input aria-label="Outside field" /><WorkoutRestTimer /></>));
  await act(async () => vi.advanceTimersByTime(0));
});
afterEach(async () => {
  await act(async () => root.unmount());
  document.body.replaceChildren(); vi.useRealTimers(); vi.restoreAllMocks();
});
const button = (name: string) => [...container.querySelectorAll('button')].find(el => el.textContent === name)!;
async function press(name: string) {
  const control = button(name);
  expect(control, `Missing button: ${name}`).toBeTruthy();
  await act(async () => { control.focus(); control.click(); });
  // The browser's late focus step: a control disabled while focused loses focus after the next frame.
  await act(async () => runFocusFixup());
}
const focused = () => document.activeElement?.textContent;

it('keeps focus on the main button as it changes between Start, Pause and Resume', async () => {
  await press('Start rest timer'); expect(focused()).toBe('Pause timer');
  await press('Pause timer'); expect(focused()).toBe('Resume timer');
  await press('Resume timer'); expect(focused()).toBe('Pause timer');
});

it('moves focus to Start after Reset takes itself away', async () => {
  await press('Start rest timer'); await press('Reset timer');
  expect(focused()).toBe('Start rest timer');
});

it('moves focus to Start when -15 seconds completes the rest and disables itself', async () => {
  const select = container.querySelector('select')!;
  await act(async () => { select.value = '30'; select.dispatchEvent(new Event('change', { bubbles: true })); });
  await press('Start rest timer');
  await press('-15 seconds'); expect(focused()).toBe('-15 seconds');
  await press('-15 seconds');
  expect(container.querySelector('[role=status]')?.textContent).toBe('Rest complete.');
  expect(focused()).toBe('Start rest timer');
});

it('moves focus from an adjust button to Start when the rest runs out on its own', async () => {
  await press('Start rest timer');
  await act(async () => button('+15 seconds').focus());
  await act(async () => { vi.setSystemTime(epoch + 90_000); vi.advanceTimersByTime(1_000); });
  await act(async () => runFocusFixup());
  expect(focused()).toBe('Start rest timer');
});

it('leaves focus outside the timer alone when the rest runs out', async () => {
  await press('Start rest timer');
  const outside = container.querySelector('input')!;
  await act(async () => outside.focus());
  await act(async () => { vi.setSystemTime(epoch + 90_000); vi.advanceTimersByTime(1_000); });
  await act(async () => runFocusFixup());
  expect(document.activeElement).toBe(outside);
});
