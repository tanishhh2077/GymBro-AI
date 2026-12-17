/** A finite number as whole digits and a count of decimal places: 100.25 is 10025 with scale 2. */
function decimalParts(value: number): { digits: bigint; scale: number } {
  // String() gives the shortest text that reads back as `value`, which is the decimal the person entered.
  const match = Number.isFinite(value) ? /^(-?\d+)(?:\.(\d+))?(?:e([+-]\d+))?$/.exec(String(value)) : null;
  if (!match) throw new RangeError(`${value} has no decimal form.`);
  const [, whole, fraction = '', power = '0'] = match;
  const scale = fraction.length - Number(power);
  const digits = BigInt(`${whole}${fraction}`);
  return scale < 0 ? { digits: digits * 10n ** BigInt(-scale), scale: 0 } : { digits, scale };
}

/**
 * `left - right` in ordinary decimal notation, worked on the decimals as written. Binary subtraction gives
 * 100.1 - 100 = 0.09999999999999432, and rounding that away also rounds a real gap of 0.001 to 0.
 */
export function decimalDifference(left: number, right: number): string {
  const a = decimalParts(left);
  const b = decimalParts(right);
  const scale = Math.max(a.scale, b.scale);
  const difference = a.digits * 10n ** BigInt(scale - a.scale) - b.digits * 10n ** BigInt(scale - b.scale);
  const negative = difference < 0n;
  const text = (negative ? -difference : difference).toString().padStart(scale + 1, '0');
  const whole = text.slice(0, text.length - scale);
  const fraction = text.slice(text.length - scale).replace(/0+$/, '');
  return `${negative ? '-' : ''}${whole}${fraction ? `.${fraction}` : ''}`;
}
