import type { Vec3 } from './figureFile';

export interface Solid { places: number[]; normals: number[]; colours: number[]; corners: number[] }

/** The floor, rack, bar, plates and a flat bench whose head end is at 0, built from boxes and drums. Sizes are in metres. */
export function buildGym(benchHeight = .43): { room: Solid; bar: Solid; bench: Solid } {
  const solid = (): Solid => ({ places: [], normals: [], colours: [], corners: [] });
  const quad = (o: Solid, points: Vec3[], normals: Vec3[], colour: Vec3) => {
    const s = o.places.length / 3;
    points.forEach((p, i) => { o.places.push(...p); o.normals.push(...normals[i % normals.length]); o.colours.push(...colour); });
    o.corners.push(s, s + 1, s + 2, s, s + 2, s + 3);
  };
  const box = (o: Solid, a: Vec3, b: Vec3, colour: Vec3) => {
    for (let x = 0; x < 3; x++) for (const end of [0, 1]) {
      const y = (x + 1) % 3, z = (x + 2) % 3, normal: Vec3 = [0, 0, 0];
      normal[x] = end ? 1 : -1;
      quad(o, [[0, 0], [1, 0], [1, 1], [0, 1]].map(([i, j]) => {
        const p: Vec3 = [0, 0, 0];
        p[x] = end ? b[x] : a[x]; p[y] = i ? b[y] : a[y]; p[z] = j ? b[z] : a[z];
        return p;
      }), [normal], colour);
    }
  };
  const drum = (o: Solid, x0: number, x1: number, r: number, colour: Vec3) => {
    const sides = 40, at = (i: number) => [Math.cos(i / sides * 2 * Math.PI), Math.sin(i / sides * 2 * Math.PI)];
    for (let i = 0; i < sides; i++) {
      const [a, b] = at(i), [c, d] = at(i + 1);
      quad(o, [[x0, a * r, b * r], [x1, a * r, b * r], [x1, c * r, d * r], [x0, c * r, d * r]], [[0, a, b], [0, a, b], [0, c, d], [0, c, d]], colour);
      for (const [x, n] of [[x0, -1], [x1, 1]]) quad(o, [[x, 0, 0], [x, a * r, b * r], [x, c * r, d * r], [x, 0, 0]], [[n, 0, 0]], colour);
    }
  };
  const room = solid(), bar = solid(), steel: Vec3 = [.085, .081, .075], rubber: Vec3 = [.021, .020, .019], hub: Vec3 = [.30, .30, .31];
  // The floor comes first, so a standing figure can use it alone. It reaches past the sides of a wide screen.
  quad(room, [[-15, 0, -15], [15, 0, -15], [15, 0, 15], [-15, 0, 15]], [[0, 1, 0]], [.046, .044, .041]);
  for (const s of [-.6, .6]) {
    box(room, [s - .035, 0, -.80], [s + .035, 2.25, -.73], steel);
    box(room, [s - .035, 0, -1.7], [s + .035, 2.25, -1.63], steel);
    box(room, [s - .035, 0, -1.7], [s + .035, .06, -.45], steel);
    box(room, [s - .035, 2.18, -1.7], [s + .035, 2.25, -.73], steel);
  }
  box(room, [-.6, 2.18, -.80], [.6, 2.25, -.73], steel);
  box(room, [-.6, 2.18, -1.7], [.6, 2.25, -1.63], steel);
  drum(bar, -.66, .66, .014, [.42, .42, .43]);
  for (const side of [-1, 1]) {
    const ring = (from: number, to: number, r: number, colour: Vec3) => { if (side > 0) drum(bar, from, to, r, colour); else drum(bar, -to, -from, r, colour); };
    ring(.655, 1.08, .025, [.45, .45, .46]); ring(.655, .67, .05, [.4, .4, .4]);
    ring(.67, .735, .225, rubber); ring(.735, .74, .10, hub);
    ring(.742, .79, .225, rubber); ring(.79, .795, .10, hub);
  }
  const bench = solid(), leather: Vec3 = [.046, .044, .042], length = .98, half = .14, round = .014, curve = 6, top = benchHeight;
  box(bench, [-half + round, top - .065, 0], [half - round, top, length], leather);
  box(bench, [-half, top - .065 + round, 0], [half, top - round, length], leather);
  for (const s of [-1, 1]) for (let i = 0; i < curve; i++) {
    const at = (share: number): [number, number] => [s * (half - round + round * Math.sin(share * Math.PI / 2)), top - round + round * Math.cos(share * Math.PI / 2)];
    const a = at(i / curve), b = at((i + 1) / curve), facing = (i + .5) / curve * Math.PI / 2;
    quad(bench, [[...a, 0], [...a, length], [...b, length], [...b, 0]], [[s * Math.sin(facing), Math.cos(facing), 0]], leather);
  }
  box(bench, [-.03, top - .115, .08], [.03, top - .066, length - .08], steel);
  for (const z of [.12, length - .17]) { box(bench, [-.03, .045, z], [.03, top - .115, z + .05], steel); box(bench, [-.20, 0, z - .005], [.20, .045, z + .055], steel); }
  return { room, bar, bench };
}
