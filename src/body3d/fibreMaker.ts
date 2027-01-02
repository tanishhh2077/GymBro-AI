import type { Figure, FigureHead, Opened } from './figureFile';
import { drawChart, layFibres } from './fibres';
import type { FibreTask } from './fibres.worker';

/** How the fibers run on every muscle, and where each point of one figure's skin is on that chart. */
export interface Fibres { readonly chart: Float32Array<ArrayBuffer>; readonly laid: Float32Array<ArrayBuffer> }

const made = new Map<Figure, Promise<Fibres>>();

function inWorker(task: FibreTask): Promise<Fibres> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./fibres.worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = ({ data }: MessageEvent<Fibres>) => { worker.terminate(); resolve(data); };
    worker.onerror = event => { worker.terminate(); reject(new Error(event.message || 'The worker stopped.')); };
    worker.postMessage(task);
  });
}

/** Works out a figure's fibers once. It takes a moment, so it runs beside the page where it can. */
export function fibresOf(figure: Figure, { head, arrays }: Opened<FigureHead>): Promise<Fibres> {
  const known = made.get(figure);
  if (known) return known;
  const task: FibreTask = { head: { n: head.points, names: head.names, j1: head.j1, lo: head.lo, hi: head.hi }, places: arrays.p1 as Uint16Array, muscle: arrays.muscle as Uint8Array, index: arrays.index as unknown as Uint32Array };
  const making = inWorker(task).catch(() => { return { chart: drawChart(), laid: layFibres(task.head, task.places, task.muscle, task.index) }; });
  made.set(figure, making);
  return making;
}
