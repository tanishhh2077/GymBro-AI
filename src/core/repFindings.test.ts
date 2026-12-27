import { describe, expect, it } from 'vitest';
import type { NormalizedLandmark, PoseResult } from '@/types';
import { analysisExercise } from './analysisExercises';
import { findDips, findSquatReps, supportsRepFindings } from './repFindings';

const FPS = 30;
type Joint = 11 | 12 | 23 | 24 | 25 | 26 | 27 | 28;
/** A side-view body: equal thigh and shin folding to `knee` degrees over planted feet, with the shoulders above the hips. */
function body(kneeDegrees: number): Record<Joint, [number, number]> {
  const lean = (180 - kneeDegrees) / 2 * Math.PI / 180, part = .2;
  const ankle: [number, number] = [.5, .9];
  const knee: [number, number] = [ankle[0] - part * Math.sin(lean), ankle[1] - part * Math.cos(lean)];
  const hip: [number, number] = [knee[0] + part * Math.sin(lean), knee[1] - part * Math.cos(lean)];
  const shoulder: [number, number] = [hip[0], hip[1] - .25];
  return { 11: shoulder, 12: shoulder, 23: hip, 24: hip, 25: knee, 26: knee, 27: ankle, 28: ankle };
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
    for (const [i, [x, y]] of Object.entries(body(angle))) landmarks[Number(i)] = { x, y, z: 0, visibility: .95 };
    return { index, time, landmarks: edit(landmarks, time), worldLandmarks: null };
  });
  return { width: 1000, height: 1000, fps: FPS, duration, delegate: 'CPU', frames,
    coverage: { totalFrames: frames.length, framesWithPose: frames.length, detectionRate: 1, meanVisibility: .9 } };
}
/** The same video at double speed. */
const quick = (pose: PoseResult): PoseResult => ({ ...pose, duration: pose.duration / 2, frames: pose.frames.map(f => ({ ...f, time: f.time / 2 })) });
const hide = (from: number, to: number): Edit => (l, t) => t >= from && t <= to ? null : l;
const even = [80, 80, 80, 80, 80, 80];
/** Two seconds of standing per entry. */
const rest = [175, 175, 175, 175];
/** Standing pose for a moment: the tracker loses a squat halfway through it. */
const blip = (from: number, to: number): Edit => (l, t) => {
  if (t > from && t < to) for (const [i, [x, y]] of Object.entries(body(175))) Object.assign(l[Number(i)], { x, y });
  return l;
};
/** Shoulders stuck at standing height, as when plates or the rack hide them. */
const stuckShoulders = (from: number): Edit => (l, t) => { if (t >= from) for (const i of [11, 12]) l[i].y = body(175)[11][1]; return l; };
/** Holds each bottom, during which the signals drift to their lowest point at different moments. */
function pauseSquats(count: number): PoseResult {
  const pose = squats(Array.from({ length: count }, () => 80)), hold = 3;
  const frames = pose.frames.flatMap(f => {
    const done = Math.floor(f.time / 2), at = f.time + hold * done, frame = { ...f, time: f.time < 2 ? f.time : at };
    const held = f.time >= 2 && Math.abs(f.time % 2) < 1e-6 && done <= count;
    return held ? [...Array.from({ length: hold * FPS }, (_, i) => ({ ...f, time: at - hold + i / FPS, landmarks: f.landmarks!.map((l, j) => ({ ...l,
      y: l.y + .012 * Math.sin(i / FPS * 2 + (j < 13 ? 0 : j < 25 ? 2 : 4)) })) })), frame] : [frame];
  });
  return { ...pose, duration: frames[frames.length - 1].time, frames };
}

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
  // Only rep 4 changes: its knees move forward or up, its hips stay higher or its chest stays up, by these image shares.
  const change = (kneeX: number, kneeY: number, hipY: number, chestY: number): Edit => (l, t) => {
    const weight = t > 7 && t < 9 ? Math.sin((t - 7) * Math.PI / 2) ** 2 : 0;
    for (const i of [25, 26]) { l[i].x += kneeX * weight; l[i].y -= kneeY * weight; }
    for (const i of [23, 24]) l[i].y -= hipY * weight;
    for (const i of [11, 12]) l[i].y -= chestY * weight;
    return l;
  };
  const alike = [80, 80, 80, 80, 80, 80, 80];
  // Every other measure passes in each of these, so each one shows that its own limit works.
  it.each([
    ['the hips are barely higher', .02, 0, .045, .06],
    ['the hips are no higher above the knees', .02, .04, .06, .06],
    ['the chest is barely higher', 0, 0, .06, .03],
    ['the knees bend almost as far', -.02, 0, .05, .06],
  ])('stays quiet when not every measure differs clearly: %s', (_, kneeX, kneeY, hipY, chestY) => {
    expect(findSquatReps(squats(alike, change(kneeX, kneeY, hipY, chestY)))).toMatchObject({ status: 'counted', standouts: [] });
  });
  it('stays quiet when the hips are not steady at the bottom', () => {
    const shaking: Edit = (l, t) => {
      change(0, 0, .07, .07)(l, t);
      if (t > 7.8 && t < 8.2) for (const i of [23, 24]) l[i].y += [0, .04, -.04][Math.round(t * FPS) % 3];
      return l;
    };
    expect(findSquatReps(squats(alike, shaking))).toMatchObject({ status: 'counted', standouts: [] });
  });
  it('points the rep out once they all do', () => {
    expect(findSquatReps(squats(alike, change(0, 0, .07, .07)))).toMatchObject({ standouts: [{ rep: 4, direction: 'shallower' }] });
  });
  it('does not call a rep deeper when the tracked body folds up', () => {
    // Real footage did this: at the bottom the whole body was found on the hands.
    const fold: Edit = (l, t) => { if (t > 7.8 && t < 8.2) for (const i of [11, 12, 23, 24]) l[i].y = l[25].y + .02; return l; };
    expect(findSquatReps(squats(alike, fold))).not.toMatchObject({ standouts: [expect.anything()] });
  });
  describe('when the lifter leans further forward in the deepest rep', () => {
    const deepFourth = [80, 80, 80, 55, 80, 80, 80];
    /** Seen from the front: left and right apart, and rep 4 folds its chest towards the camera. As in real footage, the tracker overstates that lean. */
    const front = (more: Edit = l => l, half = .08, torsoShare = .6, tracksDepth = true): Edit => (l, t) => {
      const weight = t > 7 && t < 9 ? Math.sin((t - 7) * Math.PI / 2) ** 2 : 0, hipY = l[23].y, share = 1 - (1 - torsoShare) * weight;
      for (const i of [11, 12]) { l[i].y = hipY - .25 * share; if (tracksDepth) l[i].z = -.4 * weight; }
      for (const i of [11, 23, 25, 27]) l[i].x += half;
      for (const i of [12, 24, 26, 28]) l[i].x -= half;
      return weight ? more(l, t) : l;
    };
    const bottom = (edit: (l: NormalizedLandmark[]) => void): Edit => (l, t) => { if (t > 7.8 && t < 8.2) edit(l); return l; };
    const kneesUp = (by: number) => bottom(l => { for (const i of [25, 26]) l[i].y -= by; });
    it.each<[string, Edit]>([
      ['the torso looks shorter', front()],
      ['the shins look longer too', front(kneesUp(.05))],
      ['the camera is at an angle', front(l => l, .065)],
    ])('still calls it deeper when %s', (_, edit) => {
      expect(findSquatReps(squats(deepFourth, edit))).toMatchObject({ status: 'counted', standouts: [{ rep: 4, direction: 'deeper' }] });
    });
    it.each<[string, Edit]>([
      ['the camera is nearly side-on, where leaning shortens the torso little', front(l => l, .058)],
      ['a joint is hard to see', front(bottom(l => { l[25].visibility = .7; }))],
      ['the shoulders change width', front(bottom(l => { l[11].x -= .05; }))],
      ['the hips change width', front(bottom(l => { l[23].x -= .05; }))],
      ['the feet move', front(bottom(l => { l[27].x += .03; }))],
      ['the shins get much longer', front(kneesUp(.1))],
      ['the shins get shorter', front(bottom(l => { for (const i of [25, 26]) { l[i].x += .02; l[i + 2].y -= .05; } }))],
      ['the torso almost disappears', front(l => l, .08, .4)],
      ['the torso gets longer', front(l => l, .08, 1.14)],
      ['the tracker sees no lean behind the shorter torso', front(l => l, .08, .6, false)],
    ])('stays quiet when %s', (_, edit) => {
      expect(findSquatReps(squats(deepFourth, edit))).toMatchObject({ status: 'counted', standouts: [] });
    });
    it('stays quiet when chest and hips slide onto the hands in one of many even reps', () => {
      const slide = bottom(l => { for (const i of [11, 12, 23, 24]) l[i].y += .4 * (l[25].y - l[i].y); });
      expect(findSquatReps(squats(alike, front(slide, .08, 1, false)))).toMatchObject({ status: 'counted', standouts: [] });
    });
  });
  it('has no usual depth to compare with when many reps differ', () => {
    expect(findSquatReps(squats([80, 80, 80, 108, 108, 108, 80, 108, 80]))).toMatchObject({ status: 'counted', standouts: [] });
  });
  it('ignores a step back and a rerack that do not drop the shoulders', () => {
    // Before and after the set the knees and hips bend, as when stepping away from the rack.
    const steps: Edit = (l, t) => {
      const bend = [1.5, 27.5].map(at => Math.abs(t - at) < .5 ? Math.cos((t - at) * Math.PI) ** 2 : 0).reduce((a, b) => a + b);
      for (const i of [25, 26]) l[i].x -= .13 * bend;
      for (const i of [23, 24]) l[i].y += .12 * bend;
      return l;
    };
    const found = findSquatReps(squats([...rest, 80, 80, 80, 80, 80, ...rest], steps));
    expect(found).toMatchObject({ status: 'counted', cutOffAtClipEdge: false });
    expect(found.status === 'counted' && found.reps.map(r => Math.round(r.bottom))).toEqual([10, 12, 14, 16, 18]);
  });
  it.each([3, 5, 8])('never gives a wrong number for %i pause squats', count => {
    const found = findSquatReps(pauseSquats(count));
    expect(found.status === 'counted' ? found.reps.length : count).toBe(count);
  });
  it('leaves out a rep the video stops in the middle of', () => {
    const pose = squats(even), frames = pose.frames.filter(f => f.time < 12.4);
    expect(findSquatReps({ ...pose, frames, duration: 12.4 })).toMatchObject({ status: 'counted', cutOffAtClipEdge: true, reps: { length: 5 } });
  });
  it('counts squats that stop short of standing up', () => {
    const found = findSquatReps(squats(even, l => l, 1, 130));
    expect(found.status === 'counted' && found.reps.length).toBe(6);
  });
  it('refuses when a tracking blip splits one rep in two', () => {
    expect(findSquatReps(squats(even, blip(5.9, 6.1)))).toMatchObject({ status: 'not-counted', reason: 'unclear-reps' });
  });
  it('does not compare depth in a short set', () => {
    expect(findSquatReps(squats([80, 110, 80, 80]))).toMatchObject({ status: 'counted', standouts: [] });
  });
  it('does not call a rep deeper when the tracked foot jumped', () => {
    const jump: Edit = (l, t) => { if (t > 7.8 && t < 8.2) { l[27].x += .25; l[28].x += .25; l[23].y += .15; l[24].y += .15; } return l; };
    expect(findSquatReps(squats(alike, jump))).not.toMatchObject({ standouts: [expect.anything()] });
  });
  it('leaves out a rep already under way when the video starts', () => {
    const found = findSquatReps(squats(even, l => l, -1));
    expect(found.status).toBe('counted');
    if (found.status !== 'counted') return;
    expect(found.reps).toHaveLength(5);
    expect(found.cutOffAtClipEdge).toBe(true);
  });

  it.each<[string, PoseResult]>([
    ['legs-hidden', squats(even, l => { l[25].visibility = l[26].visibility = .1; return l; })],
    ['legs-hidden', squats(even, hide(0, 3))],
    // Feet out of frame: the model reports a confident ankle above the knee.
    ['legs-implausible', squats(even, l => { l[27].y = l[28].y = l[25].y - .1; return l; })],
    // The whole of rep 3 passes untracked, which every signal misses alike.
    ['tracking-gap', squats(even, hide(4.95, 7.05))],
    ['no-full-reps', squats([165, 165, 165, 165])],
    // Shallow next to the others: skipping it would renumber every later rep.
    ['unclear-reps', squats([60, 60, 128, 60, 60, 60])],
    ['unclear-reps', squats([80, 80, 80, 145, 80, 80])],
    // The same at the end of a set, where a tiring lifter cuts depth.
    ['signals-disagree', squats([60, 60, 60, 60, 60, 115])],
    // One squat, or two, with a blip: too short a set to have a beat.
    ['unclear-reps', squats([80], blip(1.8, 2.2))],
    ['unclear-reps', squats([80, 80], blip(3.8, 4.2))],
    // A shallow second squat of two.
    ['unclear-reps', squats([80, 125])],
    // A breather, then a last squat cut short.
    ['signals-disagree', squats([60, 60, 60, 60, 175, 115])],
    // A lone squat-sized dip after the set may be the rerack.
    ['unclear-reps', squats([80, 80, 80, 80, 80, 175, 175, 80])],
    // Quick squats with one lost in less than a second.
    ['tracking-gap', quick(squats([80, 80, 80, 80, 80, 80, 80, 80], hide(8.3, 9.7)))],
    // The shoulders are hidden for the end of the set, or for all but its first squat.
    ['signals-disagree', squats(even, stuckShoulders(7))],
    ['unclear-reps', squats(even, stuckShoulders(3))],
    // The shoulders miss three squats of eight, one at a time, so too few are confirmed by every signal.
    ['signals-disagree', squats([80, 80, 80, 80, 80, 80, 80, 80], (l, t) => stuckShoulders([4, 8, 12].some(at => Math.abs(t - at) < 1) ? 0 : Infinity)(l, t))],
    // The knees keep moving when nothing else does.
    ['signals-disagree', squats([80, 80, 80, 80], (l, t) => { if ([3, 5, 7].some(at => Math.abs(t - at) < .3)) for (const i of [25, 26]) l[i].x -= .12; return l; })],
    // Hips and shoulders lose the last squat that the knees still show.
    ['signals-disagree', squats(even, (l, t) => { if (t > 11 && t < 13) for (const i of [23, 24, 11, 12]) l[i].y = i < 20 ? .25 : .5; return l; })],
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

describe('findDips', () => {
  const times = Array.from({ length: 21 }, (_, i) => i / 10);
  const dip = times.map(t => 170 - 90 * Math.max(0, Math.sin((t - .3) * Math.PI / 1.4)));
  it('returns null without samples or movement', () => {
    expect(findDips([0, 1], [null, null], 25)).toBeNull();
    expect(findDips(times, times.map(() => 170), 25)).toBeNull();
  });
  it('finds one dip with its size and time, across a missing sample', () => {
    const found = findDips(times, dip.map((v, i) => i === 12 ? null : v), 25);
    expect(found).toMatchObject({ cutOff: false, dips: [{ size: 1, bottom: 1 }] });
  });
  it('notices a signal that starts or ends low', () => {
    expect(findDips(times, times.map(t => 125 + 45 * Math.sin(t * Math.PI * 1.5 - Math.PI / 2)), 25)?.cutOff).toBe(true);
  });
});
