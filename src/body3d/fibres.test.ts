// @vitest-environment node
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { CHART, drawChart, drawSheet, FOLD, folded, layFibres, TURN } from './fibres';
import { openFigure, type FigureHead } from './figureFile';
import { CLOTH } from './clothLook';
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
  const laid = layFibres({ ...head, n: head.points }, arrays.p1 as Uint16Array, arrays.muscle as Uint8Array, arrays.index as unknown as Uint32Array);
  let muscle = 0, off = 0, broken = 0;
  for (let i = 0; i < head.points; i++) {
    const id = arrays.muscle[i * 2 + 1], [x, y, x2, v2] = laid.subarray(i * 4), side = Math.floor((y + 4) / 8), second = side > 100;
    const sheet = Math.floor(((second ? x2 : x) + 4) / 8), across = (second ? x2 : x) - sheet * 8, v = second ? v2 : y - side * 8, u = folded(sheet) ? FOLD + Math.abs(across - FOLD) : across;
    if (!id || id > 9) continue;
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

it.each(['male', 'female'])('draws the edge between two muscles smoothly on the %s figure', async name => {
  // A triangle with no sheet shared by its corners can show no fibers, which made torn plates at the shoulder and elbow.
  const file = readFileSync(`public/models/body/${name}.body`), { head, arrays } = await openFigure<FigureHead>(new Uint8Array(file).buffer);
  const laid = layFibres({ ...head, n: head.points }, arrays.p1 as Uint16Array, arrays.muscle as Uint8Array, arrays.index as unknown as Uint32Array), index = arrays.index as unknown as Uint32Array;
  const sheet = (point: number, slot: number) => Math.floor((laid[point * 4 + slot * 2] + 4) / 8);
  let edges = 0, torn = 0;
  for (let i = 0; i < index.length; i += 3) {
    const corners = [...index.subarray(i, i + 3)];
    if (new Set(corners.map(c => arrays.muscle[c * 2 + 1])).size < 2 || corners.some(c => !sheet(c, 0))) continue;
    edges++;
    if ([0, 1].every(slot => new Set(corners.map(c => sheet(c, slot))).size > 1)) torn++;
  }
  expect(edges).toBeGreaterThan(500);
  expect(torn / edges).toBeLessThan(.05);
});

it('closes the fibers around a limb without a seam', () => {
  const turn = wide / TURN, v = Math.round(high * .45);
  for (let sheet = 1; sheet < sheets; sheet++) if (!folded(sheet)) {
    const start = Math.floor((wide - turn) / 2), a = (sheet * high + v) * wide + start, b = a + Math.round(turn);
    expect(Math.abs(chart[a * 4 + 1] - chart[b * 4 + 1]), `sheet ${sheet}`).toBeLessThan(.25);
  }
});

it('looks the fibers up at every pixel, in the app and on the landing page', () => {
  // Stored at the points of the skin instead, the fine lines broke at every triangle and looked jagged.
  for (const program of [FS_SCULPT, SURFACE]) expect(program).toContain('textureLod(chart,');
});

it('draws a sheet the same alone as in the whole chart', () => {
  // Two workers each draw half of the sheets.
  const size = CHART.wide * CHART.high * 4, sheet = CHART.sheets - 2, alone = new Float32Array(size);
  drawSheet(sheet, alone);
  expect(Buffer.from(alone.buffer).equals(Buffer.from(chart.buffer, chart.byteOffset + sheet * size * 4, size * 4))).toBe(true);
});

it('gives lit muscles one shared look, with depth', () => {
  // A flat red with lines on it looked like a picture stuck on the body.
  for (const program of [FS_SCULPT, SURFACE]) expect(program).toContain(MUSCLE);
});

it('dresses both figures in the same knit', () => {
  // The clothes used to be a flat brown tint over the skin.
  for (const program of [FS_SCULPT, SURFACE]) expect(program).toContain(CLOTH);
});

it.each(['male', 'female'])('keeps the arm from coloring the ribs beside it on the %s figure', async name => {
  // The arm hangs close to the ribs. Judged by distance alone, a torn patch of arm muscle lit up on the side of the back.
  const file = readFileSync(`public/models/body/${name}.body`), { head, arrays } = await openFigure<FigureHead>(new Uint8Array(file).buffer);
  const laid = layFibres({ ...head, n: head.points }, arrays.p1 as Uint16Array, arrays.muscle as Uint8Array, arrays.index as unknown as Uint32Array);
  const arm = (slot: number) => [8, 10].includes(Math.floor((laid[slot] + 4) / 8));
  let wrong = 0;
  for (let i = 0; i < head.points; i++) if ([5, 6, 9].includes(arrays.muscle[i * 2 + 1]) && arm(i * 4) && arm(i * 4 + 2)) wrong++;
  expect(wrong).toBe(0);
});
