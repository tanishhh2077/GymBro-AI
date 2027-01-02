import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { emptyWorkoutData } from '@/core/workouts';
import type { Workout, WorkoutData } from '@/types/workout';
import { FutureYou } from './FutureYou';
import { createMitraStore } from '@/store/mitraStore';
import { bodyText, gapText } from './futureText';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root, host: HTMLDivElement;
const WEEK = 7 * 86_400_000, NOW = new Date(2027, 0, 1, 18).getTime();
const squats = (weeks: number, reps = 5): Workout[] => Array.from({ length: weeks }, (_, i) => { const at = NOW - (weeks - 1 - i) * WEEK - 3_600_000; return { id: `w${i}`, name: 'Leg Day', unit: 'kg', startedAt: at - 1000, finishedAt: at,
  exercises: [{ id: `e${i}`, name: 'Back squat', sets: [{ id: `s${i}`, reps, weight: 100 + i }] }] }; });
beforeEach(() => { vi.spyOn(Date, 'now').mockReturnValue(NOW); host = document.createElement('div'); document.body.append(host); root = createRoot(host); });
afterEach(async () => { await act(async () => root.unmount()); document.body.replaceChildren(); vi.restoreAllMocks(); });
const open = (data: Partial<WorkoutData>) => act(async () => root.render(<FutureYou data={{ ...emptyWorkoutData(), ...data }} mitra={createMitraStore(null, 'guest')} available scope="guest" onShape={() => {}} onClose={() => {}} />));
const press = (name: string) => act(async () => [...document.querySelectorAll('button')].find(item => item.textContent === name)!.click());
const titles = () => [...host.querySelectorAll('.future-pair h2')].map(item => item.textContent);
const ranges = () => [...host.querySelectorAll('.future-pair .sr-only')].map(item => item.textContent!);

it('says what to log when there is too little', async () => {
  await open({ history: squats(2) });
  expect(host.textContent).toContain('three workouts over two weeks'); expect(host.querySelector('.future-pair')).toBeNull();
});
it('sets today’s habit beside the plan, and always gives ranges', async () => {
  await open({ history: squats(12), training: { daysPerWeek: 4 } });
  expect(titles()).toEqual(['If nothing changes', 'If you follow your plan']);
  for (const range of ranges()) expect(range).toMatch(/^[\d.]+ to [\d.]+ kg$/);
  expect(host.textContent).toContain('An estimate from your own log'); expect(host.textContent).toMatch(/About \d+ kg ahead by then/);
  const before = ranges(); await press('Jan 31'); expect(ranges()).not.toEqual(before);
});
it('offers a day more when the plan is already kept, and a break leaves the person behind', async () => {
  await open({ history: squats(12), training: { daysPerWeek: 1 } });
  expect(titles()[1]).toBe('With one more day'); expect(host.textContent).toContain('about as often as you planned');
  await press('Three weeks off'); expect(host.textContent).toMatch(/behind by then|About the same/);
});
it('shows what earlier estimates would have been, and says when there are none yet', async () => {
  await open({ history: squats(12) });
  expect(host.textContent).toMatch(/\d of your last \d results landed inside the range/);
  await open({ history: squats(4) });
  expect(host.textContent).toContain('logged this lift for about six weeks');
});
it('says how much the body differs as a range, and when it hardly does', () => {
  const plain = (...args: Parameters<typeof bodyText>) => bodyText(...args).replace('\u00a0', ' ');
  expect(plain(2, 'chest', 'kg')).toBe('Round the chest, your body is likely 0.5 to 3 cm larger than if nothing changes. A change that small is hard to see.');
  expect(plain(-1, 'thigh', 'kg')).toContain('likely up to 1.5 cm smaller'); expect(plain(2.54, 'chest', 'lb')).toContain('0.25 to 1.5 in larger');
  expect(plain(7, 'chest', 'kg')).not.toContain('hard to see');
  expect(plain(.1, 'thigh', 'kg')).toBe('Your body would look almost the same either way.');
});
it('compares bodies only for people known to be 18 or over', async () => {
  const shown = async (birthYear?: number) => { await open({ history: squats(12), training: { daysPerWeek: 4 }, ...(birthYear ? { about: { birthYear } } : {}) }); return host.textContent!.includes('Round the thigh'); };
  expect([await shown(1995), await shown(2009), await shown(2012), await shown()]).toEqual([true, false, false, false]);
});
it('speaks as the future you, and answers from the log', async () => {
  await open({ history: squats(12), training: { daysPerWeek: 4 } });
  const said = () => host.querySelector('blockquote')!.textContent!;
  expect(said()).toMatch(/^I’m you on December 31, 2027\. My back squat is probably [\d.]+ to [\d.]+ kg for 5 reps\. Yours is about [\d.]+ kg today\.$/);
  await press('How sure are you?'); expect(said()).toContain('an estimate, not a promise'); expect(said()).toMatch(/of your last \d results/);
  await press('Did we ever stop?'); expect(said()).toBe('Not so far. Your longest gap this past year was 7 days. If a longer one comes, just start again.');
  await press('Did we ever stop?'); await press('Three weeks off'); expect(said()).toContain('I took three weeks off');
});
it('says plainly when a choice hardly matters, and what would', () => {
  const at = (middle: number) => ({ low: middle - 10, middle, high: middle + 10 });
  expect(gapText(at(100), at(101), 'kg', at(81))).toBe('About the same as if nothing changes. Stopping for good would probably cost you about 20 kg by then.');
  expect(gapText(at(100), at(100), 'kg', at(100))).toBe('About the same as if nothing changes.'); expect(gapText(at(100), at(106), 'kg', at(81))).toContain('About 6 kg ahead by then.');
});
