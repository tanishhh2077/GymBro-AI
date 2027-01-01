// @vitest-environment node
import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { openFigure, type Figure, type FigureHead, type Opened } from '../figureFile';
import { inMetres } from '../testSameBody';
import { reshaperFor, type Reshaper } from './reshaper';
import { expectTapes, TAPES, type Measures } from './tapes';

const open = <Head extends Opened<FigureHead>['head']>(name: string) => openFigure<Head>(new Uint8Array(readFileSync(`public/models/body/${name}.body`)).buffer);

describe.each(['male', 'female'] as Figure[])('reshaping the %s figure', figure => {
  let body: Opened<FigureHead>, reshaper: Reshaper, rest: Float64Array, shares: ArrayLike<number>;
  beforeAll(async () => {
    body = await open(figure); const packed = await open(`${figure}-shares`);
    shares = packed.arrays.shares; reshaper = reshaperFor(figure, body, packed); rest = inMetres(body.arrays.p1, body.head.lo, body.head.hi);
  });
  const bodies: Array<[string, Measures]> = [['slim', { height: 180, weight: 58 }], ['average', { height: 170, weight: 72 }], ['heavy', { height: 170, weight: 125 }], ['tall and lean', { height: 198, weight: 90 }]];

  it.each(bodies)('gives a %s body the right height and keeps the fingers in shape', (_, measures) => {
    const { places } = reshaper.fit(measures);
    const top = body.head.j1[body.head.names.indexOf('Head')], hand = body.head.names.indexOf('Hand_L');
    let head = 0;
    for (let i = 1; i < places.length; i += 3) head = Math.max(head, places[i]);
    expect(head * 100).toBeGreaterThan(measures.height - 1); expect(head * 100).toBeLessThan(measures.height + 4);
    expect(top[1]).toBeGreaterThan(1);
    // Every pair of points past the wrist keeps its distance, apart from one shared size.
    const [hx, hy] = body.head.j1[hand], wrist = hy - .06, inHand: number[] = [];
    for (let i = 0; i < body.head.points; i++) if (shares[i * 2] > 250 && rest[i * 3] > hx - .1 && rest[i * 3 + 1] < wrist) inHand.push(i);
    expect(inHand.length).toBeGreaterThan(500);
    const apart = (list: ArrayLike<number>, a: number, b: number) => Math.hypot(list[a * 3] - list[b * 3], list[a * 3 + 1] - list[b * 3 + 1], list[a * 3 + 2] - list[b * 3 + 2]);
    const sizes: number[] = [];
    for (let i = 0; i + 40 < inHand.length; i += 7) { const a = inHand[i], b = inHand[i + 40], was = apart(rest, a, b); if (was > .01) sizes.push(apart(places, a, b) / was); }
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
});
