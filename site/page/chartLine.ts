/** Where each value sits, 0 to 1. The line fills the space on purpose: small gains matter, and the numbers give the scale. */
export function levels(values: readonly number[]): number[] {
  const low = Math.min(...values), range = Math.max(...values) - low;
  return values.map(value => range ? .16 + .72 * (value - low) / range : .5);
}
/** A smooth path through the points that never rises above or dips below a real value between them. */
export function smoothPath(points: readonly (readonly [number, number])[]): string {
  const last = points.length - 1, rise = points.slice(1).map(([x, y], i) => (y - points[i][1]) / (x - points[i][0]));
  const slope = points.map((_, i) => i === 0 ? rise[0] : i === last ? rise[last - 1] : rise[i - 1] * rise[i] <= 0 ? 0 : 2 * rise[i - 1] * rise[i] / (rise[i - 1] + rise[i]));
  return points.slice(1).reduce((path, [x, y], i) => {
    const [px, py] = points[i], third = (x - px) / 3;
    return `${path}C${px + third} ${py + third * slope[i]} ${x - third} ${y - third * slope[i + 1]} ${x} ${y}`;
  }, `M${points[0][0]} ${points[0][1]}`);
}
/** Kilograms as the nearest load people would put on the bar. */
export const load = (kg: number, unit: 'kg' | 'lb') => unit === 'kg' ? kg : Math.round(kg * 2.20462 / 5) * 5;
