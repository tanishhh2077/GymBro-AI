import { describe, expect, it } from 'vitest';
import type { NormalizedLandmark, PoseResult } from '@/types';
import { analysisExercise } from './analysisExercises';
import { detectReps, findSquatReps, supportsRepFindings } from './repFindings';

const FPS = 30;
/** A side-view leg: thigh and shin of equal length folding to `knee` degrees over a planted foot. */
function leg(kneeDegrees: number): Record<23 | 25 | 27, [number, number]> {
  const lean = (180 - kneeDegrees) / 2 * Math.PI / 180, part = .2;
  const ankle: [number, number] = [.5, .9];
  const knee: [number, number] = [ankle[0] - part * Math.sin(lean), ankle[1] - part * Math.cos(lean)];
  return { 27: ankle, 25: knee, 23: [knee[0] + part * Math.sin(lean), knee[1] - part * Math.cos(lean)] };
}
type Edit = (landmarks: NormalizedLandmark[], time: number) => NormalizedLandmark[] | null;
/** One 2 s squat per depth, one second of standing at each end. */
function squats(depths: readonly number[], edit: Edit = l => l, lead = 1, between = 175): PoseResult {
  const duration = lead + depths.length * 2 + 1;
  const frames = Array.from({ length: Math.floor(duration * FPS) }, (_, index) => {
    const time = index / FPS, at = time - lead, rep = Math.floor(at / 2);
    const depth = at >= 0 && rep < depths.length ? depths[rep] : 175;
    // `between` is how far the lifter stands up from one squat to the next.
    const inner = at >= 0 && at < depths.length * 2 && (at % 2 < 1 ? rep > 0 : rep < depths.length - 1);
    const standing = inner ? between : 175;
    const angle = standing - (standing - depth) * (at >= 0 ? (1 - Math.cos(at * Math.PI)) / 2 : 0);
    const landmarks = Array.from({ length: 33 }, () => ({ x: .5, y: .5, z: 0, visibility: .2 }));
    for (const [i, [x, y]] of Object.entries(leg(angle))) landmarks[Number(i)] = { x, y, z: 0, visibility: .95 };
    return { index, time, landmarks: edit(landmarks, time), worldLandmarks: null };
  });
  return { width: 1000, height: 1000, fps: FPS, duration, delegate: 'CPU', frames,
    coverage: { totalFrames: frames.length, framesWithPose: frames.length, detectionRate: 1, meanVisibility: .9 } };
}
const hide = (from: number, to: number): Edit => (l, t) => t >= from && t <= to ? null : l;
const even = [80, 80, 80, 80, 80, 80];

