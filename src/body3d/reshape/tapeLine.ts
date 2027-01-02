/** How long a tape pulled tight around these points is: the length of the outline that encloses them. */
export function tapeLength(points: Array<[number, number]>): number {
  const sorted = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const side = (list: Array<[number, number]>) => {
    const line: Array<[number, number]> = [];
    for (const p of list) {
      while (line.length > 1) {
        const a = line[line.length - 2], b = line[line.length - 1];
        if ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) > 0) break;
        line.pop();
      }
      line.push(p);
    }
    line.pop();
    return line;
  };
  const outline = [...side(sorted), ...side(sorted.reverse())];
  return outline.reduce((sum, a, i) => { const b = outline[(i + 1) % outline.length]; return sum + Math.hypot(a[0] - b[0], a[1] - b[1]); }, 0);
}

/**
 * A line through [height, value] pairs that never overshoots. It is sampled every 5 mm and then blurred over a few
 * centimetres, because polished metal shows the slightest change of pace as a ring.
 */
export function softCurve(pairs: Array<[number, number]>): (height: number) => number {
  const P = [...pairs].sort((a, b) => a[0] - b[0]), n = P.length, slope: number[] = [];
  for (let i = 0; i < n - 1; i++) slope.push((P[i + 1][1] - P[i][1]) / (P[i + 1][0] - P[i][0]));
  const lean = P.map((_, i) => !i || i === n - 1 || slope[i - 1] * slope[i] <= 0 ? 0 : 2 * slope[i - 1] * slope[i] / (slope[i - 1] + slope[i]));
  const at = (x: number) => {
    if (x <= P[0][0]) return P[0][1];
    if (x >= P[n - 1][0]) return P[n - 1][1];
    let i = 0;
    while (P[i + 1][0] < x) i++;
    const h = P[i + 1][0] - P[i][0], t = (x - P[i][0]) / h, u = 1 - t;
    return P[i][1] * u * u * (1 + 2 * t) + lean[i] * h * t * u * u + P[i + 1][1] * t * t * (3 - 2 * t) - lean[i + 1] * h * t * t * u;
  };
  const perMetre = 200, last = perMetre * 2, reach = 4;
  let table = Float64Array.from({ length: last + 2 }, (_, k) => at(k / perMetre));
  for (let pass = 0; pass < 3; pass++) {
    const sums = new Float64Array(last + 3);
    for (let k = 0; k < last + 2; k++) sums[k + 1] = sums[k] + table[k];
    table = table.map((_, k) => { const a = Math.max(0, k - reach), b = Math.min(last + 1, k + reach); return (sums[b + 1] - sums[a]) / (b - a + 1); });
  }
  return x => { const q = Math.min(last, Math.max(0, x * perMetre)), i = Math.floor(q); return table[i] + (table[i + 1] - table[i]) * (q - i); };
}
