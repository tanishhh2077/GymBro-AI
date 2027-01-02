/** Which points a triangle list joins, and how much of each may move: 0 stays fixed. */
export interface Surface { points: Float32Array; corners: ArrayLike<number>; free: Float32Array }
export type Spread = (values: Float32Array) => Float32Array;

/**
 * Spreads values over the skin by about `distance` metres, as far as `free` lets them. It is solved as heat flowing through
 * the surface, which treats fine and coarse parts of the mesh alike. Averaging neighbours does not: it left a ring wherever
 * the mesh was denser, as at the clothing edges.
 */
export function heatSpread({ points: X, corners, free }: Surface, distance: number): Spread {
  const index = new Int32Array(free.length).fill(-1), back: number[] = [], T: number[] = [], t = distance ** 2;
  const local = (i: number) => { if (index[i] < 0) { index[i] = back.length; back.push(i); } return index[i]; };
  for (let i = 0; i < corners.length; i += 3) {
    const a = corners[i], b = corners[i + 1], c = corners[i + 2];
    if (a !== b && b !== c && a !== c && (free[a] > 0 || free[b] > 0 || free[c] > 0)) T.push(local(a), local(b), local(c));
  }
  const n = back.length, area = new Float32Array(n), edges = new Map<number, number>();
  // Each edge once, with how well heat crosses it.
  for (let i = 0; i < T.length; i += 3) {
    const a = back[T[i]] * 3, b = back[T[i + 1]] * 3, c = back[T[i + 2]] * 3;
    const ux = X[b] - X[a], uy = X[b + 1] - X[a + 1], uz = X[b + 2] - X[a + 2], wx = X[c] - X[a], wy = X[c + 1] - X[a + 1], wz = X[c + 2] - X[a + 2];
    const size = Math.hypot(uy * wz - uz * wy, uz * wx - ux * wz, ux * wy - uy * wx) || 1e-12;
    const uu = ux * ux + uy * uy + uz * uz, ww = wx * wx + wy * wy + wz * wz, uw = ux * wx + uy * wy + uz * wz, slopes = [uw, uu - uw, ww - uw];
    for (let e = 0; e < 3; e++) {
      area[T[i + e]] += size / 6;
      const p = T[i + (e + 1) % 3], q = T[i + (e + 2) % 3], key = p < q ? p * n + q : q * n + p;
      const flow = Math.min(8, Math.max(.02, slopes[e] / size)) * .5 * t * Math.min(free[back[p]], free[back[q]]);
      if (flow > 0) edges.set(key, (edges.get(key) ?? 0) + flow);
    }
  }
  const count = edges.size, P = new Int32Array(count), Q = new Int32Array(count), W = new Float32Array(count), own = area.slice();
  let e = 0;
  for (const [key, flow] of edges) { P[e] = Math.floor(key / n); Q[e] = key % n; W[e] = flow; own[P[e]] += flow; own[Q[e]] += flow; e++; }
  for (let i = 0; i < n; i++) if (!own[i]) own[i] = 1e-12;
  const times = (x: Float32Array, out: Float32Array) => {
    for (let i = 0; i < n; i++) out[i] = own[i] * x[i];
    for (let k = 0; k < count; k++) { out[P[k]] -= W[k] * x[Q[k]]; out[Q[k]] -= W[k] * x[P[k]]; }
    return out;
  };
  // Conjugate gradients.
  return values => {
    const x = Float32Array.from(back, i => values[i]), r = times(x, new Float32Array(n)), z = new Float32Array(n), p = new Float32Array(n), q = new Float32Array(n);
    let rz = 0;
    for (let i = 0; i < n; i++) { r[i] = area[i] * x[i] - r[i]; p[i] = z[i] = r[i] / own[i]; rz += r[i] * z[i]; }
    const end = rz * 1e-4;
    for (let round = 0; round < 120 && rz > end; round++) {
      times(p, q);
      let pq = 0;
      for (let i = 0; i < n; i++) pq += p[i] * q[i];
      const step = rz / pq, last = rz;
      rz = 0;
      for (let i = 0; i < n; i++) { x[i] += step * p[i]; r[i] -= step * q[i]; z[i] = r[i] / own[i]; rz += r[i] * z[i]; }
      for (let i = 0; i < n; i++) p[i] = z[i] + rz / last * p[i];
    }
    const out = Float32Array.from(values);
    back.forEach((i, k) => { out[i] = x[k]; });
    return out;
  };
}

/** Makes every triple one unit long, in place. */
export function unit<A extends Float32Array | Float64Array>(values: A): A {
  for (let i = 0; i < values.length; i += 3) {
    const l = Math.hypot(values[i], values[i + 1], values[i + 2]) || 1;
    values[i] /= l; values[i + 1] /= l; values[i + 2] /= l;
  }
  return values;
}
/** Which way the surface faces at each point, from its triangles. */
export function facing(X: Float32Array, corners: ArrayLike<number>): Float32Array {
  const out = new Float64Array(X.length);
  for (let i = 0; i < corners.length; i += 3) {
    const a = corners[i] * 3, b = corners[i + 1] * 3, c = corners[i + 2] * 3;
    const p = X[b] - X[a], q = X[b + 1] - X[a + 1], r = X[b + 2] - X[a + 2], u = X[c] - X[a], v = X[c + 1] - X[a + 1], w = X[c + 2] - X[a + 2];
    const x = q * w - r * v, y = r * u - p * w, z = p * v - q * u;
    for (const at of [a, b, c]) { out[at] += x; out[at + 1] += y; out[at + 2] += z; }
  }
  return Float32Array.from(unit(out));
}
