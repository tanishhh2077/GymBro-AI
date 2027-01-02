import { act, StrictMode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { WorkoutRestTimer } from './WorkoutRestTimer';
import { REPEAT_GAP_MS } from './LiveStatus';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root;
let container: HTMLDivElement;
const epoch = 1_800_000_000_000;
beforeEach(async () => {
  vi.useFakeTimers(); vi.setSystemTime(epoch);
  container = document.createElement('div'); document.body.append(container);
  root = createRoot(container);
  await act(async () => root.render(<StrictMode><WorkoutRestTimer /></StrictMode>));
  // jsdom dispatches a details element's initial toggle in a separate task.
  await act(async () => vi.advanceTimersByTime(0));
});
afterEach(async () => {
  await act(async () => root.unmount());
  document.body.replaceChildren(); vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals();
});
function remaining() { return container.querySelector('output[aria-label="Rest time remaining"]')?.textContent; }
function button(name: string) { return [...container.querySelectorAll('button')].find(el => el.textContent === name); }
async function click(name: string) {
  const el = button(name); expect(el, `Missing button: ${name}`).toBeTruthy();
  await act(async () => el!.click());
}
async function duration(seconds: number) {
  const select = container.querySelector('select'); expect(select).not.toBeNull();
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')!.set!.call(select, String(seconds));
    select!.dispatchEvent(new Event('change', { bubbles: true }));
  });
}
async function custom(minutes: string, seconds: string) {
  const select = container.querySelector('select')!;
  await act(async () => {
    select.value = 'custom'; select.dispatchEvent(new Event('change', { bubbles: true }));
  });
  for (const [label, value] of [['Custom minutes', minutes], ['Custom seconds', seconds]]) {
    const input = container.querySelector(`input[aria-label="${label}"]`);
    expect(input, `Missing ${label}`).toBeTruthy();
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value);
      input!.dispatchEvent(new Event('input', { bubbles: true }));
    });
  }
}
async function jump(ms: number, event: 'focus' | 'visibilitychange' = 'focus') {
  await act(async () => {
    vi.setSystemTime(ms);
    (event === 'focus' ? window : document).dispatchEvent(new Event(event));
  });
}
it('starts idle with explicit session limits and does not count down automatically', async () => {
  expect(remaining()).toBe('1:30');
  expect(container.textContent).toContain('Starts over when the app closes');
  expect(container.textContent).toContain('Keep the app open');
  await act(async () => vi.advanceTimersByTime(120_000));
  expect(remaining()).toBe('1:30'); expect(vi.getTimerCount()).toBe(0);
});
it('keeps one running clock when its workout dock is opened or changed to a full panel', async () => {
  await act(async () => root.render(<StrictMode><WorkoutRestTimer docked /></StrictMode>));
  const controls = container.querySelector<HTMLDetailsElement>('details.timer-controls');
  expect(controls).not.toBeNull(); expect(controls!.open).toBe(false);
  await click('Start rest timer');
  await act(async () => vi.advanceTimersByTime(5_000));
  await act(async () => controls!.querySelector('summary')!.click());
  expect(remaining()).toBe('1:25');
  await act(async () => root.render(<StrictMode><WorkoutRestTimer docked={false} /></StrictMode>));
  expect(remaining()).toBe('1:25');
  expect(container.querySelectorAll('output')).toHaveLength(1);
  expect(container.querySelector<HTMLDetailsElement>('details.timer-controls')!.open).toBe(true);
  await act(async () => vi.advanceTimersByTime(5_000));
  expect(remaining()).toBe('1:20');
});
it('uses the selected duration and rounds fractional seconds up', async () => {
  await duration(30); await click('Start rest timer');
  expect(container.querySelector('select')?.disabled).toBe(true);
  await act(async () => vi.advanceTimersByTime(1_500));
  await jump(epoch + 1_500);
  expect(remaining()).toBe('0:29');
  expect(container.querySelector('output')?.getAttribute('aria-live')).toBe('off');
  expect(container.querySelector('[role=status]')?.textContent).toBe('Resting…');
});
it('pauses at a fresh sub-second clock reading and resumes only the remaining time', async () => {
  await duration(30); await click('Start rest timer');
  vi.setSystemTime(epoch + 450); await click('Pause timer');
  expect(vi.getTimerCount()).toBe(0);
  expect(container.querySelector('select')?.disabled).toBe(true);
  await jump(epoch + 60_450); expect(remaining()).toBe('0:30');
  await click('Resume timer');
  await jump(epoch + 89_450); expect(remaining()).toBe('0:01');
  await jump(epoch + 90_000); expect(remaining()).toBe('0:00');
  expect(container.querySelector('[role=status]')?.textContent).toBe('Rest complete.');
  expect(vi.getTimerCount()).toBe(0);
});
it('catches up after delayed callbacks on visibility change without negative time', async () => {
  await click('Start rest timer');
  await jump(epoch + 120_000, 'visibilitychange');
  expect(remaining()).toBe('0:00');
  expect(container.querySelector('[role=status]')?.textContent).toBe('Rest complete.');
  expect(button('Pause timer')).toBeUndefined(); expect(vi.getTimerCount()).toBe(0);
});
it('treats pause after an unseen expiry as complete rather than resumable', async () => {
  await duration(30); await click('Start rest timer');
  vi.setSystemTime(epoch + 31_000); await click('Pause timer');
  expect(remaining()).toBe('0:00'); expect(button('Resume timer')).toBeUndefined();
  expect(container.querySelector('[role=status]')?.textContent).toBe('Rest complete.');
});
it('resets to the full chosen duration and allows changing or restarting it', async () => {
  await duration(120); await click('Start rest timer');
  await jump(epoch + 5_000); await click('Pause timer'); await click('Reset timer');
  expect(remaining()).toBe('2:00'); expect(container.querySelector('select')?.disabled).toBe(false);
  await duration(60); await click('Start rest timer'); await jump(epoch + 66_000);
  await click('Start rest timer'); expect(remaining()).toBe('1:00');
  await click('Reset timer'); expect(vi.getTimerCount()).toBe(0);
});
it('caps a backward-clock display at the selected duration', async () => {
  await click('Start rest timer'); await jump(epoch - 10_000);
  expect(remaining()).toBe('1:30');
});
it('cleans up its interval and event handlers on unmount under StrictMode', async () => {
  const addDocument = vi.spyOn(document, 'addEventListener');
  const removeDocument = vi.spyOn(document, 'removeEventListener');
  const addWindow = vi.spyOn(window, 'addEventListener');
  const removeWindow = vi.spyOn(window, 'removeEventListener');
  await click('Start rest timer'); expect(vi.getTimerCount()).toBe(1);
  const visibility = addDocument.mock.calls.find(([name]) => name === 'visibilitychange');
  const focus = addWindow.mock.calls.find(([name]) => name === 'focus');
  expect(visibility).toBeTruthy(); expect(focus).toBeTruthy();
  await act(async () => root.render(null));
  expect(vi.getTimerCount()).toBe(0);
  expect(removeDocument.mock.calls.some(([name, fn]) => name === 'visibilitychange' && fn === visibility![1])).toBe(true);
  expect(removeWindow.mock.calls.some(([name, fn]) => name === 'focus' && fn === focus![1])).toBe(true);
});

