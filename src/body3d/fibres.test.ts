// @vitest-environment node
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { CHART, drawChart, layFibres } from './fibres';
import { openFigure, type FigureHead } from './figureFile';
import { MUSCLE } from './muscleLook';
import { FS_SCULPT } from './shaders';
import { SURFACE } from '../../site/figure/shaders';

const chart = drawChart(), { wide, high, sheets } = CHART;

it('covers every muscle with fibers', () => {
  expect(chart.every(Number.isFinite)).toBe(true);
  for (let sheet = 1; sheet < sheets; sheet++) {
    let drawn = 0;
    for (let i = 0; i < wide * high; i++) drawn += chart[(sheet * wide * high + i) * 4 + 3];
    expect(drawn / wide / high, `sheet ${sheet}`).toBeGreaterThan(.7);
  }
});

it.each(['male', 'female'])('runs the fibers of every muscle smoothly over the %s figure', async name => {
  const file = readFileSync(`public/models/body/${name}.body`), { head, arrays } = await openFigure<FigureHead>(new Uint8Array(file).buffer);
  const laid = layFibres({ ...head, n: head.points }, arrays.p1 as Uint16Array, arrays.muscle as Uint8Array, chart);
  let muscle = 0, off = 0, broken = 0;
  for (let i = 0; i < head.points; i++) {
    const id = arrays.muscle[i * 2 + 1], [u, v, sheet] = laid.subarray(i * 4);
    if (!id || id > 9) { expect(sheet).toBe(0); continue; }
    muscle++;
    if (!(sheet >= 1 && sheet < sheets)) throw new Error(`Point ${i} has no sheet.`);
    if (u < 0 || u > 1 || v < 0 || v > 1) { off++; continue; }
    // A jump between neighboring spots is a broken fiber, unless it is in the groove between two muscles or in tendon.
    const at = ((sheet * high + Math.min(high - 2, Math.floor(v * high))) * wide + Math.min(wide - 2, Math.floor(u * wide))) * 4;
    if (chart[at + 2] < .9 && [at + 4, at + wide * 4].some(next => Math.min(chart[at + 1], chart[next + 1]) > .5 && Math.abs(chart[at] - chart[next]) > .25)) broken++;
  }
  expect(muscle).toBeGreaterThan(5000);
  expect(off / muscle).toBeLessThan(.05);
  expect(broken / muscle).toBeLessThan(.005);
});

it('looks the fibers up at every pixel, in the app and on the landing page', () => {
  // Stored at the points of the skin instead, the fine lines broke at every triangle and looked jagged.
  for (const program of [FS_SCULPT, SURFACE]) expect(program).toContain('textureLod(chart,');
});

it('gives lit muscles one shared look, with depth', () => {
  // A flat red with lines on it looked like a picture stuck on the body.
  for (const program of [FS_SCULPT, SURFACE]) expect(program).toContain(MUSCLE);
});
