import { act, StrictMode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { WorkoutRestTimer } from './WorkoutRestTimer';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
// jsdom has no layout or ResizeObserver; this one reports when the test says the panel resized.
const observers = new Set<ControlledResizeObserver>();
class ControlledResizeObserver implements ResizeObserver {
  observed = new Set<Element>();
  constructor(private callback: ResizeObserverCallback) { observers.add(this); }
  observe(target: Element) { this.observed.add(target); }
  unobserve(target: Element) { this.observed.delete(target); }
  disconnect() { observers.delete(this); this.observed.clear(); }
  notify() { this.callback([], this); }
}
let root: Root;
let container: HTMLDivElement;
beforeEach(() => {
  vi.stubGlobal('ResizeObserver', ControlledResizeObserver);
  container = document.createElement('div'); document.body.append(container);
  root = createRoot(container);
});
afterEach(async () => {
  await act(async () => root.unmount());
  document.body.replaceChildren(); document.documentElement.removeAttribute('style');
  observers.clear(); vi.unstubAllGlobals();
});
const height = () => document.documentElement.style.getPropertyValue('--docked-rest-height');
function resize(px: number) {
  const panel = container.querySelector<HTMLElement>('section')!;
  Object.defineProperty(panel, 'offsetHeight', { configurable: true, value: px });
  for (const observer of observers) if (observer.observed.has(panel)) act(() => observer.notify());
}

it('tells the page how much of the screen the docked panel covers, so keyboard focus scrolls above it', async () => {
  await act(async () => root.render(<StrictMode><WorkoutRestTimer docked /></StrictMode>));
  resize(97);
  expect(height()).toBe('97px');
  // Opening the timer controls makes the docked panel taller.
  resize(412);
  expect(height()).toBe('412px');
});

it('withdraws the height when the panel stops being docked or closes', async () => {
  await act(async () => root.render(<StrictMode><WorkoutRestTimer docked /></StrictMode>));
  resize(97);
  await act(async () => root.render(<StrictMode><WorkoutRestTimer docked={false} /></StrictMode>));
  expect(height()).toBe('');
  expect(observers.size).toBe(0);
  await act(async () => root.render(<StrictMode><WorkoutRestTimer docked /></StrictMode>));
  resize(97);
  expect(height()).toBe('97px');
  await act(async () => root.unmount());
  expect(height()).toBe('');
  expect(observers.size).toBe(0);
  root = createRoot(container);
});

it('leaves the page alone while the panel is shown in the page flow', async () => {
  await act(async () => root.render(<StrictMode><WorkoutRestTimer /></StrictMode>));
  expect(observers.size).toBe(0);
  expect(height()).toBe('');
});
