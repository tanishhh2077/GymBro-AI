import type { Figure, FigureArray, FigureHead, Opened, Vec3 } from '../figureFile';
import { facing, heatSpread, unit, type Spread } from './heat';
import { softCurve, tapeLength } from './tapeLine';
import { bodyFat, expectTapes, notThinner, TAPES, type Growth, type Measures, type Tape, type TapeValues } from './tapes';

const smooth = (a: number, b: number, x: number) => { x = Math.min(1, Math.max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); };
const bump = (x: number, centre: number, width: number) => Math.exp(-(((x - centre) / width) ** 2));
const between = (low: number, high: number, x: number) => Math.max(low, Math.min(high, x));

/**
 * Heights on the standing figure, in metres: where each tape goes, and the landmarks between them. `lean` is the body fat
 * the sculpted figure looks like. A new sculpture needs these checked again.
 */
const PLACES = {
  male: { neck: 1.515, trap: 1.462, shoulders: 1.36, chest: 1.33, waist: 1.07, narrow: 1.085, hips: .825, crotch: .795, thigh: .755, knee: .50, calf: .345, ankle: .13, delt: 1.36, arm: 1.235, elbow: 1.12, forearm: 1.05, wrist: .885, jaw: 1.60, top: 1.76, bust: 1.28, lean: 13 },
  female: { neck: 1.41, trap: 1.352, shoulders: 1.285, chest: 1.215, waist: .995, narrow: 1.05, hips: .785, crotch: .755, thigh: .72, knee: .465, calf: .33, ankle: .115, delt: 1.27, arm: 1.16, elbow: 1.04, forearm: .985, wrist: .80, jaw: 1.49, top: 1.64, bust: 1.205, lean: 21 },
};
type RingName = Tape | 'narrow';
/** How much each tape stretches the skin under it, as a share, and how much broader the shoulders are, in metres. */
type Amounts = Omit<TapeValues, 'shoulders'> & { broad: number };
interface Frame { scale: number; crown: number; face: number }
interface Settings extends Frame {
  amounts: Amounts; soft: number; keep: number; turn: number; shift: number; stride: number; hand: number;
  trunk: (y: number) => number; leg: (y: number) => number; limb: (y: number) => number;
}
interface Solved { want: TapeValues; settings: Settings; height: number; held: boolean }
/** Points to move: where they are, what fat hides, and how much they belong to an arm, a hand and the head. */
interface Points { n: number; X: Float32Array; D: Float32Array; arm: Float32Array; head: Float32Array; hand?: Float32Array; skin?: Uint8Array; out: Float32Array }
interface Ring extends Points { slope: readonly [number, number] }

/** A figure in someone's shape, ready for `BodyStage.reshape`. Lengths are in metres. */
export interface BodyShape {
  places: Float32Array; facing: Int8Array; shade: Uint8Array; joints: Vec3[];
  /** Height in metres. */
  tall: number;
  /** Every tape in centimetres, the missing ones estimated. */
  tapes: TapeValues;
  /** An estimate in percent, off by about 4 points either way. Ask before showing it. */
  fat: number;
  /** True when the numbers were thinner than the figure is drawn. */
  held: boolean;
}
/** The parts of a figure file the reshaping reads. */
export type FigureParts = Pick<FigureHead, 'points' | 'lo' | 'hi' | 'names' | 'j1' | 'lists'>;

/**
 * Turns measurements into a body. Every measurement is a tape around the figure: the surface under it moves in or out until
 * the tape reads the right number, and the skin between two tapes follows smoothly. The hands move in one piece with the
 * wrists, so fingers never bend. Opening one takes a few hundred milliseconds; each `fit` after that takes far less.
 */
