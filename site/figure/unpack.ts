/**
 * Opens the page's detailed figures. A figure is stored as a walk over its triangles: most steps are one of four moves
 * from an edge that is already known, and each new point is stored as how far it lands from where its neighbours say it
 * should. A lift is stored as how each joint moves, with small corrections on top.
 */
import type { BodyArrays, BodyHead, LiftArrays, LiftHead, RigHead } from './files';

type Doubles = Float64Array<ArrayBuffer>;
export interface Grown extends BodyArrays { head: BodyHead; guess: Int32Array; stand?: { places: Doubles; normals: Doubles; soft?: Doubles } }
export interface Rig { from: Uint32Array; joint: Uint8Array; share: Uint8Array }

/** The triangles and, for each point, the three known points that predict it: an edge and the point across from it. */
function trace(ops: Uint8Array, far: Uint8Array, points: number, triangles: number) {
  const index = new Uint32Array(triangles * 3), guess = new Int32Array(points * 3).fill(-1), most = triangles * 2 + 16;
  const point = new Uint32Array(most), next = new Uint32Array(most), before = new Uint32Array(most), across = new Uint32Array(most);
  const closed = new Uint8Array(most), stack = new Uint32Array(most);
  let edges = 0, q = 0, x = 0, top: number, known = 0;
  const reach = () => { let v = 0, shift = 0, byte; do { byte = far[x++]; v |= (byte & 127) << shift; shift += 7; } while (byte & 128); return known - v; };
  const edge = (v: number, o: number) => { point[edges] = v; across[edges] = o; return edges++; };
  const join = (a: number, b: number) => { next[a] = b; before[b] = a; };
  for (let k = 0; k < ops.length;) {
    // A fresh piece of surface starts with a whole triangle.
    const start = ops[k++] - 4, s = [0, 0, 0];
    for (let i = 0; i < 3; i++) {
      if (start >> i & 1) s[i] = reach(); else { guess[known * 3] = i ? s[i - 1] : known - 1; s[i] = known++; }
    }
    index[q++] = s[0]; index[q++] = s[1]; index[q++] = s[2];
    const a = edge(s[0], s[2]), b = edge(s[1], s[0]), d = edge(s[2], s[1]);
    join(a, b); join(b, d); join(d, a);
    stack[0] = d; stack[1] = b; stack[2] = a; top = 3;
    while (top) {
      const here = stack[--top];
      if (closed[here]) continue;
      const after = next[here], A = point[here], B = point[after], op = ops[k++];
      if (op === 1) { closed[here] = 1; continue; }
      index[q++] = B; index[q++] = A;
      if (op === 2) {
        const g = next[after];
        index[q++] = point[g]; closed[after] = 1; join(here, g); across[here] = B; stack[top++] = here;
      } else if (op === 3) {
        const r = before[here];
        index[q++] = point[r]; closed[here] = 1; join(r, after); across[r] = A; stack[top++] = r;
      } else {
        let v: number;
        if (op) v = reach(); else { v = known++; guess[v * 3] = A; guess[v * 3 + 1] = B; guess[v * 3 + 2] = across[here]; }
        index[q++] = v;
        const g = edge(v, A);
        across[here] = B; join(here, g); join(g, after); stack[top++] = here; stack[top++] = g;
      }
    }
  }
  return { index, guess };
}

/** Low bytes, then high bytes, back to signed steps. */
function steps(bytes: Uint8Array, at: number, points: number, size: number) {
  const out = new Int32Array(points * size), high = points * size;
  for (let c = 0; c < size; c++) for (let i = 0, p = at + c * points; i < points; i++, p++) {
    const v = bytes[p] | bytes[p + high] << 8;
    out[i * size + c] = v & 1 ? -(v + 1 >> 1) : v >> 1;
  }
  return out;
}
/** Adds each point's prediction back, in place: across the edge ('flat'), or halfway between two neighbours. */
function settle(out: Int32Array, guess: Int32Array, size: number, flat: boolean) {
  for (let i = 0, n = out.length / size; i < n; i++) {
    const a = guess[i * 3], b = guess[i * 3 + 1], d = guess[i * 3 + 2];
    if (a < 0) continue;
    for (let c = 0; c < size; c++) {
      const near = out[a * size + c];
      const v = out[i * size + c] + (b < 0 ? near : flat ? near + out[b * size + c] - out[d * size + c] : near + out[b * size + c] >> 1);
      out[i * size + c] = flat ? v & 65535 : v;
    }
  }
  return out;
}

