/**
 * Which way the fibers run on every muscle. Each muscle is a set of bands between stations. On a limb a station is
 * [how far along the bone, first angle, last angle], with 0 in front and 90 on the outside. On the trunk it is two
 * points [x, y, x, y] on a standard figure, mirrored left and right. Then come where the tendon ends and begins again
 * (0 and 1 for none), and the heights of any creases.
 */
import { clamp, mix } from './matrix';

/** What is needed to know of a figure: its joints, and where each point of its skin is. */
export interface FibreFigure { readonly n: number; readonly names: readonly string[]; readonly j1: readonly (readonly number[])[]; readonly lo: readonly number[]; readonly hi: readonly number[] }

type Band = readonly [stations: readonly (readonly number[])[], ends: number, begins: number, creases?: readonly number[]];
interface LimbMuscle { from: string; to: string; middle: number; bands: readonly Band[] }

const FOREARM = 81;
const LIMBS: Readonly<Record<number, LimbMuscle>> = {
  1: { from: 'Thigh', to: 'Shin', middle: 0, bands: [
    [[[.02, -10, 18], [.45, -25, 25], [.90, -10, 10]], .05, .90],
    [[[.08, 34, 85], [.5, 26, 100], [.97, 13, 40]], .04, .84],
    [[[.40, -30, -50], [.74, -24, -88], [1, -12, -46]], .02, .84],
  ] },
  3: { from: 'Thigh', to: 'Shin', middle: 180, bands: [
    [[[.04, 180, 164], [.5, 178, 116], [1, 146, 118]], .08, .80],
    [[[.04, 183, 200], [.5, 181, 218], [1, 212, 232]], .08, .70],
    [[[.28, 214, 236], [.6, 219, 266], [1, 234, 258]], .06, .84],
  ] },
  4: { from: 'Shin', to: 'Foot', middle: 180, bands: [
    [[[-.02, 150, 174], [.20, 112, 179], [.47, 136, 177]], .05, .80],
    [[[-.02, 186, 210], [.22, 181, 246], [.51, 183, 224]], .05, .80],
    [[[.26, 96, 114], [.52, 112, 142], [.84, 158, 178]], .02, .42],
    [[[.26, 246, 266], [.54, 218, 250], [.84, 182, 202]], .02, .42],
  ] },
  7: { from: 'UpperArm', to: 'ForeArm', middle: 80, bands: [
    [[[-.26, -70, 30], [.08, -28, 44], [.56, 68, 78]], .04, .90],
    [[[-.26, 34, 116], [.08, 46, 112], [.58, 78, 88]], .04, .90],
    [[[-.26, 120, 215], [.08, 114, 186], [.56, 88, 100]], .04, .90],
  ] },
  8: { from: 'UpperArm', to: 'ForeArm', middle: 90, bands: [
    [[[.06, -24, 24], [.55, -52, 38], [1, -12, 12]], .05, .92],
    [[[.42, 50, 72], [.78, 42, 84], [1.04, 14, 38]], .04, .9],
    [[[.10, 112, 150], [.48, 88, 168], [1.06, 158, 178]], .04, .68],
    [[[.08, 184, 220], [.48, 172, 264], [1.06, 181, 200]], .04, .68],
    [[[.52, 268, 304], [.78, 216, 304], [1, 188, 222]], .05, .8],
    [[[.53, 82, 92], [.84, 78, 138], [1.10, 52, 150]], .10, .86],
  ] },
  81: { from: 'ForeArm', to: 'Hand', middle: 0, bands: [
    [[[-.16, 48, 76], [.20, 12, 62], [.92, 28, 44]], .05, .52],
    [[[-.04, 80, 108], [.28, 66, 124], [.96, 84, 112]], .05, .56],
    [[[-.05, 116, 168], [.28, 128, 172], [.96, 116, 146]], .05, .56],
    [[[0, -66, -40], [.28, -54, 8], [.96, -14, 14]], .07, .52],
    [[[0, -74, -112], [.28, -58, -112], [.96, -24, -56]], .07, .52],
    [[[-.05, -116, -184], [.28, -116, -184], [.96, -64, -112]], .07, .56],
  ] },
};
const TRUNK: Readonly<Record<number, readonly Band[]>> = {
  5: [
    [[[.020, 1.432, .115, 1.448], [.100, 1.395, .150, 1.415], [.188, 1.362, .190, 1.378]], .04, .95],
    [[[.012, 1.275, .012, 1.425], [.090, 1.305, .100, 1.392], [.188, 1.338, .188, 1.360]], .07, .95],
    [[[.045, 1.235, .014, 1.262], [.110, 1.275, .090, 1.300], [.188, 1.325, .188, 1.336]], .08, .95],
  ],
  6: [
    [[[.006, 1.495, .006, 1.640], [.065, 1.470, .060, 1.545], [.170, 1.440, .185, 1.468]], .05, .95],
    [[[.006, 1.375, .006, 1.490], [.070, 1.392, .070, 1.466], [.150, 1.412, .172, 1.438]], .08, .86],
    [[[.006, 1.170, .006, 1.365], [.050, 1.278, .058, 1.384], [.112, 1.384, .106, 1.398]], .08, .92],
    [[[.082, 1.290, .104, 1.398], [.130, 1.330, .145, 1.404], [.200, 1.360, .200, 1.400]], .16, 1],
    [[[.088, 1.255, .080, 1.284], [.140, 1.300, .130, 1.326], [.205, 1.330, .205, 1.358]], .10, 1],
    [[[.070, 1.000, .012, 1.215], [.128, 1.110, .070, 1.268], [.212, 1.270, .205, 1.330]], .10, 1],
    [[[.006, 1.230, .010, 1.230], [.006, 1.090, .046, 1.090], [.004, .950, .030, .950]], 0, .70],
  ],
  9: [
    [[[.003, 1.290, .078, 1.290], [.003, 1.100, .070, 1.100], [.003, .890, .024, .890]], .06, .88, [1.232, 1.172, 1.108]],
    [[[.235, 1.030, .225, 1.215], [.125, .960, .118, 1.205], [.066, .915, .080, 1.185]], .03, .90],
    [[[.122, 1.320, .078, 1.320], [.118, 1.260, .079, 1.260], [.118, 1.212, .080, 1.194]], .05, 1],
    [[[.215, 1.222, .215, 1.250], [.165, 1.214, .165, 1.240], [.122, 1.202, .120, 1.220]], .05, .92],
    [[[.215, 1.254, .215, 1.282], [.165, 1.244, .165, 1.271], [.120, 1.226, .118, 1.244]], .05, .92],
    [[[.215, 1.286, .215, 1.314], [.165, 1.275, .165, 1.302], [.118, 1.250, .117, 1.268]], .05, .92],
    [[[.215, 1.318, .215, 1.350], [.165, 1.306, .165, 1.338], [.117, 1.274, .117, 1.300]], .05, .92],
  ],
  2: [
    [[[.014, .925, .024, 1.070], [.085, .880, .100, 1.020], [.150, .810, .172, .955]], .10, .90],
    [[[.060, 1.085, .165, 1.075], [.100, 1.045, .172, 1.035], [.150, .985, .180, .975]], .06, .84],
  ],
};

