import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { beforeEach, afterEach, expect, it, vi } from 'vitest';
import type { PoseResult } from '@/types';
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
function render(p = pose(), joint: 'elbow' | 'knee' = 'elbow', time = 0) { act(() => root.render(<JointTimeline pose={p} joint={joint} time={time} onSeek={seek} />)); }
beforeEach(() => { seek.mockClear(); container = document.createElement('div'); document.body.append(container); root = createRoot(container); });
afterEach(() => { act(() => root.unmount()); container.remove(); });
it('switches the selected joint and retains original evidence times', () => {
  const p = pose(); render(p);
  expect(container.querySelector('[aria-label="Left elbow angle"]')?.textContent).toBe('90\u00b0');
  render(p, 'knee');
  expect(container.querySelector('[aria-label="Left knee angle"]')?.textContent).toBe('180\u00b0');
  expect(container.querySelector('[aria-label="Left elbow angle"]')).toBeNull();
  act(() => container.querySelector<HTMLButtonElement>('[aria-label="Next angle sample"]')!.click());
  expect(seek.mock.calls).toEqual([[.4]]);
  expect(container.textContent).toContain('not anatomical range of motion');
  expect(container.textContent).toContain('camera position');
  expect(container.textContent).toContain('unvalidated');
});
it('keeps raw points and gaps and does not hold nearby values over missingness', () => {
  render(pose(), 'knee', .03);
  expect(container.querySelector('[aria-label="Left knee angle"]')?.textContent).toBe('Unavailable');
  expect(container.textContent).toContain('No pose in this observation');
  expect(container.querySelectorAll('polyline')).toHaveLength(0);
  expect(container.querySelectorAll('circle')).toHaveLength(2);
});
it('handles no pose and malformed dimensions without breaking playback', () => {
  const p = pose(); p.frames.forEach(f => { f.landmarks = null; }); render(p, 'knee');
  expect(container.textContent).toContain('No measurable knee observations');
  expect(container.querySelector<HTMLButtonElement>('[aria-label="Next angle sample"]')!.disabled).toBe(true);
  render({ ...p, width: 0 });
  expect(container.textContent).toContain('Angle data unavailable');
});
