import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { PoseResult } from '@/types';
import type { RepFindings } from '@/core/repFindings';
import { labelInNameMismatches } from '@/testNames';
import { SetFindings } from './SetFindings';
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
// The rule has its own tests; here each of its answers is shown.
const answer = vi.hoisted(() => ({ value: null as unknown }));
vi.mock('@/core/repFindings', async original => ({ ...await original<object>(), findSquatReps: () => answer.value }));

let root: Root; let container: HTMLDivElement;
const seek = vi.fn();
const reps = Array.from({ length: 8 }, (_, i) => ({ start: i * 2, bottom: i * 2 + 1, end: i * 2 + 2 }));
const counted = (over: Partial<Extract<RepFindings, { status: 'counted' }>> = {}): RepFindings =>
  ({ status: 'counted', version: 'squat-rep-findings-v5', side: 'left', reps, movementLeftOut: false, standouts: [], ...over });
function show(findings: RepFindings) { answer.value = findings; act(() => root.render(<SetFindings pose={{} as PoseResult} onSeek={seek} />)); }
beforeEach(() => { seek.mockClear(); container = document.createElement('div'); document.body.append(container); root = createRoot(container); });
afterEach(() => { act(() => root.unmount()); container.remove(); });

it('shows the count and seeks to the bottom of the chosen rep', () => {
  show(counted());
  expect(container.querySelector('h3')?.textContent).toBe('8 reps');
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
  expect(container.querySelector('h3')?.textContent).toBe('Couldn\u2019t count this one');
  expect(container.textContent).not.toMatch(/\d/);
  expect(container.querySelectorAll('button')).toHaveLength(0);
});