const DEGREES = 180 / Math.PI;
type Triple = readonly number[];
const cross = (a: Triple, b: Triple) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: Triple, b: Triple) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** The muscles in the order of the chart's sheets. Sheet 0 is empty, for skin without muscle. */
const SHEETS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, FOREARM];
/** How many spots a sheet has across and up. */
export const CHART = { wide: 224, high: 224, sheets: SHEETS.length };
/** Radius and length in metres, so that distances on a limb mean the same as on the trunk. */
const SIZES: Readonly<Record<number, readonly [number, number]>> = { 1: [.065, .42], 3: [.065, .42], 4: [.065, .41], 7: [.055, .28], 8: [.045, .28], [FOREARM]: [.045, .25] };
const STEPS = 3, TRIES = 7;
/** How far outside a band it can still be the nearest one, in metres. */
const REACH = .09;

/** Where the middle of the body is on a trunk sheet. Left and right share the sheet, folded there. */
export const FOLD = .1;
/** Whether a sheet is one of those. */
export const folded = (sheet: number) => !LIMBS[SHEETS[sheet]];

/** A limb's sheet goes all the way around and this much further, so that both its ends show the same. */
export const TURN = 1.05;

/** What a sheet covers: on the trunk metres on the standard figure, on a limb degrees from its middle and the share of the bone. */
const covers = new Map(SHEETS.slice(1).map(id => {
  const limb = LIMBS[id], xs: number[] = [], ys: number[] = [], edge = limb ? [0, .12] : [.05, .05];
  for (const [stations] of limb?.bands ?? TRUNK[id]) for (const s of stations) if (limb) { xs.push(s[1] - limb.middle, s[2] - limb.middle); ys.push(s[0]); } else { xs.push(s[0], s[2]); ys.push(s[1], s[3]); }
  const right = limb ? 180 * TURN : Math.max(...xs) + edge[0];
  return [id, [limb ? -right : -right * FOLD / (1 - FOLD), right, Math.min(...ys) - edge[1], Math.max(...ys) + edge[1]]] as const;
}));

