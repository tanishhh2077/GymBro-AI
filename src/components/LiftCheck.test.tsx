import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { Lift, LiftFindings, LiftNotCountedReason } from '@/core/liftFindings';
import { labelInNameMismatches } from '@/testNames';
import { LiftCheck } from './LiftCheck';
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let root: Root; let container: HTMLDivElement;
const seek = vi.fn();
const reps = Array.from({ length: 5 }, (_, i) => ({ start: i * 3, bottom: i * 3 + 1, end: i * 3 + 3 }));
type Counted = Extract<LiftFindings, { status: 'counted' }>;
const counted = (lift: Lift, over: Partial<Counted> = {}): LiftFindings =>
  ({ status: 'counted', version: 'lift-findings-v1', lift, side: 'left', reps, movementLeftOut: false, stoodUpAgain: false, takeaways: [], trace: { seconds: [], depth: [], rest: 0 }, ...over });
const show = (findings: LiftFindings) => act(() => root.render(<LiftCheck findings={findings} time={4} onSeek={seek} />));
const heading = () => container.querySelector('h3')?.textContent;
beforeEach(() => { seek.mockClear(); container = document.createElement('div'); document.body.append(container); root = createRoot(container); });
afterEach(() => { act(() => root.unmount()); container.remove(); });

it('shows the count, where the video is, and goes to a rep', () => {
  show(counted('deadlift'));
  expect(heading()).toBe('5 reps');
  const buttons = [...container.querySelectorAll('button')];
  expect(buttons).toHaveLength(5);
  expect(buttons.findIndex(b => b.hasAttribute('aria-current'))).toBe(1);
  act(() => buttons[2].click());
  expect(seek.mock.calls).toEqual([[7]]);
  show(counted('deadlift', { reps: reps.slice(0, 1) }));
  expect(heading()).toBe('1 rep');
});
it('names a slower rep with both times, and marks its button', () => {
  show(counted('bench-press', { takeaways: [{ kind: 'slower', rep: 5, seconds: 2.13, usual: .98 }] }));
  expect(heading()).toBe('Rep 5 was slower');
  expect(container.textContent).toContain('The middle of the press took 2.1 s. Your other reps in this set of 5 took about 1.0 s.');
  expect(container.querySelectorAll('button')[4].textContent).toBe('5 slower');
  expect(labelInNameMismatches(container)).toEqual([]);
});
it('names reps that stopped lower in words that fit the lift', () => {
  show(counted('deadlift', { takeaways: [{ kind: 'short', rep: 3 }] }));
  expect(heading()).toBe('Rep 3 stopped lower');
  expect(container.textContent).toContain('You didn\u2019t come up as tall as in your other reps');
  show(counted('bench-press', { takeaways: [{ kind: 'short', rep: 2 }, { kind: 'short', rep: 5 }] }));
  expect(heading()).toBe('Reps 2 and 5 stopped lower');
  expect(container.textContent).toContain('Your arm stayed more bent at the top');
  expect(labelInNameMismatches(container)).toEqual([]);
});
it('says what it could not decide instead of adding it to the total', () => {
  show(counted('deadlift', { stoodUpAgain: true, movementLeftOut: true }));
  expect(heading()).toBe('5 reps');
  expect(container.textContent).toContain('If it was, that makes 6.');
  expect(container.textContent).toContain('the total is too low');
});
it.each(['deadlift', 'bench-press'] as const)('says without a tap that a %s is a test, and what the camera misses after one', lift => {
  show(counted(lift));
  expect([...container.querySelectorAll('p')].some(p => p.textContent?.includes('This is a test and can be wrong') && !p.closest('details'))).toBe(true);
  expect(container.querySelector('details')?.textContent).toContain('One camera can\u2019t see');
});
it('says which counting mistakes the camera can make', () => {
  show(counted('deadlift'));
  expect(container.querySelector('details')?.textContent).toContain('Standing up without the weight between reps counts too');
  show(counted('bench-press'));
  expect(container.querySelector('details')?.textContent).toContain('One that barely comes down can be missed.');
});
it.each(['deadlift', 'bench-press'] as const)('gives no number for a %s it refuses, and always says why', lift => {
  const reasons: LiftNotCountedReason[] = ['body-hidden', 'not-lying', 'not-standing', 'tracking-gap', 'no-full-reps', 'bar-unknown', 'unclear-reps', 'signals-disagree', 'invalid-pose'];
  for (const reason of reasons) {
    show({ status: 'not-counted', version: 'lift-findings-v1', lift, reason });
    expect(heading()).toBe('Couldn\u2019t replay this one');
    expect(container.querySelector('p')!.textContent!.length).toBeGreaterThan(40);
    expect(container.textContent).not.toMatch(/\d/);
    expect(container.querySelector('button')).toBeNull();
  }
});
it('never tells anyone to bench without their spotter', () => {
  show({ status: 'not-counted', version: 'lift-findings-v1', lift: 'bench-press', reason: 'not-lying' });
  expect(container.textContent).toContain('Keep your spotter.');
});
