import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { PoseResult } from '@/types';
import type { RepFindings } from '@/core/repFindings';
import { labelInNameMismatches } from '@/testNames';
import { FormCheck } from './FormCheck';
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
// The rule has its own tests; here each of its answers is shown.
const answer = vi.hoisted(() => ({ value: null as unknown }));
vi.mock('@/core/repFindings', async original => ({ ...await original<object>(), findSquatReps: () => answer.value }));

let root: Root; let container: HTMLDivElement;
const seek = vi.fn();
const reps = Array.from({ length: 8 }, (_, i) => ({ start: i * 2, bottom: i * 2 + 1, end: i * 2 + 2 }));
const counted = (over: Partial<Extract<RepFindings, { status: 'counted' }>> = {}): RepFindings =>
  ({ status: 'counted', version: 'squat-rep-findings-v5', side: 'left', reps, movementLeftOut: false, standouts: [], ...over });
function show(findings: RepFindings, over: { findingsOn?: boolean } = {}) { answer.value = findings; act(() => root.render(<FormCheck pose={{ frames: [] } as unknown as PoseResult} figure="male" playing={false} time={5} getTime={() => 5} onSeek={seek} {...over} />)); }
beforeEach(() => { seek.mockClear(); container = document.createElement('div'); document.body.append(container); root = createRoot(container); });
afterEach(() => { act(() => root.unmount()); container.remove(); });

it('shows the count and seeks to the bottom of the chosen rep', () => {
  show(counted());
  expect(container.querySelector('h3')?.textContent).toBe('No rep clearly stood out');
  expect(container.textContent).not.toContain('too low');
  const buttons = [...container.querySelectorAll('button')];
  expect(buttons).toHaveLength(8);
  act(() => buttons[2].click());
  expect(seek.mock.calls).toEqual([[5]]);
  expect(labelInNameMismatches(container)).toEqual([]);
});
it('says when movement around the set is left out', () => {
  show(counted({ movementLeftOut: true }));
  expect(container.textContent).toContain('If it was a rep, the total is too low.');
});
it('gives no number at all when it refuses', () => {
  show({ status: 'not-counted', version: 'squat-rep-findings-v5', reason: 'legs-hidden' });
  expect(container.querySelector('h3')?.textContent).toBe('Couldn\u2019t replay this one');
  expect(container.textContent).not.toMatch(/\d/);
  expect(container.querySelectorAll('button')).toHaveLength(0);
});
it('names the rep that stood out, and marks its button', () => {
  show(counted({ standouts: [{ rep: 6, direction: 'shallower' }] }));
  expect(container.querySelector('h3')?.textContent).toBe('Rep 6 was higher');
  expect(container.querySelectorAll('button')[5].textContent).toBe('6 higher');
  show(counted({ standouts: [{ rep: 2, direction: 'deeper' }, { rep: 6, direction: 'shallower' }, { rep: 7, direction: 'shallower' }] }));
  expect(container.querySelector('h3')?.textContent).toBe('Reps 6 and 7 were higher. Rep 2 was deeper.');
  expect(labelInNameMismatches(container)).toEqual([]);
});
it('does not call a set even when its depths were not compared', () => {
  show(counted({ standouts: null }));
  expect(container.querySelector('h3')?.textContent).toBe('8 reps. Their depth couldn\u2019t be compared.');
  show(counted({ reps: reps.slice(0, 3), standouts: null }));
  expect(container.querySelector('h3')?.textContent).toBe('3 reps');
});
it('marks the rep the video is at', () => {
  show(counted());
  expect([...container.querySelectorAll('button')].findIndex(b => b.hasAttribute('aria-current'))).toBe(2);
});
it('shows no count or takeaway where they are switched off', () => {
  show(counted({ standouts: [{ rep: 6, direction: 'shallower' }] }), { findingsOn: false });
  expect(container.querySelectorAll('button, h3')).toHaveLength(0);
  expect(container.textContent).not.toMatch(/\d/);
});