/** Extra stations between the given ones, so that fibers bend softly instead of at a corner. */
function soften(stations: readonly (readonly number[])[]): readonly (readonly number[])[] {
  if (stations.length < 3) return stations;
  const out = [];
  for (let k = 0; k < stations.length - 1; k++) for (let i = 0; i < STEPS; i++) {
    const t = i / STEPS, p = stations[k], q = stations[k + 1], o = stations[k - 1] ?? p.map((v, a) => 2 * v - q[a]), r = stations[k + 2] ?? q.map((v, a) => 2 * v - p[a]);
    out.push(p.map((v, a) => v + .5 * t * (q[a] - o[a] + t * (2 * o[a] - 5 * v + 4 * q[a] - r[a] + t * (3 * (v - q[a]) + r[a] - o[a])))));
  }
  return [...out, stations[stations.length - 1]];
}

/** How far a spot is from the middle of a band: 1 at its sides, and more beyond its ends. */
const apartFrom = (across: number, along: number) => Math.abs(across - .5) * 2 + Math.max(0, along - 1, -along) * 4;

/** The fiber that passes through a spot, or the nearest one, and how far along it the spot is. Reused, since a chart asks for it half a million times. */
const spot = { across: 0, along: 0, off: 0 };
function fiberAt(stations: readonly (readonly number[])[], x: number, y: number) {
  const last = stations.length - 1;
  let nearest = Infinity;
  // Between two stations the fibers are straight lines, so the one through the spot is the answer of a quadratic.
  for (let k = 0; k < last; k++) {
    const p = stations[k], q = stations[k + 1], ax = x - p[0], ay = y - p[1], bx = p[2] - p[0], by = p[3] - p[1], cx = q[0] - p[0], cy = q[1] - p[1], dx = q[2] - q[0] - bx, dy = q[3] - q[1] - by;
    const a = by * dx - bx * dy, b = ax * dy - bx * cy - ay * dx + by * cx, c = ax * cy - ay * cx, root = b * b - 4 * a * c;
    if (root < 0) continue;
    const half = -.5 * (b + (b < 0 ? -1 : 1) * Math.sqrt(root));
    for (let i = 0; i < 2; i++) {
      const w = i ? c / half : half / a;
      if (!(w >= -1 && w <= 2)) continue;
      const lx = cx + dx * w, ly = cy + dy * w, t = ((ax - bx * w) * lx + (ay - by * w) * ly) / (lx * lx + ly * ly);
      // Where a band bends, its outer side opens a small gap between two pieces, so each reaches a little further.
      if (t < (k ? -.6 : -6) || t > (k < last - 1 ? 1.6 : 7)) continue;
      const along = (k + t) / last, far = apartFrom(w, along) + Math.max(0, k ? -t : 0, k < last - 1 ? t - 1 : 0);
      if (far < nearest) { nearest = far; spot.across = w; spot.along = along; spot.off = 0; }
    }
  }
  if (nearest < Infinity) return;
  for (let i = 0; i < TRIES; i++) for (let k = 0; k < last; k++) {
    const w = -.5 + 2 * i / (TRIES - 1), p = stations[k], q = stations[k + 1], ax = p[0] + (p[2] - p[0]) * w, ay = p[1] + (p[3] - p[1]) * w, dx = q[0] + (q[2] - q[0]) * w - ax, dy = q[1] + (q[3] - q[1]) * w - ay;
    const t = clamp(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)), off = (ax + dx * t - x) ** 2 + (ay + dy * t - y) ** 2;
    if (off < nearest) { nearest = off; spot.across = w; spot.along = (k + t) / last; }
  }
  spot.off = Math.sqrt(nearest);
}