function checkbox(label: string) {
  const input = [...container.querySelectorAll('label')].find(el => el.textContent?.includes(label))?.querySelector('input');
  expect(input, `Missing checkbox ${label}`).toBeTruthy(); return input!;
}
it('keeps optional completion alerts off by default and reports unsupported sound and vibration', async () => {
  expect(checkbox('Sound on completion').checked).toBe(false);
  expect(checkbox('Vibrate on completion').checked).toBe(false);
  await act(async () => checkbox('Sound on completion').click());
  expect(container.textContent).toContain('Sound is unavailable');
  await act(async () => checkbox('Vibrate on completion').click());
  expect(container.textContent).toContain('Vibration is unavailable');
});
it('vibrates once per completed run and stays silent on pause, reset and remount', async () => {
  const vibrate = vi.fn<(duration: number) => boolean>(() => true); vi.stubGlobal('navigator', Object.assign(Object.create(navigator), { vibrate }));
  await act(async () => checkbox('Vibrate on completion').click());
  expect(vibrate).not.toHaveBeenCalled();
  await duration(30); await click('Start rest timer'); await jump(epoch + 30_000);
  expect(vibrate).toHaveBeenCalledWith(200); expect(vibrate).toHaveBeenCalledTimes(1);
  await jump(epoch + 40_000); expect(vibrate).toHaveBeenCalledTimes(1);
  await click('Start rest timer'); await click('Pause timer'); await click('Reset timer');
  expect(vibrate).toHaveBeenCalledTimes(1);
  await click('Start rest timer'); await jump(epoch + 70_000);
  expect(vibrate.mock.calls.filter(call => call[0] === 200)).toHaveLength(2);
  await act(async () => root.render(null));
  await act(async () => root.render(<WorkoutRestTimer />));
  expect(checkbox('Vibrate on completion').checked).toBe(false);
  expect(vibrate.mock.calls.filter(call => call[0] === 200)).toHaveLength(2);
  vi.unstubAllGlobals();
});
it('reports a denied vibration request honestly', async () => {
  const vibrate = vi.fn<(duration: number) => boolean>(() => false); vi.stubGlobal('navigator', Object.assign(Object.create(navigator), { vibrate }));
  await act(async () => checkbox('Vibrate on completion').click());
  await duration(30); await click('Start rest timer'); await jump(epoch + 30_000);
  expect(container.textContent).toContain('Vibration was blocked');
  vi.unstubAllGlobals();
});

