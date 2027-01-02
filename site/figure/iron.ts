import type { Vec3 } from '../../src/body3d/figureFile';
import type { Solid } from '../../src/body3d/gym';

const SIDES = 72;
/** A color below zero marks the floor, which shows only the shadow that falls on it. */
const FLOOR: Vec3 = [-1, -1, -1], STEEL: Vec3 = [.52, .51, .49], RUBBER: Vec3 = [.020, .019, .018], LEATHER: Vec3 = [.030, .029, .028], FRAME: Vec3 = [.085, .083, .080];

const solid = (): Solid => ({ places: [], normals: [], colours: [], corners: [] });
function quad(o: Solid, points: readonly Vec3[], normals: readonly Vec3[], colour: Vec3) {
  const s = o.places.length / 3;
  points.forEach((p, i) => { o.places.push(...p); o.normals.push(...normals[i % normals.length]); o.colours.push(...colour); });
  o.corners.push(s, s + 1, s + 2, s, s + 2, s + 3);
}
/** Turns an outline of [x, radius] points around the bar, the way a lathe cuts. Every edge between two points stays crisp. */
function lathe(o: Solid, outline: readonly (readonly [number, number])[], colour: Vec3) {
  for (let k = 1; k < outline.length; k++) {
    const [x0, r0] = outline[k - 1], [x1, r1] = outline[k], length = Math.hypot(x1 - x0, r1 - r0), nx = (r0 - r1) / length, nr = (x1 - x0) / length;
    for (let i = 0; i < SIDES; i++) {
      const at = (j: number) => [Math.cos(j / SIDES * 2 * Math.PI), Math.sin(j / SIDES * 2 * Math.PI)], [a, b] = at(i), [c, d] = at(i + 1);
      quad(o, [[x0, a * r0, b * r0], [x1, a * r1, b * r1], [x1, c * r1, d * r1], [x0, c * r0, d * r0]], [[nx, a * nr, b * nr], [nx, a * nr, b * nr], [nx, c * nr, d * nr], [nx, c * nr, d * nr]], colour);
    }
  }
}
function box(o: Solid, a: Vec3, b: Vec3, colour: Vec3) {
  for (let x = 0; x < 3; x++) for (const end of [0, 1]) {
    const y = (x + 1) % 3, z = (x + 2) % 3, normal: Vec3 = [0, 0, 0];
    normal[x] = end ? 1 : -1;
    quad(o, [[0, 0], [1, 0], [1, 1], [0, 1]].map(([i, j]) => { const p: Vec3 = [0, 0, 0]; p[x] = end ? b[x] : a[x]; p[y] = i ? b[y] : a[y]; p[z] = j ? b[z] : a[z]; return p; }), [normal], colour);
  }
}

export type IronPart = 'floor' | 'bar' | 'pad';
/** The floor, the loaded bar and a flat bench, in metres. The bench's top is at height 0 and its head end at 0. */
export function buildIron(): Record<IronPart, Solid> {
  const floor = solid(), bar = solid(), pad = solid();
  quad(floor, [[-5, 0, -5], [5, 0, -5], [5, 0, 5], [-5, 0, 5]], [[0, 1, 0]], FLOOR);
  lathe(bar, [[-.66, .014], [.66, .014]], STEEL);
  for (const side of [-1, 1]) {
    // Mirrored outlines run the other way round, so the surface still faces out.
    const turn = (outline: [number, number][], colour: Vec3) => lathe(bar, side > 0 ? outline : outline.map(([x, r]): [number, number] => [-x, r]).reverse(), colour);
    turn([[.655, 0], [.655, .036], [.658, .039], [.667, .039], [.670, .036], [.670, .025]], STEEL);
    turn([[.670, .025], [1.072, .025], [1.078, .019], [1.078, 0]], STEEL);
    // A rubber plate: a rounded tread, a raised lip, a sunken face, then the steel hub.
    for (const x of [.672, .742]) {
      const w = .066, plate = (at: number, r: number): [number, number] => [x + at, r];
      turn([plate(.012, .050), plate(.012, .168), plate(.004, .178), plate(0, .184), plate(0, .214), plate(.003, .221), plate(.010, .225),
        plate(w - .010, .225), plate(w - .003, .221), plate(w, .214), plate(w, .184), plate(w - .004, .178), plate(w - .012, .168), plate(w - .012, .060), plate(w - .003, .055)], RUBBER);
      turn([plate(w - .003, .055), plate(w - .003, .029), plate(w - .006, .025)], STEEL);
    }
  }
  const length = .98, half = .14, round = .014, curve = 6;
  box(pad, [-half + round, -.065, 0], [half - round, 0, length], LEATHER);
  box(pad, [-half, -.065 + round, 0], [half, -round, length], LEATHER);
  for (const s of [-1, 1]) for (let i = 0; i < curve; i++) {
    const a = i / curve * Math.PI / 2, b = (i + 1) / curve * Math.PI / 2, m = (a + b) / 2;
    const at = (q: number): [number, number] => [s * (half - round + round * Math.sin(q)), -round + round * Math.cos(q)], A = at(a), B = at(b);
    quad(pad, [[...A, 0], [...A, length], [...B, length], [...B, 0]], [[s * Math.sin(m), Math.cos(m), 0]], LEATHER);
  }
  box(pad, [-.03, -.115, .08], [.03, -.066, length - .08], FRAME);
  for (const z of [.12, length - .17]) { box(pad, [-.03, -.40, z], [.03, -.115, z + .05], FRAME); box(pad, [-.20, -.43, z - .005], [.20, -.385, z + .055], FRAME); }
  return { floor, bar, pad };
}