/**
 * The fibers as pictures, one sheet for each muscle, the same for both figures: the place across the muscle, how close
 * the next band is, and how much is tendon. The skin looks them up at every pixel. Stored at the points of the skin
 * instead, the fine lines broke at the edge of every triangle.
 */
export function drawChart(): Float32Array<ArrayBuffer> {
  const chart = new Float32Array(CHART.wide * CHART.high * CHART.sheets * 4);
  for (let sheet = 0; sheet < CHART.sheets; sheet++) drawSheet(sheet, chart);
  return chart;
}
/** One sheet of it, for who would rather draw them one by one than stall the screen. */
export function drawSheet(sheet: number, out: Float32Array) {
  const { wide, high } = CHART, id = SHEETS[sheet];
  if (!id) return;
  const limb = LIMBS[id], [x0, x1, y0, y1] = covers.get(id)!, [radius, length] = SIZES[id] ?? [1, 1], sx = limb ? radius / DEGREES : 1;
  const around = limb ? [-360, 0, 360] : [0], bands = around.flatMap(more => (limb?.bands ?? TRUNK[id]).map(([given, ends, begins, creases], band) => {
    const stations = soften(given.map(s => limb ? [(s[1] - limb.middle + more) * sx, s[0] * length, (s[2] - limb.middle + more) * sx, s[0] * length] : s));
    const xs = stations.flatMap(s => [s[0], s[2]]), ys = stations.flatMap(s => [s[1], s[3]]);
    return { band, ends, begins, creases, stations, left: Math.min(...xs) - REACH, right: Math.max(...xs) + REACH, low: Math.min(...ys) - REACH, top: Math.max(...ys) + REACH };
  })), near = bands.filter(b => b.right > x0 * sx && b.left < x1 * sx);
  for (let row = 0; row < high; row++) for (let column = 0; column < wide; column++) {
    const x = (x0 + (x1 - x0) * (column + .5) / wide) * sx, y = (y0 + (y1 - y0) * (row + .5) / high) * length;
    let first = Infinity, second = Infinity, across = 0, tendon = 0, other = 0;
    // Only the bands close by are worth a look, unless there are none.
    for (let reach = 0; reach < 2 && first === Infinity; reach++) for (let at = 0; at < near.length; at++) {
      const { stations, ends, begins, creases, left, right, low, top, band } = near[at], f = spot;
      if (!reach && (x < left || x > right || y < low || y > top)) continue;
      fiberAt(stations, x, y);
      const score = apartFrom(f.across, f.along) + Math.max(0, f.off - .004) * 25;
      if (score >= second) continue;
      // On a limb the tendon reaches highest in the middle of its muscle, like a tongue.
      const short = limb ? 1 - .5 * Math.min(1, (f.across * 2 - 1) ** 2) : 1, last = (1 - begins) * short;
      let end = Math.max(ends ? 1 - f.along / (ends * short) : -1, last ? (f.along - 1 + last) / last : -1);
      for (const crease of creases ?? []) end = Math.max(end, 1.05 - Math.abs(y - crease) / .007);
      end = clamp(end + .5);
      if (score < first) { second = first; other = tendon; first = score; tendon = end; across = f.across * 2 + band * .6; } else { second = score; other = end; }
    }
    // Where two bands meet, their tendons run into each other.
    const apart = second - first, middle = id === 5 || id === 6 || id === 9 ? Math.max(0, x) / .012 : 9;
    // Above the thigh, and between the legs, the bands run out and would fold over each other, so the lines fade there.
    const up = y / length, inner = clamp((x / sx + 40) / 20), drawn = id === 1 ? clamp((up + .10) / .12) * mix(inner, 1, clamp((up - .34) / .12)) : 1;
    out.set([across, Math.min(apart, middle, 1), mix(other, tendon, .5 + Math.min(apart, 1) / 2), drawn], (sheet * high * wide + row * wide + column) * 4);
  }
}