function mockAudio(resume = vi.fn(async () => {})) {
  const oscillator = { frequency: { value: 0 }, connect: vi.fn(), disconnect: vi.fn(), start: vi.fn(), stop: vi.fn(), onended: null as (() => void) | null };
  const gain = { gain: { value: 0 }, connect: vi.fn(), disconnect: vi.fn() };
  const context = { state: 'running', currentTime: 10, destination: {}, resume,
    close: vi.fn(async () => {}), createOscillator: vi.fn(() => oscillator), createGain: vi.fn(() => gain) };
  vi.stubGlobal('AudioContext', class { constructor() { return context; } });
  return { context, oscillator, gain };
}
it('unlocks sound on opt-in and emits a single short tone only at each running completion', async () => {
  const { context, oscillator, gain } = mockAudio();
  await act(async () => checkbox('Sound on completion').click());
  expect(context.resume).toHaveBeenCalledTimes(1); expect(oscillator.start).not.toHaveBeenCalled();
  await duration(30); await click('Start rest timer'); await click('Pause timer'); await click('Resume timer');
  expect(oscillator.start).not.toHaveBeenCalled();
  await jump(epoch + 30_000); expect(oscillator.start).toHaveBeenCalledTimes(1);
  expect(oscillator.stop).toHaveBeenCalledWith(10.2);
  oscillator.onended!(); expect(oscillator.disconnect).toHaveBeenCalledTimes(1); expect(gain.disconnect).toHaveBeenCalledTimes(1);
  await jump(epoch + 60_000); await click('Reset timer'); expect(oscillator.start).toHaveBeenCalledTimes(1);
  await act(async () => checkbox('Sound on completion').click()); expect(context.close).toHaveBeenCalledTimes(1);
});
it('reports denied audio unlock and releases its context', async () => {
  const { context, oscillator } = mockAudio(vi.fn(async () => { throw new Error('Denied'); }));
  await act(async () => checkbox('Sound on completion').click());
  expect(checkbox('Sound on completion').checked).toBe(false);
  expect(container.textContent).toContain('Sound was blocked'); expect(context.close).toHaveBeenCalledTimes(1);
  await duration(30); await click('Start rest timer'); await jump(epoch + 30_000);
  expect(oscillator.start).not.toHaveBeenCalled();
});
it('closes pending audio unlock on unmount without alerting a stale workout', async () => {
  let finish!: () => void;
  const pending = new Promise<void>(resolve => { finish = resolve; });
  const { context, oscillator } = mockAudio(vi.fn(() => pending));
  await act(async () => checkbox('Sound on completion').click());
  await click('Start rest timer'); await act(async () => root.render(null));
  expect(context.close).toHaveBeenCalledTimes(1); expect(vi.getTimerCount()).toBe(0);
  await act(async () => { finish(); await pending; vi.advanceTimersByTime(90_000); });
  expect(oscillator.start).not.toHaveBeenCalled();
});
it('does not alert when pause observes an already expired deadline', async () => {
  const { oscillator } = mockAudio();
  await act(async () => checkbox('Sound on completion').click());
  await duration(30); await click('Start rest timer');
  vi.setSystemTime(epoch + 31_000); await click('Pause timer');
  expect(oscillator.start).not.toHaveBeenCalled();
});

