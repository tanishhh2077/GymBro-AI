// @vitest-environment node
import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { openFigure, type Figure, type FigureHead, type Opened } from '../figureFile';
import { inMetres } from '../testSameBody';
import { reshaperFor, type Reshaper } from './reshaper';
import { expectTapes, TAPES, type Measures } from './tapes';

const open = <Head extends Opened<FigureHead>['head']>(name: string) => openFigure<Head>(new Uint8Array(readFileSync(`public/models/body/${name}.body`)).buffer);

/** The points of the left hand: the connected piece below the wrist that stays well above the floor. */
function handPoints({ head, arrays: { index } }: Opened<FigureHead>, rest: Float64Array, wrist: number): number[] {
  const up = Int32Array.from({ length: head.points }, (_, i) => i), root = (i: number) => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; }, low = (i: number) => rest[i * 3 + 1] < wrist;
  for (let i = 0; i < index.length; i += 3) for (let e = 0; e < 3; e++) { const a = index[i + e], b = index[i + (e + 1) % 3]; if (low(a) && low(b)) up[root(a)] = root(b); }
  const pieces = new Map<number, number[]>();
  for (let i = 0; i < head.points; i++) if (low(i) && rest[i * 3] > 0) { const piece = pieces.get(root(i)); if (piece) piece.push(i); else pieces.set(root(i), [i]); }
  return [...pieces.values()].filter(piece => Math.min(...piece.map(i => rest[i * 3 + 1])) > .4).sort((a, b) => b.length - a.length)[0];
}

describe.each(['male', 'female'] as Figure[])('reshaping the %s figure', figure => {
  let body: Opened<FigureHead>, reshaper: Reshaper, rest: Float64Array;
  beforeAll(async () => {
    body = await open(figure); const packed = await open(`${figure}-shares`);
    reshaper = reshaperFor(figure, body, packed); rest = inMetres(body.arrays.p1, body.head.lo, body.head.hi);
  });
  const bodies: Array<[string, Measures]> = [['slim', { height: 180, weight: 58 }], ['average', { height: 170, weight: 72 }], ['heavy', { height: 170, weight: 125 }], ['tall and lean', { height: 198, weight: 90 }]];

  it.each(bodies)('gives a %s body the right height and keeps the fingers in shape', (_, measures) => {
    const { places } = reshaper.fit(measures);
    const top = body.head.j1[body.head.names.indexOf('Head')], hand = body.head.names.indexOf('Hand_L');
    let head = 0;
    for (let i = 1; i < places.length; i += 3) head = Math.max(head, places[i]);
    expect(head * 100).toBeGreaterThan(measures.height - 1); expect(head * 100).toBeLessThan(measures.height + 4);
    expect(top[1]).toBeGreaterThan(1);
    // Every two points of a hand keep their distance, apart from one shared size. The hand is found from the mesh, not from
    // the shares: fingertips wrongly counted as thigh once stretched across the gap.
    const wrist = body.head.j1[hand][1] - .03, inHand = handPoints(body, rest, wrist);
    expect(inHand.length).toBeGreaterThan(1000);
    const apart = (list: ArrayLike<number>, a: number, b: number) => Math.hypot(list[a * 3] - list[b * 3], list[a * 3 + 1] - list[b * 3 + 1], list[a * 3 + 2] - list[b * 3 + 2]);
    const sizes: number[] = [];
    for (let i = 0; i + 40 < inHand.length; i++) { const a = inHand[i], b = inHand[i + 40], was = apart(rest, a, b); if (was > .01) sizes.push(apart(places, a, b) / was); }
    expect(Math.max(...sizes) / Math.min(...sizes)).toBeLessThan(1.01);
  });
  it('reads the tapes it was given', () => {
    const { height, weight } = { height: 175, weight: 80 }, usual = expectTapes(figure, { height, weight }).all, given: Measures = { height, weight, waist: usual.waist * 1.04, chest: usual.chest * 1.03, thigh: usual.thigh * .97 };
    const { tapes } = reshaper.fit(given);
    for (const tape of TAPES) if (given[tape]) expect(tapes[tape]).toBe(given[tape]);
  });
  it('gives the same body for the same numbers, whatever came before', () => {
    const first = reshaper.fit(bodies[1][1]); reshaper.fit(bodies[2][1]);
    expect(reshaper.fit(bodies[1][1]).places).toEqual(first.places);
  });
  it('stops getting thinner at a very low weight, and says so', () => {
    const low = reshaper.fit({ height: 175, weight: 40 });
    expect(low.held).toBe(true); expect(low.places).toEqual(reshaper.fit({ height: 175, weight: 30 }).places);
    expect(reshaper.fit({ height: 175, weight: 70 }).held).toBe(false);
  });
  it.each([['the sculpted figure', null], ['someone’s own body', bodies[1][1]]] as Array<[string, Measures | null]>)('grows %s only where it is told to', (_, measures) => {
    const now = reshaper.fit(measures), later = reshaper.fit(measures, { chest: 1.03, thigh: 1.03, arm: 1.05 });
    expect(later.tapes.chest).toBeCloseTo(now.tapes.chest * 1.03); expect(later.tapes.waist).toBe(now.tapes.waist); expect(later.tall).toBe(now.tall);
    expect(reshaper.fit(measures).places).toEqual(now.places);
    const wide = (places: Float32Array, low: number, high: number) => { let out = 0; for (let i = 0; i < places.length; i += 3) if (places[i + 1] > low && places[i + 1] < high) out = Math.max(out, places[i]); return out; };
    expect(wide(later.places, .68, .74)).toBeGreaterThan(wide(now.places, .68, .74));
    if (!measures) { let most = 0; for (let i = 0; i < now.places.length; i++) most = Math.max(most, Math.abs(now.places[i] - rest[i])); expect(most).toBeLessThan(.0001); }
  });
});
