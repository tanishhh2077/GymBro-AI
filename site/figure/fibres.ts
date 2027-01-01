/**
 * Which way the fibers run on every muscle. Each muscle is a set of bands between stations. On a limb a station is
 * [how far along the bone, first angle, last angle], with 0 in front and 90 on the outside. On the trunk it is two
 * points [x, y, x, y] on a standard figure, mirrored left and right. Then come where the tendon ends and begins again,
 * and the heights of any creases.
 */
import { clamp } from '../../src/body3d/matrix';
import type { BodyArrays, BodyHead } from './files';

type Band = readonly [stations: readonly (readonly number[])[], ends: number, begins: number, creases?: readonly number[]];
interface LimbMuscle { from: string; to: string; middle: number; bands: readonly Band[] }

const FOREARM = 81;
const LIMBS: Readonly<Record<number, LimbMuscle>> = {
  1: { from: 'Thigh', to: 'Shin', middle: 0, bands: [
    [[[.02, -10, 18], [.45, -25, 25], [.90, -10, 10]], .05, .90],
    [[[.08, 34, 85], [.5, 26, 100], [.95, 13, 40]], .04, .95],
    [[[.40, -30, -50], [.74, -24, -88], [.98, -12, -46]], .02, .96],
  ] },
  3: { from: 'Thigh', to: 'Shin', middle: 180, bands: [
    [[[.04, 180, 164], [.5, 178, 116], [1, 146, 118]], .08, .80],
    [[[.04, 183, 200], [.5, 181, 218], [1, 212, 232]], .08, .70],
    [[[.28, 214, 236], [.6, 219, 266], [1, 234, 258]], .06, .84],
  ] },
  4: { from: 'Shin', to: 'Foot', middle: 180, bands: [
    [[[-.02, 150, 174], [.20, 112, 179], [.47, 136, 177]], .05, .80],
    [[[-.02, 186, 210], [.22, 181, 246], [.51, 183, 224]], .05, .80],
    [[[.26, 96, 114], [.52, 112, 142], [.80, 162, 178]], .02, .70],
    [[[.26, 246, 266], [.54, 218, 250], [.80, 182, 198]], .02, .70],
  ] },
  7: { from: 'UpperArm', to: 'ForeArm', middle: 80, bands: [
    [[[-.26, -70, 30], [.08, -28, 44], [.56, 68, 78]], .05, .84],
    [[[-.26, 34, 116], [.08, 46, 112], [.58, 78, 88]], .05, .84],
    [[[-.26, 120, 215], [.08, 114, 186], [.56, 88, 100]], .05, .84],
  ] },
  8: { from: 'UpperArm', to: 'ForeArm', middle: 90, bands: [
    [[[.06, -24, 24], [.55, -52, 38], [1, -12, 12]], .05, .92],
    [[[.46, 44, 66], [.78, 42, 84], [1.04, 14, 38]], .04, .9],
    [[[.10, 112, 150], [.48, 88, 168], [.90, 160, 178]], .04, .78],
    [[[.08, 184, 220], [.48, 172, 264], [.90, 181, 200]], .04, .78],
    [[[.52, 268, 304], [.78, 216, 304], [1, 188, 222]], .05, .8],
  ] },
  81: { from: 'ForeArm', to: 'Hand', middle: 0, bands: [
    [[[-.16, 48, 76], [.20, 12, 62], [.92, 28, 44]], .05, .52],
    [[[-.04, 80, 108], [.28, 66, 124], [.96, 84, 112]], .08, .56],
    [[[0, 116, 150], [.28, 128, 172], [.96, 116, 146]], .08, .56],
    [[[0, -66, -40], [.28, -54, 8], [.96, -14, 14]], .07, .52],
    [[[0, -74, -112], [.28, -58, -112], [.96, -24, -56]], .07, .52],
    [[[0, -116, -160], [.28, -116, -184], [.96, -64, -112]], .07, .56],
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
    [[[.006, 1.375, .006, 1.490], [.070, 1.392, .070, 1.466], [.130, 1.405, .172, 1.438]], .08, .99],
    [[[.006, 1.170, .006, 1.365], [.045, 1.275, .062, 1.382], [.098, 1.385, .122, 1.402]], .08, .99],
    [[[.082, 1.290, .100, 1.392], [.130, 1.330, .140, 1.392], [.186, 1.360, .188, 1.388]], .01, .94],
    [[[.088, 1.255, .080, 1.284], [.140, 1.300, .130, 1.326], [.186, 1.335, .186, 1.355]], .01, .94],
    [[[.070, 1.000, .012, 1.215], [.128, 1.110, .070, 1.268], [.182, 1.300, .184, 1.330]], .10, .97],
    [[[.006, 1.170, .042, 1.180], [.006, 1.080, .056, 1.080], [.004, .950, .030, .950]], .04, .52],
  ],
  9: [
    [[[.003, 1.290, .078, 1.290], [.003, 1.100, .070, 1.100], [.003, .890, .024, .890]], .06, .88, [1.232, 1.172, 1.108]],
    [[[.170, 1.010, .150, 1.290], [.125, .960, .112, 1.225], [.066, .915, .080, 1.165]], .03, .84],
  ],
  2: [
    [[[.014, .925, .024, 1.070], [.085, .880, .100, 1.020], [.150, .810, .172, .955]], .10, .90],
    [[[.060, 1.085, .165, 1.075], [.100, 1.045, .172, 1.035], [.150, .985, .180, .975]], .06, .84],
  ],
};

const DEGREES = 180 / Math.PI, SAMPLES = 13;
type Triple = readonly number[];
const cross = (a: Triple, b: Triple) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: Triple, b: Triple) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