/** How far around a point to look for other muscles, in metres, and how far past its muscle the red can still be seen. */
const AROUND = .026, PAST = .03;
/**
 * Which sheet goes first where two muscles meet. A muscle that keeps its turn with all its neighbors has unbroken fibers
 * where three meet. They cannot all keep it, so this order leaves the breaks in the armpit and under the shorts.
 */
const FIRST = [0, 7, 9, 1, 4, 8, 10, 2, 3, 6, 5];
/** An arm hangs close to the trunk and the thigh without growing into them, so
 * by itself it shares an edge only with its own parts. Where the skin does join them, in the armpit, the shoulder goes first. */
const meets = (one: number, two: number) => { const near = Math.min(one, two), far = Math.max(one, two); return far < 8 || far === 9 && near < 7 || far === 8 && near === 7 || far === 10 && near === 8; };

/**
 * Where each point of skin is on the chart. Near the edge between two muscles a point has a place on the sheets of both,
 * in the order of FIRST, and a number from -1 (all the first) to 1 (all the second), so that the edge can be drawn
 * smoothly through the middle of a triangle. To fit four numbers for each point, the first place holds its sheet and
 * that number too, in steps of 8, and the second place holds its sheet.
 */
export function layFibres(head: FibreFigure, places: Uint16Array, muscle: Uint8Array, index: Uint32Array): Float32Array<ArrayBuffer> {
  const { lo, hi, names, j1, n } = head, out = new Float32Array(n * 4), joint = (name: string) => j1[names.indexOf(name)];
  const scale = hi.map((h, i) => (h - lo[i]) / 65535), floor = j1[0][1], kx = joint('UpperArm_L')[0] / .2079, ky = (joint('Neck')[1] - floor) / .5594;
  const limbs = new Map<string, { at: Triple; along: Triple; length: number; front: Triple; out: Triple }>();
  const limb = (from: string, to: string, side: string) => {
    const key = from + side, known = limbs.get(key);
    if (known) return known;
    const at = joint(from + side), d = joint(to + side).map((v, i) => v - at[i]), length = Math.hypot(...d), along = d.map(v => v / length);
    const f = [-along[0] * along[2], -along[1] * along[2], 1 - along[2] * along[2]], l = Math.hypot(...f), front = f.map(v => v / l);
    const o = cross(along, front), flip = o[0] * (side === '_L' ? 1 : -1) < 0 ? -1 : 1, made = { at, along, length, front, out: o.map(v => v * flip) };
    limbs.set(key, made);
    return made;
  };
  const at = new Float32Array(n * 3).map((_, i) => places[i] * scale[i % 3] + lo[i % 3]), own = new Uint8Array(n), cells = new Map<number, number[]>();
  const cell = (i: number, x = 0, y = 0, z = 0) => ((Math.floor(at[i * 3] / PAST) + x + 64) * 256 + Math.floor(at[i * 3 + 1] / PAST) + y + 64) * 256 + Math.floor(at[i * 3 + 2] / PAST) + z + 64;
  for (let i = 0; i < n; i++) {
    let id = muscle[i * 2 + 1];
    if (!id || id > 9) continue;
    if (id === 8) { const l = limb('ForeArm', 'Hand', at[i * 3] > 0 ? '_L' : '_R'); if (dot([0, 1, 2].map(a => at[i * 3 + a] - l.at[a]), l.along) > -.012) id = FOREARM; }
    own[i] = SHEETS.indexOf(id);
    const key = cell(i), list = cells.get(key);
    if (list) list.push(i); else cells.set(key, [i]);
  }
  const placed = (i: number, sheet: number) => {
    const id = SHEETS[sheet], onLimb = LIMBS[id], [x0, x1, y0, y1] = covers.get(id)!;
    let u: number, v: number;
    if (onLimb) {
      const l = limb(onLimb.from, onLimb.to, at[i * 3] > 0 ? '_L' : '_R'), from = [0, 1, 2].map(a => at[i * 3 + a] - l.at[a]);
      u = Math.atan2(dot(from, l.out), dot(from, l.front)) * DEGREES - onLimb.middle; u -= Math.round(u / 360) * 360;
      v = dot(from, l.along) / l.length;
    } else { u = at[i * 3] / kx; v = .9502 + (at[i * 3 + 1] - floor) / ky; }
    return [(u - x0) / (x1 - x0), (v - y0) / (y1 - y0)].map(c => Math.max(-3.9, Math.min(3.9, c)));
  };
  // Which other sheets a point of skin is joined to, one bit each.
  const joined = new Uint16Array(n);
  for (let i = 0; i < index.length; i += 3) {
    const all = 1 << own[index[i]] | 1 << own[index[i + 1]] | 1 << own[index[i + 2]];
    for (let k = 0; k < 3; k++) joined[index[i + k]] |= all;
  }
  const weights = new Float64Array(SHEETS.length), touching = new Uint16Array(SHEETS.length);
  for (let i = 0; i < n; i++) {
    if (!own[i] && muscle[i * 2 + 1] > 9) continue;
    // The edge between two muscles steps from point to point of the skin. What most of the skin around a point belongs
    // to is a smoother edge. Skin just past a muscle counts as it too, so that its fibers run out instead of breaking off.
    weights.fill(0); touching.fill(0);
    let nearest = PAST * PAST, one = 0, two = 0;
    for (let x = -1; x < 2; x++) for (let y = -1; y < 2; y++) for (let z = -1; z < 2; z++) for (const j of cells.get(cell(i, x, y, z)) ?? []) {
      const d = (at[i * 3] - at[j * 3]) ** 2 + (at[i * 3 + 1] - at[j * 3 + 1]) ** 2 + (at[i * 3 + 2] - at[j * 3 + 2]) ** 2;
      if (d < nearest) { nearest = d; one = own[j]; }
      if (d < AROUND * AROUND) { weights[own[j]] += (1 - d / AROUND / AROUND) ** 2; for (let sheet = 1; sheet < touching.length; sheet++) if (joined[j] >> sheet & 1) touching[sheet] |= joined[j]; }
    }
    if (!one) continue;
    // An arm at rest all but touches the ribs. It has no say in whose skin that is, nor the ribs in the arm's, or its red spills onto them.
    const mine = own[i] || one, arm = (sheet: number) => sheet === 8 || sheet === 10, apart = (sheet: number) => mine !== 7 && sheet !== 7 && arm(sheet) !== arm(mine);
    for (let sheet = 1; sheet < weights.length; sheet++) if (apart(sheet) && !(touching[mine] >> sheet & 1)) weights[sheet] = 0;
    if (own[i]) one = own[i];
    for (let sheet = 1; sheet < weights.length; sheet++) if (weights[sheet] > weights[one] && !apart(sheet)) one = sheet;
    for (let sheet = 1; sheet < weights.length; sheet++) if (sheet !== one && weights[sheet] > weights[two] && (meets(one, sheet) || (one !== 8 && !weights[7] && touching[one] >> sheet & 1))) two = sheet;
    const [first, second] = two ? FIRST.indexOf(one) < FIRST.indexOf(two) ? [one, two] : [two, one] : [one, one], side = two ? (weights[second] - weights[first]) / (weights[second] + weights[first]) : 1;
    const [u, v] = placed(i, first), [u2, v2] = placed(i, second);
    out.set([u + first * 8, v + Math.round((side + 1) * 100) * 8, u2 + second * 8, v2], i * 4);
  }
  return out;
}