function unit(v: Doubles) {
  for (let i = 0; i < v.length; i += 3) { const l = Math.sqrt(v[i] ** 2 + v[i + 1] ** 2 + v[i + 2] ** 2) || 1; v[i] /= l; v[i + 1] /= l; v[i + 2] /= l; }
  return v;
}
/** Which way the surface faces at each point, from its triangles. */
function facing(at: ArrayLike<number>, index: Uint32Array) {
  const out = new Float64Array(at.length);
  for (let i = 0; i < index.length; i += 3) {
    const a = index[i] * 3, b = index[i + 1] * 3, c = index[i + 2] * 3;
    const p = at[b] - at[a], q = at[b + 1] - at[a + 1], r = at[b + 2] - at[a + 2], u = at[c] - at[a], v = at[c + 1] - at[a + 1], w = at[c + 2] - at[a + 2];
    const x = q * w - r * v, y = r * u - p * w, z = p * v - q * u;
    for (const k of [a, b, c]) { out[k] += x; out[k + 1] += y; out[k + 2] += z; }
  }
  return out;
}
function soften(v: Doubles, index: Uint32Array) {
  const out = Float64Array.from(v);
  for (let i = 0; i < index.length; i += 3) {
    const a = index[i] * 3, b = index[i + 1] * 3, c = index[i + 2] * 3;
    for (let k = 0; k < 3; k++) { const s = v[a + k] + v[b + k] + v[c + k]; out[a + k] += s; out[b + k] += s; out[c + k] += s; }
  }
  return out;
}

export function growBody(head: BodyHead, bytes: Uint8Array): Grown {
  const { n } = head;
  let at = 0;
  const cut = (length: number) => bytes.subarray(at, at += length), take = (size: number) => { const out = steps(bytes, at, n, size); at += n * size * 2; return out; };
  const { index, guess } = trace(cut(head.ops), cut(head.ext), n, head.t);
  const places = settle(take(3), guess, 3, true), face = unit(facing(places, index)), lean = take(3), normals = new Int8Array(n * 3);
  for (let i = 0; i < normals.length; i++) normals[i] = lean[i] + Math.round(face[i] * 127);
  const small = (size: number, flat: boolean) => Uint8Array.from(settle(take(size), guess, size, flat));
  return { head, guess, index, places: Uint16Array.from(places), normals, skin: small(3, true), muscle: small(2, false), blend: small(2, false) };
}

export function readRig(head: RigHead, bytes: Uint8Array, guess: Int32Array): Rig {
  const { n, j } = head, shares = settle(steps(bytes, 0, n, j), guess, j, false), from = new Uint32Array(n + 1), joint: number[] = [], share: number[] = [];
  for (let i = 0; i < n; i++) {
    for (let k = 0; k < j; k++) { const v = shares[i * j + k]; if (v) { joint.push(k); share.push(v); } }
    from[i + 1] = joint.length;
  }
  return { from, joint: Uint8Array.from(joint), share: Uint8Array.from(share) };
}

