// @vitest-environment node
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { openFigure, type FigureHead, type LiftHead } from './figureFile';
import { inMetres } from './testSameBody';

const bytesOf = (name: string) => new Uint8Array(readFileSync(`public/models/body/${name}.body`)).buffer;
/** The bar's radius, as drawn in gym.ts. */
const BAR = .014;

describe.each(['male', 'female'] as const)('the %s figure', async figure => {
  const body = await openFigure<FigureHead>(bytesOf(figure)), { head, arrays } = body;
  const standing = inMetres(arrays.p1, head.lo, head.hi), closed = inMetres(arrays.sp0, head.squat.lo, head.squat.hi);
  const joint = (name: string) => head.j1[head.names.indexOf(name)];
  const points = Array.from({ length: head.points }, (_, i) => i);
  /** Each closed hand: in the squat they hold the bar well clear of the body. */
  const [height, depth] = head.squat.bar[0], grip = head.squat.joints[0];
  const hands = (['L', 'R'] as const).map(side => { const [x] = grip[head.names.indexOf(`Hand_${side}`)];
    return points.filter(i => Math.abs(closed[i * 3] - x) < .07 && Math.hypot(closed[i * 3 + 1] - height, closed[i * 3 + 2] - depth) < .05); });
  const legs = points.filter(i => standing[i * 3 + 1] < joint('Thigh_L')[1] - .1 && !hands.some(hand => hand.includes(i)));

  describe.each(['bench', 'deadlift'] as const)('in the %s', async name => {
    const lift = await openFigure<LiftHead>(bytesOf(`${figure}-${name}`)), { poses, lo, hi, bar } = lift.head.lift;
    const places = Array.from({ length: poses }, (_, k) => inMetres(lift.arrays[`p${k}`], lo, hi));
    const apart = (p: ArrayLike<number>, a: number, b: number) => Math.hypot(p[a * 3] - p[b * 3], p[a * 3 + 1] - p[b * 3 + 1], p[a * 3 + 2] - p[b * 3 + 2]);

    it('has the same points, and keeps the approved hands from the squat', () => {
      expect(lift.head.points).toBe(head.points);
      for (const hand of hands) {
        expect(hand.length).toBeGreaterThan(300);
        for (const pose of places) {
          // Distances inside a hand do not change when it is only moved and turned.
          const bent = hand.map((i, k) => Math.abs(apart(pose, i, hand[(k * 7 + 31) % hand.length]) - apart(closed, i, hand[(k * 7 + 31) % hand.length])));
          expect(Math.max(...bent)).toBeLessThan(.002);
        }
      }
    });
    it('closes both hands round the bar', () => {
      for (const hand of hands) places.forEach((pose, k) => {
        const away = hand.map(i => Math.hypot(pose[i * 3 + 1] - bar[k][0], pose[i * 3 + 2] - bar[k][1])).sort((a, b) => a - b);
        expect(away[Math.floor(away.length * .9)], `pose ${k}`).toBeLessThan(.05);
      });
    });
    it('starts at the top, ends at the bottom, and keeps the bar out of the legs', () => {
      bar.slice(1).forEach(([height], k) => expect(height).toBeLessThan(bar[k][0]));
      for (let step = 0; step <= (poses - 1) * 2; step++) {
        const a = Math.floor(step / 2), b = Math.ceil(step / 2), mid = (p: ArrayLike<number>, q: ArrayLike<number>, i: number) => (p[i] + q[i]) / 2;
        const y = mid(bar[a], bar[b], 0), z = mid(bar[a], bar[b], 1);
        expect(legs.filter(i => Math.hypot(mid(places[a], places[b], i * 3 + 1) - y, mid(places[a], places[b], i * 3 + 2) - z) < BAR), `step ${step}`).toHaveLength(0);
      }
    });
  });
});
