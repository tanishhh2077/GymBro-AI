// @vitest-environment node
// The page packs the body its own way, so these compare it with the approved one and look at every grip.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { openFigure, type FigureHead } from '../../src/body3d/figureFile';
import { inMetres, pointsMissingFrom } from '../../src/body3d/testSameBody';
import { bodyFile, liftFile, openPacked, rigFile, type BodyHead, type LiftHead, type LiftName, type RigHead } from './files';
import { bendLift, growBody, readRig } from './unpack';

const LIFTS: LiftName[] = ['squat', 'bench', 'deadlift'];
/** A matching point lies this close, in metres: the page's skin is finer, and its hands were fitted to the approved ones. */
const REACH = .006;
/** The bar's radius, as drawn in iron.ts. */
const BAR = .014;
const bytesOf = (path: string) => new Uint8Array(readFileSync(path)).buffer;
const read = <Head extends { n: number; size: number }>(name: string) => openPacked<Head>(bytesOf(`site/public/figures/${name}`));

describe.each(['male', 'female'] as const)('the %s figure on the page', async figure => {
  const approved = await openFigure<FigureHead>(bytesOf(`public/models/body/${figure}.body`));
  const opened = await read<BodyHead>(bodyFile(figure)), body = growBody(opened.head, opened.bytes);
  const packed = await read<RigHead>(rigFile(figure)), rig = readRig(packed.head, packed.bytes, body.guess);
  const lifts = Object.fromEntries(await Promise.all(LIFTS.map(async name => {
    const { head, bytes } = await read<LiftHead>(liftFile(figure, name));
    return [name, { head, poses: bendLift(head, bytes, body, rig).places.map(places => inMetres(places, head.lo, head.hi)) }];
  }))) as Record<LiftName, { head: LiftHead; poses: Float64Array[] }>;
  /** The points that mostly follow joints whose names match. */
  const pointsOf = (joints: RegExp) => Array.from({ length: opened.head.n }, (_, i) => i).filter(i => {
    let share = 0;
    for (let k = rig.from[i]; k < rig.from[i + 1]; k++) if (joints.test(opened.head.names[rig.joint[k]])) share += rig.share[k];
    return share > 200;
  });

  it('is the approved body, hands included, standing and in the squat', () => {
    const { head, arrays } = approved, { squat } = head;
    expect(pointsMissingFrom(inMetres(body.places, opened.head.lo, opened.head.hi), inMetres(arrays.p1, head.lo, head.hi), REACH)).toBe(0);
    lifts.squat.poses.forEach((pose, k) =>
      expect(pointsMissingFrom(pose, inMetres(arrays[`sp${k}`], squat.lo, squat.hi), REACH), `squat pose ${k}`).toBe(0));
  });

  it('closes both hands round the bar in every lift', () => {
    const fingers = pointsOf(/^Fingers_Distal/);
    for (const name of LIFTS) lifts[name].poses.forEach((pose, k) => {
      const [y, z] = lifts[name].head.bar[k], away = fingers.map(i => Math.hypot(pose[i * 3 + 1] - y, pose[i * 3 + 2] - z)).sort((a, b) => a - b);
      expect(away[Math.floor(away.length * .9)], `${name} pose ${k}`).toBeLessThan(.055);
    });
  });

  it('keeps the bar in front of the legs through the whole deadlift', () => {
    const { head, poses } = lifts.deadlift, legs = pointsOf(/^(Thigh|Shin|Foot)/);
    for (let step = 0; step <= (head.k - 1) * 2; step++) {
      const a = Math.floor(step / 2), b = Math.ceil(step / 2), mid = (p: ArrayLike<number>, q: ArrayLike<number>, i: number) => (p[i] + q[i]) / 2;
      const y = mid(head.bar[a], head.bar[b], 0), z = mid(head.bar[a], head.bar[b], 1);
      const inside = legs.filter(i => Math.hypot(mid(poses[a], poses[b], i * 3 + 1) - y, mid(poses[a], poses[b], i * 3 + 2) - z) < BAR);
      expect(inside, `step ${step}`).toHaveLength(0);
    }
  });
});
