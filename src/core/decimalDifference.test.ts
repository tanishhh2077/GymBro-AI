import { describe, expect, it } from 'vitest';
import { decimalDifference } from './decimalDifference';

describe('decimalDifference', () => {
  it('subtracts the written decimals, so binary rounding noise never shows', () => {
    // 100.1 - 100 is 0.09999999999999432 in binary arithmetic.
    expect(decimalDifference(100.1, 100)).toBe('0.1');
    expect(decimalDifference(0.3, 0.1)).toBe('0.2');
    expect(decimalDifference(225, 200)).toBe('25');
    expect(decimalDifference(10000, 0.05)).toBe('9999.95');
  });

  it('keeps a gap far below two decimals instead of rounding it to 0', () => {
    expect(decimalDifference(100.001, 100)).toBe('0.001');
    expect(decimalDifference(1e-7, 0)).toBe('0.0000001');
    expect(decimalDifference(100, 99.99999999)).toBe('0.00000001');
    expect(decimalDifference(1e-20, 1e-25)).toBe('0.0000000000000000000099999');
  });

  it('handles negative values and a negative result', () => {
    expect(decimalDifference(-10, -20.5)).toBe('10.5');
    expect(decimalDifference(10.25, -20)).toBe('30.25');
    expect(decimalDifference(100, 100.1)).toBe('-0.1');
    expect(decimalDifference(5, 5)).toBe('0');
  });

  it('reads large values written with an exponent', () => {
    expect(decimalDifference(1.25e21, 1)).toBe('1249999999999999999999');
  });

  it('rejects a value with no decimal form', () => {
    expect(() => decimalDifference(Number.NaN, 1)).toThrow(RangeError);
    expect(() => decimalDifference(1, Number.POSITIVE_INFINITY)).toThrow(RangeError);
  });
});
