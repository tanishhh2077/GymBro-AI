import { expect, it } from 'vitest';
import { frameFor, frameInside, gymFrame, squatDepth } from './bodyView';
import { HairSpring } from './hair';
import { placeOnly, VS, VS_CLIP } from './shaders';

it('squats down, holds, stands and rests, over and over', () => {
  expect(squatDepth(0)).toBe(0);
  expect(squatDepth(1.35)).toBe(.98);
  expect(squatDepth(2.75)).toBe(0);
  expect(squatDepth(2.9 + .6)).toBeCloseTo(squatDepth(.6));
  let last = squatDepth(0);
  for (let t = 0; t < 6; t += 1 / 60) { const d = squatDepth(t); expect(Math.abs(d - last)).toBeLessThan(.03); last = d; }
});

it.each([[358, 390], [358, 700], [900, 400]])('fits the whole figure, head to feet, in %i by %i', (width, height) => {
  const camera = frameFor([-.01, 1, .235, 0], 1.75, width, height);
  expect(camera.cy + camera.half).toBeGreaterThan(1.75);
  expect(camera.cy - camera.half).toBeLessThan(-.01);
  expect(camera.half * width / height).toBeGreaterThanOrEqual(.235 * 1.75 - 1e-9);
  expect(gymFrame(width, height).half * width / height * 2).toBeGreaterThan(1.8);
});

it('lets hair swing on a turn, then settles', () => {
  const hair = new HairSpring(), tie: [number, number, number] = [0, 1.7, .02];
  expect(hair.drift('standing', 'female', tie, 0, 1 / 60, false)).toEqual([0, 0, 0]);
  let most = 0;
  for (let i = 1; i <= 20; i++) most = Math.max(most, Math.hypot(...hair.drift('standing', 'female', tie, i * .08, 1 / 60, false)));
  expect(most).toBeGreaterThan(.005);
  for (let i = 0; i < 600; i++) hair.drift('standing', 'female', tie, 1.6, 1 / 60, false);
  expect(hair.stirring).toBe(false);
  expect(hair.drift('standing', 'female', tie, 3, 1 / 60, true)).toEqual([0, 0, 0]);
});

it('keeps only the place of each point for the shadow', () => {
  for (const source of [VS, VS_CLIP]) {
    const short = placeOnly(source);
    expect(short.trimEnd()).toMatch(/gl_Position=VP\*M\*vec4\(p,1\.\);\}$/);
    expect(short).not.toContain('U=gi');
  }
});

it('stands the whole figure inside one part of a larger canvas', () => {
  const place = { left: 20, top: 100, width: 200, height: 300 }, width = 390, height = 844, tall = 1.75;
  const camera = frameInside([-.01, 1, .235, 0], tall, place, width, height);
  const pixels = height / (2 * camera.half), middle = (1 - camera.y) / 2 * height;
  expect(middle - (tall - camera.cy) * pixels).toBeGreaterThan(place.top);
  expect(middle + camera.cy * pixels).toBeLessThan(place.top + place.height);
  expect((camera.x + 1) / 2 * width).toBeCloseTo(place.left + place.width / 2);
});
