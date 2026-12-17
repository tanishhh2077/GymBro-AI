import { MOST_PLAIN_DECIMALS } from '@/core/weightDisplay';

/** Digits in the shortest text that reads back as `value` ("80.25" has 4); a double never needs more than 17. */
function significantDigits(value: number): number {
  return value.toExponential().split('e')[0].replace(/\D/g, '').length;
}

/** Decimals in the shortest text that reads back as `value` (0 for "80", 10 for "0.0000000001"). */
function decimalsOf(value: number): number {
  return Math.max(0, significantDigits(value) - 1 - Number(value.toExponential().split('e')[1]));
}

/**
 * `value` rounded to `digits` significant digits in the reader's number format. Counted as significant digits rather
 * than decimals: engines older than ES2023, which iOS 15 may run, reject more than 20 decimals. A value that needs
 * more than MOST_PLAIN_DECIMALS keeps scientific notation ("1E-25"), as plainNumber writes it in entry lists, because
 * its zeros alone would push a chart off a phone screen.
 */
function formatDigits(value: number, digits: number, decimals: number): string {
  return new Intl.NumberFormat(undefined, {
    maximumSignificantDigits: digits,
    ...(decimals > MOST_PLAIN_DECIMALS ? { notation: 'scientific' as const } : {}),
  }).format(value);
}

/** `value` with every logged digit ("1,000", "0.0000000001"), so an axis label never rounds a logged number. */
export function exactNumber(value: number): string {
  return formatDigits(value, significantDigits(value), decimalsOf(value));
}

/**
 * The midpoint of two values with at most d decimals has at most d + 1, so its label differs from both ends. A double
 * holds no more than 17 significant digits, so a longer label would only add floating-point noise. `unsigned` writes
 * the midpoint's size without its sign, for a chart that writes its own signs.
 */
export function middleNumber(min: number, max: number, { unsigned = false }: { unsigned?: boolean } = {}): string {
  const middle = (max + min) / 2;
  const exponent = Number(middle.toExponential().split('e')[1]);
  const digits = Math.min(17, exponent + 1 + Math.max(decimalsOf(min), decimalsOf(max)) + 1);
  return formatDigits(unsigned ? Math.abs(middle) : middle, digits, digits - 1 - exponent);
}