export class Reshaper {
  private readonly K: typeof PLACES.male;
  private readonly n: number;
  private readonly X: Float32Array;
  /** What body fat hides: the step from a smoother copy of the surface to the sculpted one. */
  private D!: Float32Array;
  /** How far each point may soften. The face, hands and feet keep their detail. */
  private free: Float32Array;
  private evenly!: Spread;
  private softShade!: Uint8Array;
  /** The sculpture's own shade, without the dark left where a resting hand nearly touched the thigh. */
  private readonly ownShade: Uint8Array;
  private readonly skin: Uint8Array;
  private readonly corners: Uint32Array;
  /** One closed surface, for measuring; `corners` joins the coarser lists of the same points too. */
  private readonly closed: Uint32Array;
  private readonly all: Points;
  private readonly bones: Points;
  private readonly shoulder: Vec3;
  private readonly neckY: number;
  private readonly rested: Float32Array;
  private readonly rings: Record<RingName, Ring>;
  private middleZ!: (y: number) => number;
  private legX!: (y: number) => number;
  private legZ!: (y: number) => number;
  private armX!: (y: number) => number;
  private armZ!: (y: number) => number;
  private wrist!: Vec3;
  private nearArm: Points | null = null;
  private restGaps: number[] | null = null;
  private solved: { key: string; body: Solved } | null = null;

