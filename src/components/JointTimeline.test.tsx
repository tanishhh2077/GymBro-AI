import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { beforeEach, afterEach, expect, it, vi } from 'vitest';
import type { PoseResult } from '@/types';
import { labelInNameMismatches } from '@/testNames';
import { JointTimeline } from './JointTimeline';
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
let root: Root; let container: HTMLDivElement;
const seek = vi.fn();
function pose(): PoseResult {
  const landmarks = Array.from({ length: 33 }, () => ({ x: .5, y: .5, z: 0, visibility: .9 }));
  for (const [i, x, y] of [[11, .5, .2], [13, .5, .4], [15, .6, .4], [23, .5, .5], [25, .5, .7], [27, .5, .9], [31, .6, .9]]) landmarks[i] = { x, y, z: 0, visibility: .9 };
  return { width: 1000, height: 500, fps: 30, duration: 1, delegate: 'CPU', coverage: { totalFrames: 3, framesWithPose: 2, detectionRate: 2/3, meanVisibility: .9 },
    frames: [0, .03, .4].map((time, index) => ({ index, time, landmarks: index === 1 ? null : landmarks, worldLandmarks: null })) };
}
const button = (text: string) => [...container.querySelectorAll<HTMLButtonElement>('button')].find(item => item.textContent === text)!;
function render(p = pose(), joint: 'elbow' | 'knee' = 'elbow', time = 0) { act(() => root.render(<JointTimeline pose={p} joint={joint} time={time} onSeek={seek} />)); }
beforeEach(() => { seek.mockClear(); container = document.createElement('div'); document.body.append(container); root = createRoot(container); });
afterEach(() => { act(() => root.unmount()); container.remove(); });
it('switches the selected joint and retains original evidence times', () => {
  const p = pose(); render(p);
  expect(container.querySelector('[aria-label="Left elbow angle"]')?.textContent).toBe('90\u00b0');
  render(p, 'knee');
  expect(container.querySelector('[aria-label="Left knee angle"]')?.textContent).toBe('180\u00b0');
  expect(container.querySelector('[aria-label="Left elbow angle"]')).toBeNull();
  act(() => button('Next sample').click());
  expect(seek.mock.calls).toEqual([[.4]]);
  expect(container.textContent).toContain('not anatomical range of motion');
  expect(container.textContent).toContain('camera position');
  expect(container.textContent).toContain('unvalidated');
});
// Voice control finds a button by the words on it, so each name holds the words the button shows.
it('names the sample and extreme buttons with their visible words', () => {
  render();
  expect(labelInNameMismatches(container)).toEqual([]);
});
it('keeps raw points and gaps and does not hold nearby values over missingness', () => {
  render(pose(), 'knee', .03);
  expect(container.querySelector('[aria-label="Left knee angle"]')?.textContent).toBe('Unavailable');
  expect(container.textContent).toContain('No pose in this observation');
  expect(container.querySelectorAll('polyline')).toHaveLength(0);
  expect(container.querySelectorAll('[data-lone-sample]')).toHaveLength(2);
});
// The chart stretches its 580 x 104 drawing to the phone's width without keeping
// its shape. Chromium at 390 px drew a lone sample's 2.5 radius circle as a
// 2.4 x 6 px sliver and steep lines under 1 px wide, so strokes keep a fixed width
// and a lone sample is a round-capped dot rather than a circle that stretches.
it('draws lines, lone samples and the position marker at a fixed width however the chart stretches', () => {
  const p = pose(); p.frames.push({ index: 3, time: .43, landmarks: p.frames[0].landmarks, worldLandmarks: null });
  render(p, 'elbow', .2);
  const svg = container.querySelector('svg')!;
  expect(svg.getAttribute('preserveAspectRatio')).toBe('none');
  expect(svg.querySelectorAll('circle')).toHaveLength(0);
  const dot = svg.querySelector('[data-lone-sample]')!;
  expect([dot.getAttribute('x1'), dot.getAttribute('y1')]).toEqual([dot.getAttribute('x2'), dot.getAttribute('y2')]);
  expect(dot.getAttribute('stroke-linecap')).toBe('round');
  const marks = [...svg.querySelectorAll('line, polyline')];
  expect(marks.length).toBe(6);
  for (const mark of marks) expect(mark.getAttribute('vector-effect')).toBe('non-scaling-stroke');
});
it('handles no pose and malformed dimensions without breaking playback', () => {
  const p = pose(); p.frames.forEach(f => { f.landmarks = null; }); render(p, 'knee');
  expect(container.textContent).toContain('No measurable knee observations');
  expect(button('Next sample').disabled).toBe(true);
  render({ ...p, width: 0 });
  expect(container.textContent).toContain('Angle data unavailable');
});

function chart(left = 100, width = 580) {
  const svg = container.querySelector('svg')!;
  Object.defineProperty(svg, 'getBoundingClientRect', { configurable: true, value: () => ({ left, width }) });
  return svg;
}
const tap = (svg: SVGSVGElement, clientX: number) => act(() => { svg.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX })); });

it('maps chart taps to bounded media time using the displayed chart width', () => {
  render(); const svg = chart();
  tap(svg, 390); tap(svg, 90); tap(svg, 700);
  expect(seek.mock.calls).toEqual([[.5], [0], [1]]);
  chart(50, 200); tap(svg, 100);
  expect(seek.mock.calls.at(-1)).toEqual([.25]);
});

it('ignores taps when chart layout has no finite positive width', () => {
  render(); tap(chart(100, 0), 100); tap(chart(100, Number.NaN), 100);
  expect(seek).not.toHaveBeenCalled();
});

it('offers a keyboard position slider and seeks through gaps without inventing angles', () => {
  const p = pose(); render(p, 'knee', .03);
  const slider = container.querySelector<HTMLInputElement>('input[aria-label="Chart video position"]');
  expect(slider).not.toBeNull();
  expect(slider!.value).toBe('0.03');
  expect(container.querySelector('[aria-label="Left knee angle"]')?.textContent).toBe('Unavailable');
  act(() => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(slider, '.7'); slider!.dispatchEvent(new Event('change', { bubbles: true })); });
  expect(seek.mock.calls).toEqual([[.7]]);
  render(p, 'knee', .7);
  expect(container.querySelector<HTMLInputElement>('input[aria-label="Chart video position"]')!.value).toBe('0.7');
});

it('keeps chart seeking available for a valid result with no measurable poses', () => {
  const p = pose(); p.frames.forEach(f => { f.landmarks = null; }); render(p);
  tap(chart(), 245);
  expect(seek.mock.calls).toEqual([[.25]]);
  expect(container.querySelectorAll('polyline, circle, [data-lone-sample]')).toHaveLength(0);
  render({ ...p, width: 0 });
  expect(container.querySelector('input[aria-label="Chart video position"]')).toBeNull();
});
