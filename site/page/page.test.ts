// @vitest-environment node
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { GROUPS } from '../../src/core/liftPlan';
import { mitraReply } from '../../src/core/mitraCoach';
import { NO_MEMORY } from '../../src/core/mitraMemory';
import { SPLITS } from '../../src/core/trainingPlan';
import { emptyWorkoutData } from '../../src/core/workouts';
import type { Workout } from '../../src/types/workout';
import { bodyFile, liftFile, openPacked, rigFile, type BodyHead, type LiftHead, type RigHead } from '../figure/files';
import { fitCamera, FULL_TURN, mixCamera, near } from './camera';
import { levels, load, smoothPath } from './chartLine';
import { angleAt, repDepth } from './lifting';
import { ASKS, MORE, QUESTIONS, SAMPLE_LIFTS, TABS } from './words';

const html = readFileSync('site/index.html', 'utf8');

describe('the landing page', () => {
  it('stays hidden from search engines until it is meant to be public', () => expect(html).toContain('<meta name="robots" content="noindex">'));
  it('uses only the current names', () => expect(html + JSON.stringify([TABS, ASKS, MORE, QUESTIONS])).not.toMatch(/narova|gymbro(?!-ai")|vega|genki/i));
  it('has no link to the source code', () => expect(html + JSON.stringify([TABS, ASKS, MORE, QUESTIONS])).not.toMatch(/github|open.?source/i));
  it('promises no price, and says that only videos and measurements stay off the account', () => {
    const words = html + JSON.stringify([TABS, MORE, QUESTIONS]);
    expect(words).not.toMatch(/will be free|a free workout|never uploaded|stays? on your phone/i);
    expect(words).toContain('planned to be free');
  });
  it('shows what the app’s Mitra really answers', () => {
    const now = new Date(2027, 0, 6, 12).getTime();
    const done = (name: string, ago: number, lift: string): Workout => ({ id: name, name, unit: 'kg', startedAt: now - ago * 86_400_000 - 1000, finishedAt: now - ago * 86_400_000,
      exercises: [{ id: lift, name: lift, sets: [{ id: `${lift}-set`, reps: 5, weight: 70 }] }] });
    const data = { ...emptyWorkoutData(), training: { daysPerWeek: 3, plan: SPLITS[3][0] }, history: [done('Leg Day', 6, 'Back squat'), done('Push Day', 4, 'Bench press'), done('Pull Day', 2, 'Deadlift')] };
    for (const { ask, answer, groups } of ASKS) {
      const reply = mitraReply({ text: ask, data, memory: NO_MEMORY, now, newId: () => 'new' });
      expect([reply?.text, reply?.note].filter(Boolean).join(' ')).toBe(answer);
      expect(reply?.groups).toEqual(groups);
    }
  });
  it('has a sample lift for every muscle that the app shows', () => expect(Object.keys(SAMPLE_LIFTS).sort()).toEqual([...GROUPS].sort()));
  it('points every "read more" button at a topic', () => {
    const topics = [...html.matchAll(/data-more="(\w+)"/g)].map(match => match[1]);
    expect(topics).toHaveLength(3);
    for (const topic of topics) expect(MORE).toHaveProperty(topic);
  });
  it('is not part of the app: nothing in src or public points at it', () => {
    expect(readFileSync('index.html', 'utf8')).not.toContain('site/');
    expect(readdirSync('public')).not.toContain('figures');
  });
});

describe('the figure files', () => {
  const read = <Head extends { n: number; size: number }>(name: string) => {
    const path = `site/public/figures/${name}`, file = readFileSync(path);
    expect(existsSync(path)).toBe(true);
    return openPacked<Head>(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength) as ArrayBuffer);
  };
  it.each(['male', 'female'] as const)('opens every file of the %s figure, and they fit together', async figure => {
    const { head } = await read<BodyHead>(bodyFile(figure)), rig = await read<RigHead>(rigFile(figure));
    expect(rig.head.n).toBe(head.n);
    for (const lift of ['squat', 'bench', 'deadlift'] as const) {
      const moves = await read<LiftHead>(liftFile(figure, lift));
      expect(moves.head.n).toBe(head.n); expect(moves.head.bar).toHaveLength(moves.head.k);
    }
  });
  it('refuses a file that was cut short', async () => {
    await expect(openPacked(new ArrayBuffer(2))).rejects.toThrow('incomplete');
    await expect(openPacked(new Uint8Array([255, 0, 0, 0, 1]).buffer)).rejects.toThrow('incomplete');
  });
});

describe('the chart', () => {
  it('keeps equal values level and never divides by nothing', () => expect(levels([5, 5, 5])).toEqual([.5, .5, .5]));
  it('puts the best value highest', () => { const [low, high] = levels([90, 100]); expect(high).toBeGreaterThan(low); });
  it('draws a flat stretch flat', () => expect(smoothPath([[0, 10], [3, 10], [6, 4]])).toMatch(/^M0 10C1 10 2 10 3 10C/));
  it('shows pounds people can load', () => { expect(load(100, 'lb')).toBe(220); expect(load(97.5, 'kg')).toBe(97.5); });
});

describe('the camera and the lifts', () => {
  const screen = { width: 1000, height: 800, visible: 800 };
  it('fits by whichever side is tighter', () => {
    expect(fitCamera(2, .1, 1, 0, 0, [0, 0, 1, 1], screen).half).toBeCloseTo(1);
    expect(fitCamera(.1, 2, 1, 0, 0, [0, 0, 1, 1], screen).half).toBeCloseTo(.8);
  });
  it('turns the short way round', () => {
    expect(near(FULL_TURN + .1, 0)).toBeCloseTo(.1);
    const a = fitCamera(2, 1, 1, .1, 0, [0, 0, 1, 1], screen);
    expect(mixCamera(a, { ...a, angle: FULL_TURN - .1 }, .5).angle).toBeCloseTo(0);
  });
  it('goes down, stays, comes up and breathes', () => {
    const tempo = [2, 1, 2, 1] as const;
    expect([0, 1, 2.5, 4, 5.5].map(t => repDepth(t, tempo))).toEqual([0, .5, 1, .5, 0]);
  });
  it('measures a right angle', () => expect(angleAt([1, 0, 0], [0, 0, 0], [0, 1, 0])).toBeCloseTo(90));
});