  constructor(private readonly figure: Figure, head: FigureParts, private readonly arrays: Record<'p1' | 'n1' | 'skin' | 'index', FigureArray>, shares: ArrayLike<number>) {
    const { p1, index } = arrays, n = this.n = head.points, K = this.K = PLACES[figure];
    if (shares.length !== n * 2) throw new Error('The figure and its arm and head shares do not match.');
    this.X = Float32Array.from(p1, (v, i) => v / 65535 * (head.hi[i % 3] - head.lo[i % 3]) + head.lo[i % 3]);
    // The body is the largest connected piece; eyes and hair ride along with the head.
    const up = Int32Array.from({ length: n }, (_, i) => i), root = (i: number) => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; };
    for (let i = 0; i < index.length; i += 3) { up[root(index[i])] = root(index[i + 1]); up[root(index[i])] = root(index[i + 2]); }
    const sizes = new Int32Array(n);
    for (let i = 0; i < n; i++) sizes[root(i)]++;
    const largest = sizes.indexOf(sizes.reduce((a, b) => Math.max(a, b), 0));
    this.skin = Uint8Array.from({ length: n }, (_, i) => root(i) === largest ? 1 : 0);
    const onSkin = (list: FigureArray) => Uint32Array.from(list).filter((_, i) => this.skin[list[i - i % 3]]);
    this.corners = onSkin(index);
    this.closed = onSkin(index.slice(head.lists.half[0], head.lists.half[0] + head.lists.half[1]) as FigureArray);
    const arm = new Float32Array(n), skull = new Float32Array(n), hand = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      if (!this.skin[i]) { skull[i] = 1; continue; }
      arm[i] = shares[i * 2] / 255; skull[i] = shares[i * 2 + 1] / 255;
      hand[i] = smooth(.3, .9, arm[i]) * (1 - smooth(K.wrist - .03, K.wrist + .045, this.X[i * 3 + 1]));
    }
    this.free = Float32Array.from({ length: n }, (_, i) => {
      const y = this.X[i * 3 + 1];
      return this.skin[i] ? (1 - smooth(.1, .5, skull[i])) * smooth(K.ankle - .05, K.ankle + .05, y) * (arm[i] > .5 ? smooth(K.wrist - .01, K.wrist + .11, y) : 1) : 0;
    });
    this.shoulder = head.j1[head.names.indexOf('UpperArm_L')]; this.neckY = head.j1[head.names.indexOf('Head')][1];
    this.middles(arm, skull);
    this.ownShade = this.unshade(arm);
    this.soften();
    this.all = { n, X: this.X, D: this.D, arm, head: skull, hand, skin: this.skin, out: new Float32Array(n * 3) };
    const ofArm = /^(UpperArm|ForeArm|Hand|Fingers|Thumb)/, ofHand = /^(Hand|Fingers|Thumb)/, per = (test: (name: string) => boolean) => Float32Array.from(head.names, name => test(name) ? 1 : 0);
    this.bones = { n: head.names.length, X: Float32Array.from(head.j1.flat()), D: new Float32Array(head.names.length * 3), arm: per(s => ofArm.test(s)), hand: per(s => ofHand.test(s)), head: per(s => s === 'Head'), out: new Float32Array(head.names.length * 3) };
    this.rested = facing(this.X, this.corners);
    this.rings = Object.fromEntries([...TAPES, 'narrow' as const].map(name => [name, this.ring(name)])) as Record<RingName, Ring>;
  }

  /** The middle line of the trunk, a leg and an arm, by height. */
  private middles(arm: Float32Array, head: Float32Array) {
    const { X, K } = this, rows = 190;
    const middle = (keep: (i: number) => boolean, axis: 0 | 2) => {
      const lo = Array<number>(rows).fill(9), hi = Array<number>(rows).fill(-9);
      for (let i = 0; i < this.n; i++) if (this.skin[i] && keep(i)) {
        const y = Math.max(0, Math.min(rows - 1, Math.floor(X[i * 3 + 1] * 100))), v = X[i * 3 + axis];
        lo[y] = Math.min(lo[y], v); hi[y] = Math.max(hi[y], v);
      }
      let line = lo.map((l, y) => hi[y] > l ? (l + hi[y]) / 2 : NaN), last = line.find(v => !Number.isNaN(v)) ?? 0;
      line = line.map(v => last = Number.isNaN(v) ? last : v);
      for (let round = 0; round < 12; round++) line = line.map((v, y) => (line[Math.max(0, y - 1)] + 2 * v + line[Math.min(rows - 1, y + 1)]) / 4);
      return (y: number) => { const q = between(0, rows - 1.001, y * 100 - .5), i = Math.floor(q); return line[i] + (line[i + 1] - line[i]) * (q - i); };
    };
    const leg = (i: number) => X[i * 3] > 0 && arm[i] < .4 && X[i * 3 + 1] < K.crotch - .02;
    const ofArm = (i: number) => X[i * 3] > 0 && arm[i] > .6 && X[i * 3 + 1] > K.wrist - .02 && X[i * 3 + 1] < K.delt;
    this.middleZ = middle(i => arm[i] < .4 && X[i * 3 + 1] > K.crotch && head[i] < .5, 2);
    this.legX = middle(leg, 0); this.legZ = middle(leg, 2); this.armX = middle(ofArm, 0); this.armZ = middle(ofArm, 2);
    this.wrist = [this.armX(K.wrist), K.wrist, this.armZ(K.wrist)];
  }

  /** The arms move away from the body, so the shade between the two is lifted to what the skin around it has. */
  private unshade(arm: Float32Array): Uint8Array {
    const { X, K, n } = this, shade = Uint8Array.from({ length: n }, (_, i) => this.arrays.skin[i * 3]), low = K.wrist - .22, high = K.wrist + .12;
    for (const side of [-1, 1]) {
      const near: number[][] = [[], []];
      for (let i = 0; i < n; i++) { const y = X[i * 3 + 1]; if (this.skin[i] && X[i * 3] * side > .04 && y > low && y < high) near[arm[i] > .5 ? 1 : 0].push(i); }
      for (const [own, other] of [near, [near[1], near[0]]]) {
        const usual = own.map(i => this.arrays.skin[i * 3]).sort((a, b) => a - b)[Math.floor(own.length * .6)];
        for (const i of own) {
          if (this.arrays.skin[i * 3] >= usual) continue;
          let least = 1;
          for (let o = 0; o < other.length; o += 4) { const j = other[o]; least = Math.min(least, (X[i * 3] - X[j * 3]) ** 2 + (X[i * 3 + 1] - X[j * 3 + 1]) ** 2 + (X[i * 3 + 2] - X[j * 3 + 2]) ** 2); }
          shade[i] += (usual - shade[i]) * (1 - smooth(.03, .09, Math.sqrt(least)));
        }
      }
    }
    return shade;
  }

  /** Body fat hides muscle, so a softer body moves towards a smoother copy of the surface. */
  private soften() {
    const { X, n, free, corners, ownShade } = this, surface = { points: X, corners, free }, spread = heatSpread(surface, .026);
    this.evenly = heatSpread(surface, .006);
    const smoother = new Float32Array(n * 3);
    // Once smoothed, then what that lost added back: muscles go, limbs keep their thickness.
    for (let k = 0; k < 3; k++) {
      const once = spread(Float32Array.from({ length: n }, (_, i) => X[i * 3 + k])), twice = spread(once);
      for (let i = 0; i < n; i++) smoother[i * 3 + k] = 2 * once[i] - twice[i];
    }
    // Only along the surface's own direction, so points don't slide.
    const out = facing(smoother, corners), D = this.D = new Float32Array(n * 3);
    const shade = this.softShade = Uint8Array.from(spread(Float32Array.from({ length: n }, (_, i) => ownShade[i])));
    for (let i = 0; i < n; i++) {
      const own = ownShade[i], j = i * 3;
      if (!free[i]) { shade[i] = own; continue; }
      // Deep folds such as the armpits stay dark.
      if (own < 110 && own < shade[i]) shade[i] = own + (shade[i] - own) * smooth(70, 110, own);
      const step = (X[j] - smoother[j]) * out[j] + (X[j + 1] - smoother[j + 1]) * out[j + 1] + (X[j + 2] - smoother[j + 2]) * out[j + 2];
      for (let k = 0; k < 3; k++) D[j + k] = step * out[j + k];
    }
  }

  /** Where a tape sits: the points where the surface's edges cross one height. */
  private ring(name: RingName): Ring {
    const { closed: T, K, X, D } = this, { arm, head } = this.all, y = K[name], x: number[] = [], d: number[] = [], ofArm: number[] = [], ofHead: number[] = [];
    const limb = name === 'arm' || name === 'forearm', single = limb || name === 'thigh' || name === 'calf';
    for (let i = 0; i < T.length; i += 3) for (let e = 0; e < 3; e++) {
      const a = T[i + e], b = T[i + (e + 1) % 3], u = X[a * 3 + 1] - y, v = X[b * 3 + 1] - y;
      if (a > b || u * v >= 0) continue;
      const t = u / (u - v), on = (list: Float32Array, at: number, to: number) => list[at] + (list[to] - list[at]) * t, share = on(arm, a, b);
      if ((name !== 'shoulders' && (limb ? share < .5 : share > .5)) || (single && on(X, a * 3, b * 3) < 0)) continue;
      for (let c = 0; c < 3; c++) { x.push(on(X, a * 3 + c, b * 3 + c)); d.push(on(D, a * 3 + c, b * 3 + c)); }
      ofArm.push(share); ofHead.push(on(head, a, b));
    }
    // A tape round a limb sits square to it, not level with the floor.
    const s = .04, slope = (line: (y: number) => number) => (line(y + s) - line(y - s)) / (2 * s);
    return { n: ofArm.length, X: Float32Array.from(x), D: Float32Array.from(d), arm: Float32Array.from(ofArm), head: Float32Array.from(ofHead), out: new Float32Array(x.length),
      slope: limb ? [slope(this.armX), slope(this.armZ)] : single ? [slope(this.legX), slope(this.legZ)] : [0, 0] };
  }

  /** Moves points for one set of tape settings. */
  private move(points: Points, s: Settings, out = points.out): Float32Array {
    const { K, shoulder: J } = this, man = this.figure === 'male', { X, D, arm, head, hand, skin, n } = points, { amounts, soft, keep } = s, cos = Math.cos(s.turn), sin = Math.sin(s.turn);
    for (let i = 0; i < n; i++) {
      const j = i * 3, x = X[j] + (keep - 1) * D[j], y = X[j + 1] + (keep - 1) * D[j + 1], z = X[j + 2] + (keep - 1) * D[j + 2], side = x < 0 ? -1 : 1, ux = x * side, h = head[i], w = arm[i];
      let dx = 0, dy = 0, dz = 0;
      if (w < 1) {
        const down = 1 - smooth(K.crotch - .015, K.crotch + .12, y);
        let tx = 0, tz = 0, lx = 0, lz = 0;
        if (down < 1) {
          const rz = z - this.middleZ(y), r = Math.hypot(ux, rz) || 1, ahead = rz / r, aside = ux / r, front = Math.max(0, ahead);
          // Where fat sits: the belly and sides on a man, the hips and lower belly on a woman.
          const gain = man ? .155 * bump(y, K.waist - .035, .15) * front * front * (1 - .25 * aside) + .045 * bump(y, K.waist - .06, .07) * aside * aside + .07 * bump(y, K.hips + .05, .075) * aside * aside + .05 * bump(y, K.bust, .045) * front * front
            : .10 * bump(y, K.waist - .055, .08) * front * front + .12 * bump(y, K.hips + .015, .085) * aside * aside + .05 * bump(y, K.hips + .03, .07) * Math.max(0, -ahead) + .06 * bump(y, K.bust, .055) * front * front;
          const e = (s.trunk(y) + soft * gain) * (1 - h);
          tx = ux * e + amounts.broad * smooth(.035, .185, ux) * smooth(K.chest - .20, K.trap - .06, y) * (1 - smooth(K.trap, K.neck, y)); tz = rz * e;
        }
        if (down > 0) {
          const e = s.leg(y);
          lx = (ux - this.legX(y)) * e + s.stride * (.45 + .55 * smooth(K.ankle, K.thigh, y)); lz = (z - this.legZ(y)) * e;
          // The thighs press together rather than pass through each other.
          const room = Math.max(1e-5, ux - Math.min(ux * .9, .004));
          if (lx < 0) lx = -room * (1 - Math.exp(lx / room));
        }
        dx = tx + (lx - tx) * down; dz = tz + (lz - tz) * down;
      }
      // An arm is thicker, carried by the shoulder, and turned out just enough to clear the body.
      if (w > 0) {
        const e = s.limb(y), g = hand ? hand[i] : 0;
        let px = ux + (ux - this.armX(y)) * e, py = y, pz = z + (z - this.armZ(y)) * e;
        // The hand keeps its own shape: it follows the wrist in one piece, a touch bigger or smaller.
        if (g > 0) { const [a, b, c] = this.wrist, k = 1 + s.hand; px += (a + (ux - a) * k - px) * g; py += (b + (y - b) * k - py) * g; pz += (c + (z - c) * k - pz) * g; }
        px -= J[0]; py -= J[1];
        const qx = J[0] + px * cos - py * sin + s.shift, qy = J[1] + px * sin + py * cos;
        dx += (qx - ux - dx) * w; dy += (qy - y) * w; dz += (pz - z - dz) * w;
      }
      let nx = ux + dx, ny = y + dy, nz = z + dz;
      if (h > 0) {
        // A fuller face: only the cheeks and under the jaw.
        const e = skin?.[i] ? s.face * h * bump(y, K.jaw - .005, .042) : 0, k = 1 + (s.crown - 1) * h;
        if (e) { nx += ux * e; if (y < K.jaw) nz += Math.max(0, .06 - Math.abs(z - .05)) * e * .4; }
        nx *= k; ny = this.neckY + (ny - this.neckY) * k; nz = .02 + (nz - .02) * k;
      }
      out[j] = nx * side * s.scale; out[j + 1] = ny * s.scale; out[j + 2] = nz * s.scale;
    }
    return out;
  }

  /** From what the tapes ask for to smooth lines along the body. */
  private settings(a: Amounts, soft: number, keep: number, frame: Frame): Settings {
    const K = this.K, man = this.figure === 'male', fuller = Math.max(0, soft);
    const trunk = softCurve([[K.jaw, 0], [K.neck, a.neck], [K.trap, a.neck * .45 + a.chest * .2], [K.shoulders + .03, a.chest * .75], [K.chest, a.chest], [K.chest * .55 + K.waist * .45, (a.chest + a.waist) / 2 + (man ? 0 : fuller * .03)],
      ...(man ? [] : [[K.narrow, a.waist + fuller * .07 + .1 * (a.chest - a.waist)] as [number, number]]), [K.waist, a.waist], [(K.waist + K.hips) / 2, (a.waist + a.hips) / 2 + (man ? fuller * .02 : 0)], [K.hips, a.hips], [K.crotch - .03, a.hips]]);
    return { ...frame, amounts: { ...a }, soft, keep, turn: 0, trunk,
      leg: softCurve([[K.hips + .1, (a.hips + a.thigh) / 2], [K.thigh, a.thigh], [K.thigh - .10, a.thigh * .86], [K.knee + .06, (a.thigh + a.calf) * .43], [K.knee, (a.thigh + a.calf) * .38], [K.calf, a.calf], [K.ankle, a.calf * .3], [.05, 0]]),
      limb: softCurve([[K.trap, a.arm * .45], [K.delt, a.arm * .75], [K.arm, a.arm], [K.elbow, (a.arm + a.forearm) * .27], [K.forearm, a.forearm], [K.wrist + .05, a.forearm * .3], [K.wrist, a.forearm * .12]]),
      hand: between(-.06, .1, a.forearm * .12), shift: a.broad + this.shoulder[0] * trunk(this.shoulder[1]) * .9, stride: Math.max(-.01, this.legX(K.thigh) * a.thigh * .22 + .19 * a.hips * .3) };
  }

  /** What one tape reads, in centimetres. */
  private read(name: RingName, s: Settings): number {
    const ring = this.rings[name], P = this.move(ring, s), lx = Math.hypot(1, ring.slope[0]), lz = Math.hypot(1, ring.slope[1]);
    return tapeLength(Array.from({ length: ring.n }, (_, i): [number, number] => [P[i * 3] / lx, P[i * 3 + 2] / lz])) * 100;
  }

  /** Turns the arms out until they clear the trunk, hips and thighs. An upper arm may rest against the chest, as it does on a real body. */
  private clearTurn(s: Settings): number {
    const { K, X, all } = this, rows = 40, deep = 13, low = K.wrist - .21, top = this.shoulder[1], step = (top - .12 - low) / rows;
    if (!this.nearArm) {
      const near: number[] = [];
      for (let i = 0; i < this.n; i++) if (this.skin[i] && X[i * 3] > .06 && X[i * 3 + 1] > low - .02 && X[i * 3 + 1] < top - .10 && (all.arm[i] > .97 || all.arm[i] < .03)) near.push(i);
      const one = (list: Float32Array) => Float32Array.from(near, i => list[i]), three = (list: Float32Array) => Float32Array.from(near.flatMap(i => [list[i * 3], list[i * 3 + 1], list[i * 3 + 2]]));
      this.nearArm = { n: near.length, X: three(X), D: three(this.D), arm: one(all.arm), hand: one(all.hand as Float32Array), head: new Float32Array(near.length), out: new Float32Array(near.length * 3) };
    }
    const points = this.nearArm;
    const gaps = (settings: Settings, turn: number) => {
      const P = this.move(points, { ...settings, turn, scale: 1 }), body = new Float32Array(rows * deep).fill(-9), limb = new Float32Array(rows * deep).fill(9);
      for (let i = 0; i < points.n; i++) {
        const row = Math.floor((P[i * 3 + 1] - low) / step), cell = Math.floor((P[i * 3 + 2] + .24) / .04), at = row * deep + cell;
        if (row < 0 || row >= rows || cell < 0 || cell >= deep) continue;
        if (points.arm[i] > .5) limb[at] = Math.min(limb[at], P[i * 3]); else body[at] = Math.max(body[at], P[i * 3]);
      }
      return Array.from({ length: rows }, (_, row) => { let least = 9; for (let c = 0; c < deep; c++) least = Math.min(least, limb[row * deep + c] - body[row * deep + c]); return least; });
    };
    const rest = this.restGaps ??= gaps(this.settings(this.none(), 0, 1, { scale: 1, crown: 1, face: 0 }), 0);
    let turn = 0;
    for (let round = 0; round < 5; round++) {
      let next = -.02;
      gaps(s, turn).forEach((gap, row) => {
        if (gap > 5) return;
        const y = low + (row + .5) * step, want = y < K.wrist ? .006 : Math.min(.007, rest[row]);
        next = Math.max(next, Math.min(y > K.elbow ? .22 : .42, turn + (want - gap) / (top - y)));
      });
      const change = next - turn;
      turn = next;
      if (Math.abs(change) < .002) break;
    }
    return turn;
  }
  private none(): Amounts { return { neck: 0, chest: 0, waist: 0, hips: 0, thigh: 0, calf: 0, arm: 0, forearm: 0, broad: 0 }; }

  /** Litres inside the skin. */
  private volume(P: Float32Array): number {
    const T = this.closed;
    let sum = 0;
    for (let i = 0; i < T.length; i += 3) {
      const a = T[i] * 3, b = T[i + 1] * 3, c = T[i + 2] * 3;
      sum += P[a] * (P[b + 1] * P[c + 2] - P[b + 2] * P[c + 1]) + P[a + 1] * (P[b + 2] * P[c] - P[b] * P[c + 2]) + P[a + 2] * (P[b] * P[c + 1] - P[b + 1] * P[c]);
    }
    return sum / 6 * 1000;
  }

  /** Moves the tapes until they read `want`. Starts from `a` and changes it. */
  private reach(a: Amounts, want: TapeValues, soft: number, keep: number, frame: Frame): Settings {
    for (let round = 0; round < 14; round++) {
      let off = 0;
      for (const name of ['chest', 'neck', 'waist', 'hips', 'thigh', 'calf', 'arm', 'forearm', 'shoulders'] as const) {
        const reads = this.read(name, this.settings(a, soft, keep, frame)), miss = want[name] / reads - 1;
        off = Math.max(off, Math.abs(miss));
        if (name === 'shoulders') a.broad = between(-.045, .06, a.broad + miss * .9 * reads / 100 / 4 / frame.scale);
        else a[name] = between(-.6, 1.6, a[name] + miss * (1 + a[name]));
      }
      if (off < .0012) break;
    }
    return this.settings(a, soft, keep, frame);
  }

  /** The settings for these measurements. */
  private solve(given: Measures): Solved {
    const { K, figure, all } = this, { measures: { height, weight, ...tapes }, held } = notThinner(figure, given), metres = height / 100;
    // Taller people's heads are not taller by as much.
    let scale = metres / K.top, crown = 1;
    for (let i = 0; i < 6; i++) { crown = scale ** -.5 * (1 + .035 * between(0, 1, (weight / (metres * metres) - 27) / 14)); scale = metres / (this.neckY + (K.top - this.neckY) * crown); }
    const a = this.none();
    const solve = (lean: number) => {
      const want = expectTapes(figure, { height, weight: weight * Math.exp(lean), ...tapes }).all, fat = bodyFat(figure, height, want, figure === 'male' ? want.waist : want.waist * .95);
      const soft = between(-.6, 1.9, (fat - K.lean) / 14), keep = between(0, 1.25, 1 - (fat - K.lean) / 12.5), frame = { scale, crown, face: between(-.25, 1.3, soft) * .11 };
      const settings = this.reach(a, want, soft, keep, frame);
      return { want, fat, settings, litres: this.volume(this.move(all, settings)) };
    };
    let found = solve(0);
    // The guess for the missing tapes leans towards what fits the weight, but doesn't follow it all the way. A litre of
    // person weighs about a kilogram, a little less with more fat.
    if (TAPES.some(t => !tapes[t])) { const lean = between(-.22, .22, Math.log(weight / (found.litres * (1.035 - .0013 * found.fat))) * .62); if (Math.abs(lean) > .01) found = solve(lean); }
    return { want: found.want, settings: found.settings, height, held };
  }

  /** The figure as it was sculpted, with what its tapes read. */
  private sculpted(): Solved {
    const settings = this.settings(this.none(), 0, 1, { scale: 1, crown: 1, face: 0 });
    return { want: Object.fromEntries(TAPES.map(name => [name, this.read(name, settings)])) as TapeValues, settings, height: this.K.top * 100, held: false };
  }

  /**
   * The body for these measurements, in centimetres and kilograms, or the sculpted figure without them. Tapes left out are
   * estimated. `growth` then makes some tapes read more or less, with everything else about the body unchanged. The same
   * numbers always give the same body.
   */
  fit(given: Measures | null, growth: Growth = {}): BodyShape {
    const { figure, n, all } = this, key = JSON.stringify(given);
    // Two futures of one person start from the same body.
    if (this.solved?.key !== key) this.solved = { key, body: given ? this.solve(given) : this.sculpted() };
    const { want: today, settings: base, height, held } = this.solved.body, grows = Object.keys(growth).length > 0;
    const want = grows ? Object.fromEntries(TAPES.map(t => [t, today[t] * (growth[t] ?? 1)])) as TapeValues : today;
    const settings = grows ? this.reach({ ...base.amounts }, want, base.soft, base.keep, base) : { ...base };
    // The sculpted figure's arms hang where the sculptor put them, and turn out only by what growing needs.
    settings.turn = given ? this.clearTurn(settings) : grows ? Math.max(0, this.clearTurn(settings) - this.clearTurn(base)) : 0;
    const places = this.move(all, settings, new Float32Array(n * 3)), P = this.move(this.bones, settings);
    return { places, ...this.surface(places, settings), held, tall: (this.neckY + .15 * base.crown) * base.scale, tapes: want, fat: bodyFat(figure, height, want, figure === 'male' ? want.waist : this.read('narrow', settings)),
      joints: Array.from({ length: this.bones.n }, (_, i): Vec3 => [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]]) };
  }

  /** Which way the new skin faces and how dark its folds are. Fine detail stays where the body is lean and goes where it is soft. */
  private surface(places: Float32Array, s: Settings): Pick<BodyShape, 'facing' | 'shade'> {
    const { n, free, rested, softShade, ownShade } = this, { n1 } = this.arrays, hide = Math.max(0, 1 - s.keep), even = smooth(.35, 1, hide), now = facing(places, this.corners);
    if (even > .02) {
      // Soft skin catches the light evenly.
      for (let k = 0; k < 3; k++) { const axis = this.evenly(Float32Array.from({ length: n }, (_, i) => now[i * 3 + k])); for (let i = 0; i < n; i++) now[i * 3 + k] += (axis[i] - now[i * 3 + k]) * even; }
      unit(now);
    }
    const out = new Int8Array(n * 3), shade = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      const j = i * 3;
      shade[i] = ownShade[i] + (softShade[i] - ownShade[i]) * hide * .8;
      if (!this.skin[i]) { out[j] = n1[j]; out[j + 1] = n1[j + 1]; out[j + 2] = n1[j + 2]; continue; }
      const fine = 1 - free[i] * hide, tilt = s.turn * this.all.arm[i] * (this.X[j] < 0 ? -1 : 1), c = Math.cos(tilt), q = Math.sin(tilt);
      const u = n1[j] / 127 - rested[j], v = n1[j + 1] / 127 - rested[j + 1], w = n1[j + 2] / 127 - rested[j + 2];
      const x = now[j] + fine * (u * c - v * q), y = now[j + 1] + fine * (u * q + v * c), z = now[j + 2] + fine * w, l = 127 / (Math.hypot(x, y, z) || 1);
      out[j] = x * l; out[j + 1] = y * l; out[j + 2] = z * l;
    }
    return { facing: out, shade };
  }
}

/** A reshaper for an opened figure and its arm and head shares (`loadPacked('male-shares')`). */
export const reshaperFor = (figure: Figure, body: Opened<FigureHead>, shares: Pick<Opened<unknown>, 'arrays'>) => {
  const { p1, n1, skin, index } = body.arrays;
  return new Reshaper(figure, body.head, { p1, n1, skin, index }, shares.arrays.shares);
};