/** Turns the direction or point (p, q, r) by the quaternion (x, y, z, w). */
function turn(out: Doubles, at: number, x: number, y: number, z: number, w: number, p: number, q: number, r: number) {
  const a = y * r - z * q + w * p, b = z * p - x * r + w * q, c = x * q - y * p + w * r;
  out[at] = p + 2 * (y * c - z * b); out[at + 1] = q + 2 * (z * a - x * c); out[at + 2] = r + 2 * (x * b - y * a);
}
/** Every point follows its joints, blended as whole turns (dual quaternions) so elbows and knees keep their shape. */
function follow(stand: NonNullable<Grown['stand']>, rig: Rig, pose: readonly number[][]) {
  const count = stand.places.length, places = new Float64Array(count), normals = new Float64Array(count), turns = new Float64Array(pose.length * 8);
  pose.forEach(([x, y, z, w, a, b, c], k) => turns.set([x, y, z, w,
    .5 * (a * w + b * z - c * y), .5 * (b * w + c * x - a * z), .5 * (c * w + a * y - b * x), -.5 * (a * x + b * y + c * z)], k * 8));
  const s = new Float64Array(8);
  for (let i = 0, o = 0; o < count; i++, o += 3) {
    s.fill(0);
    for (let k = rig.from[i]; k < rig.from[i + 1]; k++) { const share = rig.share[k], t = rig.joint[k] * 8; for (let e = 0; e < 8; e++) s[e] += share * turns[t + e]; }
    const l = Math.sqrt(s[0] ** 2 + s[1] ** 2 + s[2] ** 2 + s[3] ** 2);
    const x = s[0] / l, y = s[1] / l, z = s[2] / l, w = s[3] / l, a = s[4] / l, b = s[5] / l, c = s[6] / l, d = s[7] / l;
    turn(places, o, x, y, z, w, stand.places[o], stand.places[o + 1], stand.places[o + 2]);
    places[o] += 2 * (w * a - d * x + y * c - z * b); places[o + 1] += 2 * (w * b - d * y + z * a - x * c); places[o + 2] += 2 * (w * c - d * z + x * b - y * a);
    turn(normals, o, x, y, z, w, stand.normals[o], stand.normals[o + 1], stand.normals[o + 2]);
  }
  return { places, normals };
}
/** The surface's direction in a pose: from its triangles, or the standing direction turned the way the skin around it turned. */
function lean(places: Doubles, normals: Doubles, moved: Int32Array, body: Grown, stand: NonNullable<Grown['stand']>, fromShape: boolean) {
  const now = unit(soften(unit(facing(places, body.index)), body.index));
  if (fromShape) return now;
  const then = stand.soft ??= unit(soften(unit(facing(stand.places, body.index)), body.index)), out = Float64Array.from(normals);
  for (let o = 0; o < out.length; o += 3) {
    if (!(moved[o] || moved[o + 1] || moved[o + 2])) continue;
    const a = then[o], b = then[o + 1], c = then[o + 2], u = now[o], v = now[o + 1], w = now[o + 2];
    const x = b * w - c * v, y = c * u - a * w, z = a * v - b * u, q = 1 + a * u + b * v + c * w, l = Math.sqrt(x * x + y * y + z * z + q * q) || 1;
    turn(out, o, x / l, y / l, z / l, q / l, stand.normals[o], stand.normals[o + 1], stand.normals[o + 2]);
  }
  return out;
}

export function bendLift(head: LiftHead, bytes: Uint8Array, body: Grown, rig: Rig): LiftArrays {
  const { lo, hi } = body.head, count = head.n * 3, scale = [0, 1, 2].map(a => 65535 / (head.hi[a] - head.lo[a]));
  body.stand ??= { places: Float64Array.from(body.places, (v, i) => v / 65535 * (hi[i % 3] - lo[i % 3]) + lo[i % 3]), normals: unit(Float64Array.from(body.normals)) };
  const out: LiftArrays = { places: [], normals: [] };
  let at = 0, movedBefore: Int32Array | undefined, turnedBefore: Int32Array | undefined;
  // Each pose's corrections are stored as the change from the pose before it.
  const take = (before: Int32Array | undefined, guess?: Int32Array) => {
    const now = steps(bytes, at, head.n, 3);
    at += count * 2;
    if (guess) settle(now, guess, 3, false);
    if (before) for (let i = 0; i < count; i++) now[i] += before[i];
    return now;
  };
  for (const pose of head.pose) {
    const { places, normals } = follow(body.stand, rig, pose), moved = movedBefore = take(movedBefore, body.guess);
    for (let i = 0; i < count; i++) places[i] += moved[i] * head.step;
    const face = lean(places, normals, moved, body, body.stand, !!head.shape), turned = turnedBefore = take(turnedBefore);
    for (let i = 0; i < count; i++) face[i] += turned[i] * head.nstep;
    unit(face);
    out.places.push(Uint16Array.from(places, (v, i) => Math.max(0, Math.min(65535, Math.round((v - head.lo[i % 3]) * scale[i % 3])))));
    out.normals.push(Int8Array.from(face, v => Math.round(v * 127)));
  }
  return out;
}
