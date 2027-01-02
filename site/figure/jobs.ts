import type { Figure } from '../../src/body3d/figureFile';
import { openPacked, type BodyArrays, type BodyHead, type LiftArrays, type LiftHead, type RigHead } from './files';
import { drawChart, layFibres } from '../../src/body3d/fibres';
import { bendLift, growBody, readRig, type Grown, type Rig } from './unpack';

export type Job =
  | { kind: 'body'; figure: Figure; file: ArrayBuffer }
  | { kind: 'fibres'; figure: Figure }
  | { kind: 'chart' }
  | { kind: 'rig'; figure: Figure; file: ArrayBuffer }
  | { kind: 'lift'; figure: Figure; file: ArrayBuffer };
export interface Results {
  body: BodyArrays & { head: BodyHead }; fibres: Float32Array<ArrayBuffer>; chart: Float32Array<ArrayBuffer>; rig: null; lift: LiftArrays & { head: LiftHead };
}

const bodies = new Map<Figure, Grown>(), rigs = new Map<Figure, Rig>();
let chart: Float32Array<ArrayBuffer> | undefined;
const grown = (figure: Figure) => { const body = bodies.get(figure); if (!body) throw new Error('The figure has to be opened first.'); return body; };

/** The slow part of opening the figures. It runs in a worker where it can, and in the page otherwise. */
export async function run(job: Job): Promise<Results[Job['kind']]> {
  if (job.kind === 'body') {
    const { head, bytes } = await openPacked<BodyHead>(job.file), body = growBody(head, bytes);
    bodies.set(job.figure, body);
    const { places, normals, skin, muscle, blend, index } = body;
    return { head, places, normals, skin, muscle, blend, index };
  }
  if (job.kind === 'chart') return chart ??= drawChart();
  const body = grown(job.figure);
  if (job.kind === 'fibres') return layFibres(body.head, body.places, body.muscle, chart ??= drawChart());
  if (job.kind === 'rig') { const { head, bytes } = await openPacked<RigHead>(job.file); rigs.set(job.figure, readRig(head, bytes, body.guess)); return null; }
  const rig = rigs.get(job.figure);
  if (!rig) throw new Error('The joints have to be opened first.');
  const { head, bytes } = await openPacked<LiftHead>(job.file);
  return { head, ...bendLift(head, bytes, body, rig) };
}
