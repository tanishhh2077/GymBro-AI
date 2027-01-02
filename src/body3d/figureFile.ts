import { inflate } from './inflate';

export type Figure = 'male' | 'female';
export type Vec3 = [number, number, number];
export type FigureArray = Uint16Array<ArrayBuffer> | Int16Array<ArrayBuffer> | Uint8Array<ArrayBuffer> | Int8Array<ArrayBuffer>;
type ArrayKind = 'u16' | 'i16' | 'u8' | 'i8';

interface PackedArray { name: string; type: ArrayKind; count: number; size: number; from?: string }
interface PackedHead { layout: PackedArray[]; bytes: number }

/** Where a list of triangles starts in the index array, and how many corners it has. */
export type Stretch = [start: number, count: number];

export interface FigureHead extends PackedHead {
  points: number;
  /** The same figure three times over, with more triangles where the view is closer and fewest for its shadow. */
  lists: Record<'shadow' | 'whole' | 'half', Stretch>;
  lo: Vec3; hi: Vec3;
  names: string[]; j0: Vec3[]; j1: Vec3[]; jw: number[];
  hair: { o: Vec3; x: Vec3 };
  squat: LiftPoses;
}
/** Key poses of one lift, from the top to the bottom, with the height and depth of the bar in each. */
export interface LiftPoses { poses: number; lo: Vec3; hi: Vec3; joints: Vec3[][]; bar: [number, number][]; /** Where the pad of the bench starts under the figure's back, how far up it goes, and its height. */ pad?: Vec3 }
/** A lift in a file of its own, for the same points as the figure it belongs to. */
export interface LiftHead extends PackedHead { points: number; lift: LiftPoses }
export type LiftName = 'bench' | 'deadlift';
export interface OrganHead extends PackedHead { heart: { triangles: number; scale: number }; brain: { triangles: number; scale: number } }
export interface Opened<Head> { head: Head; arrays: Record<string, FigureArray> }

const KINDS = { u16: Uint16Array, i16: Int16Array, u8: Uint8Array, i8: Int8Array };

/**
 * Opens a packed figure: a length, a JSON description, then deflated numbers. Each number is stored as its step from the
 * one before, and a key pose first as its difference from the pose before it. Two-byte numbers keep their low bytes
 * together and their high bytes together, which compresses far better.
 */
export async function openFigure<Head extends PackedHead>(file: ArrayBuffer): Promise<Opened<Head>> {
  if (file.byteLength < 4) throw new Error('The figure file is incomplete.');
  const length = new DataView(file).getUint32(0, true);
  if (4 + length > file.byteLength) throw new Error('The figure file is incomplete.');
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(file, 4, length))) as Head;
  const bytes = await inflate(new Uint8Array(file, 4 + length), head.bytes);
  const arrays: Record<string, FigureArray> = {};
  let at = 0;
  for (const { name, type, count, size, from } of head.layout) {
    const out = new KINDS[type](count) as FigureArray, before = from ? arrays[from] : undefined, wide = out.BYTES_PER_ELEMENT === 2, rows = count / size;
    for (let c = 0; c < size; c++) {
      let sum = 0;
      for (let i = 0, p = at + c * rows, q = c; i < rows; i++, p++, q += size) {
        const step = wide ? bytes[p] | (bytes[p + count] << 8) : bytes[p];
        sum += step & 1 ? -((step + 1) >> 1) : step >> 1;
        // Writing into the array wraps the sum to its size, as the packer did.
        out[q] = before ? sum + before[q] : sum;
      }
    }
    arrays[name] = out;
    at += count * out.BYTES_PER_ELEMENT;
  }
  if (at !== bytes.length) throw new Error('The figure file does not match its description.');
  return { head, arrays };
}

/** The packed files are served by the app itself, beside the pose model. */
export async function loadPacked<Head extends PackedHead>(name: Figure | `${Figure}-${LiftName | 'shares'}` | 'organs', signal?: AbortSignal): Promise<Opened<Head>> {
  const response = await fetch(`${import.meta.env.BASE_URL}models/body/${name}.body`, { signal });
  if (!response.ok) throw new Error(`The figure file could not be read (${response.status}).`);
  return openFigure<Head>(await response.arrayBuffer());
}