describe('squat rep findings', () => {
  it('counts clear squats at their own video times and says nothing about even depth', () => {
    const found = findSquatReps(squats(even));
    expect(found).toMatchObject({ status: 'counted', side: 'left', cutOffAtClipEdge: false, standouts: [] });
    if (found.status !== 'counted') return;
    expect(found.reps).toHaveLength(6);
    found.reps.forEach((rep, i) => expect(rep.bottom).toBeCloseTo(2 + i * 2, 1));
  });
  it('points out one clearly shallower and one clearly deeper rep', () => {
    const found = findSquatReps(squats([80, 80, 108, 80, 80, 50, 80, 80]));
    expect(found).toMatchObject({ status: 'counted', standouts: [{ rep: 3, direction: 'shallower' }, { rep: 6, direction: 'deeper' }] });
  });
  it('stays quiet about differences the measurement cannot support', () => {
    expect(findSquatReps(squats([80, 87, 74, 90, 80, 72]))).toMatchObject({ status: 'counted', standouts: [] });
  });
  // Only rep 4 changes: its knee moves forward or its hip stays higher, by these image shares.
  const change = (kneeX: number, hipY: number): Edit => (l, t) => {
    const weight = t > 7 && t < 9 ? Math.sin((t - 7) * Math.PI / 2) ** 2 : 0;
    l[25].x += kneeX * weight; l[23].y -= hipY * weight;
    return l;
  };
  it.each([
    ['the knee opens but the hip drops as far', .07, .01],
    ['the hip stays high but the knee bends as far', 0, .07],
  ])('stays quiet when only one signal clearly differs: %s', (_, kneeX, hipY) => {
    expect(findSquatReps(squats([80, 80, 80, 80, 80, 80, 80], change(kneeX, hipY)))).toMatchObject({ status: 'counted', standouts: [] });
  });
  it('points the rep out once both differ', () => {
    expect(findSquatReps(squats([80, 80, 80, 80, 80, 80, 80], change(.07, .07)))).toMatchObject({ standouts: [{ rep: 4, direction: 'shallower' }] });
  });
  it('has no usual depth to compare with when many reps differ', () => {
    expect(findSquatReps(squats([80, 80, 80, 108, 108, 108, 80, 108, 80]))).toMatchObject({ status: 'counted', standouts: [] });
  });
  it('refuses when a tracking blip splits one rep in two', () => {
    // For a fifth of a second at the bottom of rep 3 the whole leg is found standing.
    const blip: Edit = (l, t) => {
      if (t > 5.9 && t < 6.1) for (const [i, [x, y]] of Object.entries(leg(175))) Object.assign(l[Number(i)], { x, y });
      return l;
    };
    expect(findSquatReps(squats(even, blip))).toMatchObject({ status: 'not-counted', reason: 'unclear-reps' });
  });
  it('refuses when one rep takes longer than any squat should', () => {
    const slow = squats(even);
    const pose = { ...slow, duration: slow.duration * 12, frames: slow.frames.map(f => ({ ...f, time: f.time * 12 })) };
    expect(findSquatReps(pose)).toMatchObject({ status: 'not-counted', reason: 'unclear-reps' });
  });
  it('does not compare depth in a short set', () => {
    expect(findSquatReps(squats([80, 110, 80, 80]))).toMatchObject({ status: 'counted', standouts: [] });
  });
  it('does not call a rep deeper when the tracked foot jumped', () => {
    const jump: Edit = (l, t) => { if (t > 7.8 && t < 8.2) { l[27].x += .25; l[23].y += .15; } return l; };
    expect(findSquatReps(squats([80, 80, 80, 80, 80, 80, 80], jump))).not.toMatchObject({ standouts: [expect.anything()] });
  });
  it('leaves out a rep already under way when the video starts', () => {
    const found = findSquatReps(squats(even, l => l, -1));
    expect(found.status).toBe('counted');
    if (found.status !== 'counted') return;
    expect(found.reps).toHaveLength(5);
    expect(found.cutOffAtClipEdge).toBe(true);
  });

  it.each<[string, PoseResult]>([
    ['legs-hidden', squats(even, l => { l[25].visibility = .1; return l; })],
    ['legs-hidden', squats(even, hide(0, 3))],
    // Feet out of frame: the model reports a confident ankle above the knee.
    ['legs-implausible', squats(even, l => { l[27].y = l[25].y - .1; return l; })],
    ['tracking-gap', squats(even, hide(5.6, 6.4))],
    ['no-full-reps', squats([165, 165, 165, 165])],
    // Shallow next to the others: skipping it would renumber every later rep.
    ['unclear-reps', squats([60, 60, 128, 60, 60, 60])],
    ['unclear-reps', squats([80, 80, 80, 145, 80, 80])],
    // Never standing up between reps would otherwise merge them into one.
    ['unclear-reps', squats(even, l => l, 1, 130)],
    // The hip loses one squat that the knee still shows.
    ['signals-disagree', squats(even, (l, t) => { if (t > 5 && t < 7) { const by = l[23].y - .5; for (const i of [23, 25, 27]) l[i].y -= by * (i === 23 ? 1 : .2); } return l; })],
    ['invalid-pose', { ...squats(even), width: 0 }],
    ['legs-hidden', { ...squats(even), frames: [] }],
  ])('refuses instead of guessing: %s', (reason, pose) => {
    expect(findSquatReps(pose)).toMatchObject({ status: 'not-counted', reason });
  });

  it('is limited to the one exercise checked on real footage', () => {
    expect(supportsRepFindings(analysisExercise('back-squat'))).toBe(true);
    expect(supportsRepFindings(analysisExercise('leg-press'))).toBe(false);
  });
});

describe('detectReps', () => {
  const times = Array.from({ length: 21 }, (_, i) => i / 10);
  const dip = times.map(t => 170 - 90 * Math.max(0, Math.sin((t - .3) * Math.PI / 1.4)));
  it('returns null without enough samples or movement', () => {
    expect(detectReps([0, 1], [170, 80], 25)).toBeNull();
    expect(detectReps(times, times.map(() => 170), 25)).toBeNull();
  });
  it('bridges a short gap and drops a cycle broken by a long one', () => {
    expect(detectReps(times, dip.map((v, i) => i === 10 ? null : v), 25)?.reps).toHaveLength(1);
    expect(detectReps(times, dip.map((v, i) => i >= 8 && i <= 13 ? null : v), 25)?.reps ?? []).toHaveLength(0);
  });
});
