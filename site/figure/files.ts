import type { Figure, Vec3 } from '../../src/body3d/figureFile';
import { inflate } from '../../src/body3d/inflate';

export type LiftName = 'squat' | 'bench' | 'deadlift';
type Floats = Float32Array<ArrayBuffer>;

interface Packed { n: number; size: number }
/** The standing figure: n points, t triangles, and how many bytes of walk come first. */
export interface BodyHead extends Packed {
  t: number; ops: number; ext: number; lo: Vec3; hi: Vec3; names: string[]; j1: Vec3[]; hair: { o: Vec3; x: Vec3 };
}
/** How much of each of j joints every point follows. */
export interface RigHead extends Packed { j: number }
/** k key poses of one lift. pose holds each joint's turn and how far it moves; bar and pad say where the iron is. */
export interface LiftHead extends Packed {
  k: number; lo: Vec3; hi: Vec3; names: string[]; j: Vec3[][]; bar: [number, number][]; pad?: Vec3;
  step: number; nstep: number; shape: 0 | 1; pose: number[][][];
}
export interface BodyArrays {
  places: Uint16Array<ArrayBuffer>; normals: Int8Array<ArrayBuffer>; skin: Uint8Array<ArrayBuffer>;
  muscle: Uint8Array<ArrayBuffer>; blend: Uint8Array<ArrayBuffer>; index: Uint32Array<ArrayBuffer>;
}
export interface LiftArrays { places: Uint16Array<ArrayBuffer>[]; normals: Int8Array<ArrayBuffer>[] }
export type Body = BodyArrays & { head: BodyHead; fibres?: Floats };
export type Lift = LiftArrays & { head: LiftHead };
export interface Opened<Head> { head: Head; bytes: Uint8Array }

export const bodyFile = (figure: Figure) => `${figure}.figure`;
export const rigFile = (figure: Figure) => `${figure}-rig.figure`;
export const liftFile = (figure: Figure, lift: LiftName) => `${figure}-${lift}.figure`;

/** A 4-byte length, a JSON description, then deflated bytes. */
export async function openPacked<Head extends Packed>(file: ArrayBuffer): Promise<Opened<Head>> {
  const length = file.byteLength < 4 ? Infinity : new DataView(file).getUint32(0, true);
  if (4 + length > file.byteLength) throw new Error('The figure file is incomplete.');
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(file, 4, length))) as Head;
  const bytes = await inflate(new Uint8Array(file, 4 + length), head.size);
  if (bytes.length !== head.size) throw new Error('The figure file does not match its description.');
  return { head, bytes };
}
