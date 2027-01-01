const STEPS = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000];

/** Two or three round lines around the values. The scale does not start at zero, so small gains can be seen. */
export function chartScale(values: readonly number[]): { low: number; high: number; ticks: number[] } {
  let least = Math.min(...values), most = Math.max(...values);
  // A lift that has not moved runs through the middle, not along the bottom, where it would look like nothing.
  if (least === most) { const room = most < 20 ? 1 : 5; least = Math.max(0, least - room); most += room; }
  const step = STEPS.find(size => Math.ceil(most / size) - Math.floor(least / size) <= 3) ?? Math.ceil((most - least) / 2);
  const low = Math.floor(least / step) * step, high = Math.max(low + step, Math.ceil(most / step) * step);
  return { low, high, ticks: Array.from({ length: Math.round((high - low) / step) + 1 }, (_, i) => low + i * step) };
}
