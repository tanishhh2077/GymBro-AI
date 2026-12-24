import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { SquatStage } from './SquatStage';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root, host: HTMLDivElement;
let frames: Map<number, FrameRequestCallback>;
beforeEach(async () => {
  let id = 0;
  frames = new Map();
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => { frames.set(++id, callback); return id; });
  vi.stubGlobal('cancelAnimationFrame', (handle: number) => { frames.delete(handle); });
  host = document.createElement('div'); document.body.append(host); root = createRoot(host);
  await act(async () => root.render(<SquatStage />));
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.unstubAllGlobals(); });
const slider = () => host.querySelector('input')!;
const play = () => host.querySelector('button')!;
async function frame(now: number) {
  const [id, callback] = [...frames][0];
  frames.delete(id);
  await act(async () => callback(now));
}
async function drag(value: string) {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(slider(), value);
  await act(async () => slider().dispatchEvent(new Event('input', { bubbles: true })));
}

it('stays still until asked, then plays the rep to its end once', async () => {
  expect(frames.size).toBe(0);
  await act(async () => play().click());
  await frame(0);
  await frame(1000);
  expect(Number(slider().value)).toBeGreaterThan(.4);
  await frame(10_000);
  expect(slider().value).toBe('1');
  expect(frames.size).toBe(0);
  expect(play().disabled).toBe(false);
});

it('gives a dragged position to the figure and stops playback', async () => {
  await act(async () => play().click());
  await drag('0.5');
  expect(frames.size).toBe(0);
  expect(slider().getAttribute('aria-valuetext')).toBe('Knee angle 58 degrees');
  await drag('0');
  expect(host.textContent).toContain('168°');
});

it('releases its animation frame when the page closes mid-rep', async () => {
  await act(async () => play().click());
  expect(frames.size).toBe(1);
  await act(async () => root.render(null));
  expect(frames.size).toBe(0);
});
