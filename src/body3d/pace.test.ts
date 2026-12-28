import { afterEach, expect, it, vi } from 'vitest';
import { beatFrom, Pace, screenBeat } from './pace';

afterEach(() => vi.unstubAllGlobals());
const play = (pace: Pace, gap: number, seconds: number) => { for (let t = 0; t < seconds * 1000; t += gap) pace.add(gap); };

it('keeps full quality on a phone that holds its screen to 30, and steps down on one that is slow', () => {
  const held = new Pace(); held.begin(beatFrom([33, 34, 33, 120, 33, 33, 34]));
  play(held, 1000 / 30, 20);
  expect([held.lighter, held.ease]).toEqual([false, 1]);
  const slow = new Pace(); slow.begin(beatFrom([16, 17, 17, 90, 16]));
  play(slow, 1000 / 30, 1);
  expect([slow.lighter, slow.ease]).toEqual([true, 1]);
  play(slow, 1000 / 30, 20);
  expect(slow.ease).toBe(.7);
  slow.begin(1000 / 60);
  expect([slow.lighter, slow.ease]).toEqual([false, 1]);
});

it('ignores pauses and a single late picture', () => {
  const pace = new Pace();
  for (let i = 0; i < 20; i++) { pace.add(5000); play(pace, 1000 / 60, .5); pace.rest(); }
  play(pace, 1000 / 60, 2); pace.add(40); play(pace, 1000 / 60, 2);
  expect(pace.lighter).toBe(false);
});

it('aims for 60 on faster screens', () => expect(beatFrom([8, 8, 9, 8])).toBeCloseTo(1000 / 60));

it('measures the screen, and stops when the figure is closed', async () => {
  let now = 100;
  vi.stubGlobal('requestAnimationFrame', (tick: (t: number) => void) => { queueMicrotask(() => tick(now += 100 / 3)); return 1; });
  expect(await screenBeat(new AbortController().signal)).toBeCloseTo(100 / 3);
  expect(await screenBeat(AbortSignal.abort())).toBeCloseTo(1000 / 60);
});
