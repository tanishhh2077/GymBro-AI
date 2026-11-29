import { describe, expect, it } from 'vitest';
import { createRescueFile, RESCUE_FORMAT } from './libraryRescue';

const parse = (text: string) => JSON.parse(text) as { format: string; version: number; exportedAt: number; note: string; record: unknown };

describe('createRescueFile', () => {
  it('wraps the stored record unchanged with a format marker and an explanation', () => {
    const record = { schema: 9, revision: 3, history: [{ id: 'w1', name: 'Legs', extra: 'unknown field' }] };
    const file = parse(createRescueFile(record, 1_800_000_000_000));
    expect(file).toMatchObject({ format: RESCUE_FORMAT, version: 1, exportedAt: 1_800_000_000_000 });
    expect(file.record).toEqual(record);
    expect(file.note).toMatch(/could not open/i);
  });

  it('keeps values JSON cannot hold directly instead of dropping or nulling them', () => {
    const record = { big: 12n, notANumber: NaN, infinite: -Infinity, map: new Map([['a', 1]]), set: new Set([2]),
      date: new Date(0), bytes: new Uint8Array([1, 2]), missing: undefined };
    const saved = parse(createRescueFile(record, 0)).record as Record<string, unknown>;
    expect(saved.big).toEqual({ $bigint: '12' });
    expect(saved.notANumber).toEqual({ $number: 'NaN' });
    expect(saved.infinite).toEqual({ $number: '-Infinity' });
    expect(saved.map).toEqual({ $map: [['a', 1]] });
    expect(saved.set).toEqual({ $set: [2] });
    expect(saved.date).toBe('1970-01-01T00:00:00.000Z');
    expect(saved.bytes).toEqual({ $bytes: [1, 2] });
    expect(saved.missing).toEqual({ $undefined: true });
  });

  it('tags rarer stored types instead of turning them into null or empty objects', () => {
    const record = { invalid: new Date(NaN), pattern: /a+/gi, failure: new RangeError('bad'), floats: new Float32Array([1.5]),
      negativeZero: -0, wide: new BigInt64Array([3n]) };
    const saved = parse(createRescueFile(record, 0)).record as Record<string, unknown>;
    expect(saved.invalid).toEqual({ $date: 'Invalid Date' });
    expect(saved.pattern).toEqual({ $regexp: '/a+/gi' });
    expect(saved.failure).toEqual({ $error: { name: 'RangeError', message: 'bad' } });
    expect(saved.floats).toEqual({ $typed: 'Float32Array', values: [1.5] });
    expect(saved.negativeZero).toEqual({ $number: '-0' });
    expect(saved.wide).toEqual({ $typed: 'BigInt64Array', values: ['3'] });
  });

  it('refuses a record with a reference cycle with a plain message', () => {
    const record: Record<string, unknown> = {}; record.self = record;
    expect(() => createRescueFile(record, 0)).toThrow(/could not be written as a file/);
  });

  it('refuses an invalid export time', () => {
    expect(() => createRescueFile({}, -1)).toThrow(/valid current time/);
  });
});