it('adjusts the current deadline with fractional elapsed time and preserves pause and reset', async () => {
  expect(button('+15 seconds')?.disabled).toBe(true);
  await duration(30); await click('Start rest timer');
  vi.setSystemTime(epoch + 450); await click('+15 seconds');
  expect(remaining()).toBe('0:45');
  await jump(epoch + 1_100); expect(remaining()).toBe('0:44');
  await click('-15 seconds'); expect(remaining()).toBe('0:29');
  await click('Pause timer'); expect(button('+15 seconds')?.disabled).toBe(true);
  await jump(epoch + 61_100); await click('Resume timer');
  await jump(epoch + 90_000); expect(remaining()).toBe('0:00');
  await click('Reset timer'); expect(remaining()).toBe('0:30');
});
it('completes a shortened rest once with opted-in alerts and cannot extend an unseen expired rest', async () => {
  const { oscillator } = mockAudio();
  await act(async () => checkbox('Sound on completion').click());
  await duration(30); await click('Start rest timer');
  await jump(epoch + 20_000); await click('-15 seconds');
  expect(remaining()).toBe('0:00'); expect(oscillator.start).toHaveBeenCalledTimes(1);
  expect(button('+15 seconds')?.disabled).toBe(true);
  await click('Start rest timer');
  vi.setSystemTime(epoch + 60_000); await click('+15 seconds');
  expect(remaining()).toBe('0:00'); expect(oscillator.start).toHaveBeenCalledTimes(2);
  await jump(epoch + 80_000); expect(oscillator.start).toHaveBeenCalledTimes(2);
});
it('starts custom minutes and seconds explicitly, keeps presets and resets custom choice on remount', async () => {
  await custom('2', '13'); expect(remaining()).toBe('2:13'); expect(vi.getTimerCount()).toBe(0);
  await click('Start rest timer'); await jump(epoch + 1_000); expect(remaining()).toBe('2:12');
  await click('Reset timer'); expect(remaining()).toBe('2:13');
  await duration(60); expect(remaining()).toBe('1:00');
  await act(async () => root.render(null)); await act(async () => root.render(<WorkoutRestTimer />));
  expect(remaining()).toBe('1:30');
});
it.each([['', '1'], ['1', ''], ['0', '0'], ['-1', '0'], ['0', '60'], ['60', '1'], ['1.5', '0'], ['61', '0']])(
  'rejects invalid custom duration %s:%s without starting', async (minutes, seconds) => {
    await custom(minutes, seconds);
    expect(button('Start rest timer')?.disabled).toBe(true);
    expect(remaining()).toBe('--:--');
    expect(container.querySelector('[role=alert]')?.textContent).toContain('1 second to 60 minutes');
    expect(vi.getTimerCount()).toBe(0);
  },
);
it('supports one-second custom rests and caps extensions at sixty minutes', async () => {
  await custom('0', '1'); await click('Start rest timer');
  await jump(epoch + 1_000); expect(remaining()).toBe('0:00');
  await custom('60', '0'); await click('Start rest timer'); await click('+15 seconds');
  expect(remaining()).toBe('60:00');
  await jump(epoch + 2_000); expect(remaining()).toBe('59:59');
});

it('keeps each main button label in one piece so the button flex gap cannot split it', async () => {
  // .btn is an inline-flex row with a gap; two children would render "Pause  timer".
  for (const [name, next] of [['Start rest timer', 'Pause timer'], ['Pause timer', 'Resume timer'], ['Resume timer', 'Pause timer']]) {
    const element = button(name);
    expect(element, `Missing button: ${name}`).toBeTruthy();
    expect(element!.childNodes).toHaveLength(1);
    await click(name);
    expect(button(next)).toBeTruthy();
  }
});

// A screen reader announces a status region when its text changes, not when the region is inserted with its text.
it('says sound and vibration problems in regions already on the panel, and again for the next attempt', async () => {
  const regions = () => [...container.querySelectorAll('section > p[role="status"]')];
  expect(regions().map(region => region.textContent)).toEqual(['', '']);
  const [sound, vibration] = regions();
  expect(sound.className).toBe('sr-only');
  for (const [label, region, text] of [['Sound on completion', sound, 'Sound is unavailable in this browser.'],
    ['Vibrate on completion', vibration, 'Vibration is unavailable in this browser.']] as const) {
    await act(async () => checkbox(label).click());
    expect(regions()).toEqual([sound, vibration]);
    expect(region.textContent).toBe(text);
    expect(region.className).toBe('mt-2 text-xs text-slate-400');
    // The checkbox turned itself off again, so the next tap is a new attempt that fails the same way.
    await act(async () => checkbox(label).click());
    expect(region.textContent).toBe('');
    await act(async () => vi.advanceTimersByTime(REPEAT_GAP_MS));
    expect(regions()).toEqual([sound, vibration]);
    expect(region.textContent).toBe(text);
  }
});
