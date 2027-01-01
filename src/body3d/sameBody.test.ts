// @vitest-environment node
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { openFigure, type FigureHead } from './figureFile';
import { HairSpring } from './hair';
import { inMetres, pointsMissingFrom } from './testSameBody';

describe('comparing a copy of the body with the approved one', () => {
  it.each(['male', 'female'])('accepts the %s figure itself and refuses it with other hands', async name => {
    const { head, arrays } = await openFigure<FigureHead>(new Uint8Array(readFileSync(`public/models/body/${name}.body`)).buffer);
    const approved = inMetres(arrays.p1, head.lo, head.hi), other = approved.slice();
    expect(pointsMissingFrom(other, approved)).toBe(0);
    // Everything past the right wrist, 1 cm lower.
    const [x, y] = head.j1[head.names.indexOf('Hand_R')];
    for (let i = 0; i < other.length; i += 3) if (other[i] < x + .06 && Math.abs(other[i + 1] - y + .1) < .1) other[i + 1] -= .01;
    expect(pointsMissingFrom(other, approved)).toBeGreaterThan(200);
  });
});

describe('hair', () => {
  const turnHead = (still: boolean) => {
    const hair = new HairSpring();
    hair.drift('standing', 'female', [0, 1.6, -.1], 0, 1 / 60, still);
    return hair.drift('standing', 'female', [0, 1.6, -.1], .3, 1 / 60, still);
  };
  it('moves when the head turns', () => expect(Math.hypot(...turnHead(false))).toBeGreaterThan(.001));
  it('stays still when reduced motion is on', () => expect(turnHead(true)).toEqual([0, 0, 0]));
});
