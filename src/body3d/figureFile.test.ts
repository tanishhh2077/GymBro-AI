// @vitest-environment node
import { readFileSync } from 'node:fs';
import { deflateRawSync } from 'node:zlib';
import { afterEach, expect, it, vi } from 'vitest';
import { openFigure, type FigureHead, type OrganHead } from './figureFile';
import { inflate, inflateHere } from './inflate';

afterEach(() => vi.unstubAllGlobals());
const packed = (name: string) => { const file = readFileSync(`public/models/body/${name}.body`); return new Uint8Array(file).buffer; };

it.each([
  ['repeated text', new TextEncoder().encode('squat bench deadlift '.repeat(400)), 9],
  ['short text, fixed codes', new TextEncoder().encode('abc'), 9],
  ['stored without compression', Uint8Array.from({ length: 70_000 }, (_, i) => (i * 7919) & 255), 0],
  ['noise', Uint8Array.from({ length: 5000 }, (_, i) => (Math.imul(i + 1, 2654435761) >>> 13) & 255), 6],
])('the reader for older phones opens %s exactly', (_, bytes, level) => {
  expect(Buffer.from(inflateHere(new Uint8Array(deflateRawSync(bytes, { level })), bytes.length)).equals(Buffer.from(bytes))).toBe(true);
});

it('refuses cut-off or oversized data instead of drawing a broken figure', () => {
  const bytes = new TextEncoder().encode('squat bench deadlift '.repeat(400)), z = new Uint8Array(deflateRawSync(bytes));
  expect(() => inflateHere(z.subarray(0, z.length - 6), bytes.length)).toThrow();
  expect(() => inflateHere(z, bytes.length - 1)).toThrow();
  expect(() => inflateHere(z, bytes.length + 1)).toThrow();
});

it('gives the same bytes with and without the built-in reader', async () => {
  const bytes = Uint8Array.from({ length: 30_000 }, (_, i) => (i * i) & 255), z = new Uint8Array(deflateRawSync(bytes));
  const builtIn = await inflate(z, bytes.length);
  vi.stubGlobal('DecompressionStream', class { constructor() { throw new TypeError('no raw format'); } });
  expect(Buffer.from(await inflate(z, bytes.length)).equals(Buffer.from(builtIn))).toBe(true);
});

it.each(['male', 'female'])('the shipped %s figure is whole', async name => {
  const { head, arrays } = await openFigure<FigureHead>(packed(name));
  const { points, lists, squat } = head;
  expect(points).toBeLessThan(65_535);
  expect(arrays.index.length).toBe(lists.shadow[1] + lists.whole[1] + lists.half[1]);
  expect(Array.from(arrays.index).reduce((a, b) => Math.max(a, b), 0)).toBe(points - 1);
  for (const [start, count] of Object.values(lists)) { expect(count % 3).toBe(0); expect(start + count).toBeLessThanOrEqual(arrays.index.length); }
  for (const key of ['p0', 'p1', 'n0', 'n1', 'skin', ...Array.from({ length: squat.poses }, (_, i) => [`sp${i}`, `sn${i}`]).flat()]) expect(arrays[key].length, key).toBe(points * 3);
  expect(squat.joints).toHaveLength(squat.poses);
  expect(squat.bar).toHaveLength(squat.poses);
  // The bar goes down as the squat does, and the standing figure's feet are on the floor.
  expect(squat.bar[squat.poses - 1][0]).toBeLessThan(squat.bar[0][0] - .3);
  let lowest = 65_535;
  for (let i = 1; i < arrays.p1.length; i += 3) lowest = Math.min(lowest, arrays.p1[i]);
  expect(Math.abs(head.lo[1] + lowest / 65_535 * (head.hi[1] - head.lo[1]))).toBeLessThan(.02);
  // Every muscle group a person can choose is on the figure.
  const groups = new Set<number>();
  for (let i = 0; i < points; i++) if (arrays.muscle[i * 2] > 60) groups.add(arrays.muscle[i * 2 + 1]);
  for (let g = 1; g < 10; g++) expect(groups.has(g), `muscle ${g}`).toBe(true);
});

it('the shipped heart and brain are whole', async () => {
  const { head, arrays } = await openFigure<OrganHead>(packed('organs'));
  expect(arrays.heartI.length).toBe(head.heart.triangles * 3);
  expect(arrays.brainI.length).toBe(head.brain.triangles * 3);
});

it('works an array out once, when it is first read', async () => {
  const { arrays } = await openFigure<OrganHead>(packed('organs'));
  expect(Object.keys(arrays)).toContain('heartI');
  expect(arrays.heartI).toBe(arrays.heartI);
});

it('refuses a file that is cut short', async () => {
  await expect(openFigure(new ArrayBuffer(2))).rejects.toThrow('incomplete');
  await expect(openFigure(packed('organs').slice(0, 60_000))).rejects.toThrow();
});