interface Found { across: number; along: number; off: number }
/** The fiber that passes nearest to a point, and how far along it the point is. */
function nearest(stations: readonly (readonly number[])[], x: number, y: number): Found {
  const last = stations.length - 1;
  let best = Infinity, across = 0, along = 0;
  const line = (k: number, w: number) => {
    const p = stations[k], q = stations[k + 1], ax = p[0] + (p[2] - p[0]) * w, ay = p[1] + (p[3] - p[1]) * w;
    return [ax, ay, q[0] + (q[2] - q[0]) * w - ax, q[1] + (q[3] - q[1]) * w - ay];
  };
  for (let i = 0; i < SAMPLES; i++) {
    const w = -.5 + 2 * i / (SAMPLES - 1);
    for (let k = 0; k < last; k++) {
      const [ax, ay, dx, dy] = line(k, w);
      let t = ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy);
      t = t < 0 && k ? 0 : t > 1 && k < last - 1 ? 1 : Math.max(t, -.4);
      const off = (ax + dx * t - x) ** 2 + (ay + dy * t - y) ** 2;
      if (off < best) { best = off; across = w; along = (k + t) / last; }
    }
  }
  // Between two sampled fibers, go by the signed distance to each.
  const side = (w: number) => {
    const [ax, ay, dx, dy] = line(Math.min(last - 1, Math.floor(clamp(along) * last)), w);
    return ((x - ax) * dy - (y - ay) * dx) / Math.hypot(dx, dy);
  };
  const h = 1 / (SAMPLES - 1), a = side(across - h), c = side(across + h);
  if (Math.abs(a - c) > 1e-6) across = Math.max(across - 2 * h, Math.min(across + 2 * h, across - h + 2 * h * a / (a - c)));
  return { across, along, off: Math.sqrt(best) };
}

/** Four numbers for each point of skin: its place across and along its muscle, how close the next band is, and how much is tendon. */
export function layFibres(head: BodyHead, { places, muscle }: BodyArrays): Float32Array<ArrayBuffer> {
  const { lo, hi, names, j1, n } = head, out = new Float32Array(n * 4), joint = (name: string) => j1[names.indexOf(name)];
  const scale = hi.map((h, i) => (h - lo[i]) / 65535), floor = j1[0][1], kx = joint('UpperArm_L')[0] / .2079, ky = (joint('Neck')[1] - floor) / .5594;
  const height = (y: number) => floor + (y - .9502) * ky;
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
  const fitted = new Map<number, readonly Band[]>();
  const fit = (id: number, make: () => readonly Band[]) => { const known = fitted.get(id) ?? make(); fitted.set(id, known); return known; };
  for (let i = 0; i < n; i++) {
    let id = muscle[i * 2 + 1];
    if (!id || id > 9 || !muscle[i * 2]) continue;
    const q = [0, 1, 2].map(a => places[i * 3 + a] * scale[a] + lo[a]), side = q[0] > 0 ? '_L' : '_R';
    if (id === 8) { const l = limb('ForeArm', 'Hand', side); if (dot(q.map((v, a) => v - l.at[a]), l.along) > -.012) id = FOREARM; }
    let x: number, y: number, bands: readonly Band[];
    const onLimb = LIMBS[id];
    if (onLimb) {
      const l = limb(onLimb.from, onLimb.to, side), v = q.map((c, a) => c - l.at[a]), radius = id === FOREARM || id === 8 ? .045 : id === 7 ? .055 : .065;
      let angle = Math.atan2(dot(v, l.out), dot(v, l.front)) * DEGREES;
      angle -= Math.round((angle - onLimb.middle) / 360) * 360;
      x = angle / DEGREES * radius; y = dot(v, l.along);
      bands = fit(id, () => onLimb.bands.map(([stations, a, c]) => [stations.map(([t, g, h]) => [g / DEGREES * radius, t * l.length, h / DEGREES * radius, t * l.length]), a, c]));
    } else {
      x = Math.abs(q[0]); y = q[1];
      bands = fit(id, () => TRUNK[id].map(([stations, a, c, creases]) => [stations.map(([g, h, u, v]) => [g * kx, height(h), u * kx, height(v)]), a, c, creases?.map(height)]));
    }
    let first = Infinity, second = Infinity, found: Found | undefined, chosen: Band | undefined;
    for (const band of bands) {
      const f = nearest(band[0], x, y), score = Math.abs(f.across - .5) * 2 + Math.max(0, f.off - .004) * 25 + Math.max(0, f.along - 1, -f.along) * 1.5;
      if (score < first) { second = first; first = score; found = f; chosen = band; } else if (score < second) second = score;
    }
    if (!found || !chosen) continue;
    const [, ends, begins, creases] = chosen;
    let tendon = Math.max(1 - found.along / ends, (found.along - begins) / (1 - begins));
    for (const crease of creases ?? []) tendon = Math.max(tendon, 1.05 - Math.abs(y - crease) / .007);
    out.set([first, y + x * .3, Math.min(second - first, creases || id === 5 || id === 6 ? x / .012 : 9, 1), clamp(tendon + .5)], i * 4);
  }
  return out;
}
