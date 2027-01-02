import type { Figure, FigureHead, Opened } from './figureFile';
import { CHART, drawChart, layFibres } from './fibres';
import type { FibreTask } from './fibres.worker';

/** How the fibers run on every muscle, and where each point of one figure's skin is on that chart. */
export interface Fibres { readonly chart: Float32Array<ArrayBuffer>; readonly laid: Float32Array<ArrayBuffer> }

const made = new Map<Figure, Promise<Fibres>>();
/** The man and the woman share one. */
let chart: Promise<Float32Array<ArrayBuffer>> | undefined;

function inWorker(task: FibreTask): Promise<Float32Array<ArrayBuffer>> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./fibres.worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = ({ data }: MessageEvent<Float32Array<ArrayBuffer>>) => { worker.terminate(); resolve(data); };
    worker.onerror = event => { worker.terminate(); reject(new Error(event.message || 'The worker stopped.')); };
    worker.postMessage(task);
  });
}

/** Two workers take every other sheet, because one would leave the muscles plain for twice as long. */
async function chartInWorkers() {
  const size = CHART.wide * CHART.high * 4, whole = new Float32Array(size * CHART.sheets);
  await Promise.all([0, 1].map(async odd => {
    const sheets = Array.from({ length: CHART.sheets }, (_, i) => i).filter(i => i % 2 === odd), drawn = await inWorker({ sheets });
    sheets.forEach((sheet, i) => whole.set(drawn.subarray(i * size, (i + 1) * size), sheet * size));
  }));
  return whole;
}

/** Works out a figure's fibers once. It takes a moment, so it runs beside the page where it can. */
export function fibresOf(figure: Figure, { head, arrays }: Opened<FigureHead>): Promise<Fibres> {
  const known = made.get(figure);
  if (known) return known;
  const skin = { head: { n: head.points, names: head.names, j1: head.j1, lo: head.lo, hi: head.hi }, places: arrays.p1 as Uint16Array, muscle: arrays.muscle as Uint8Array, index: arrays.index as unknown as Uint32Array };
  chart ??= chartInWorkers().catch(() => drawChart());
  const making = Promise.all([chart, inWorker(skin).catch(() => layFibres(skin.head, skin.places, skin.muscle, skin.index))]).then(([chart, laid]) => ({ chart, laid }));
  made.set(figure, making);
  return making;
}
