import type { Figure } from '../../src/body3d/figureFile';
import { bodyFile, liftFile, rigFile, type Body, type Lift, type LiftName } from './files';
import type { Job, Results } from './jobs';

interface Waiting { job: Job; done: (result: never) => void; failed: (reason: Error) => void }

/** Runs jobs in a worker, so scrolling stays smooth. If the worker never starts, the page does the work itself. */
class Crew {
  private worker: Worker | null = null;
  private waiting = new Map<number, Waiting>();
  private next = 0;
  private inPage: Promise<unknown> = Promise.resolve();

  constructor() {
    try {
      this.worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
      this.worker.onmessage = ({ data }: MessageEvent<{ id: number; result: never; problem?: string }>) => {
        const task = this.waiting.get(data.id);
        this.waiting.delete(data.id);
        if (data.problem) task?.failed(new Error(data.problem)); else task?.done(data.result);
      };
      this.worker.onerror = () => this.takeOver();
    } catch { this.worker = null; }
  }

  private takeOver() {
    this.worker?.terminate();
    this.worker = null;
    const left = [...this.waiting.values()];
    this.waiting.clear();
    for (const task of left) this.here(task);
  }
  private here({ job, done, failed }: Waiting) {
    this.inPage = this.inPage.then(async () => { try { done(await (await import('./jobs')).run(job) as never); } catch (error) { failed(error as Error); } });
  }
  do<K extends Job['kind']>(job: Extract<Job, { kind: K }>): Promise<Results[K]> {
    return new Promise((done, failed) => {
      const task: Waiting = { job, done, failed };
      if (!this.worker) { this.here(task); return; }
      const id = ++this.next;
      this.waiting.set(id, task);
      this.worker.postMessage({ id, job });
    });
  }
}

/** Downloads and opens figures and lifts, each once. A failed one is forgotten, so asking again tries again. */
export class FigureLibrary {
  readonly bodies = new Map<Figure, Body>();
  /** How the fibers run on every muscle, once it is drawn. */
  chart: Float32Array<ArrayBuffer> | null = null;
  readonly lifts = new Map<string, Lift>();
  private crew = new Crew();
  private asked = new Map<string, Promise<unknown>>();

  constructor(private base: string) {}

  private once<T>(key: string, make: () => Promise<T>): Promise<T> {
    const known = this.asked.get(key) as Promise<T> | undefined;
    if (known) return known;
    const made = make().catch((error: unknown) => { this.asked.delete(key); throw error; });
    this.asked.set(key, made);
    return made;
  }
  private async download(name: string): Promise<ArrayBuffer> {
    const response = await fetch(`${this.base}figures/${name}`);
    if (!response.ok) throw new Error(`${name} could not be read (${response.status}).`);
    return response.arrayBuffer();
  }

  body(figure: Figure): Promise<Body> {
    return this.once(figure, async () => {
      const body: Body = await this.crew.do({ kind: 'body', figure, file: await this.download(bodyFile(figure)) });
      this.bodies.set(figure, body);
      // The fibers only matter once a muscle is lit, so nobody waits for them.
      void this.crew.do({ kind: 'fibres', figure }).then(fibres => { body.fibres = fibres; }, () => { /* lit muscles stay plain red */ });
      void this.once('chart', async () => { this.chart = await this.crew.do({ kind: 'chart' }); }).catch(() => { /* the same */ });
      return body;
    });
  }
  lift(figure: Figure, lift: LiftName): Promise<Lift> {
    return this.once(figure + lift, async () => {
      await this.body(figure);
      const [file] = await Promise.all([this.download(liftFile(figure, lift)),
        this.once(`${figure} joints`, async () => this.crew.do({ kind: 'rig', figure, file: await this.download(rigFile(figure)) }))]);
      const opened: Lift = await this.crew.do({ kind: 'lift', figure, file });
      this.lifts.set(figure + lift, opened);
      return opened;
    });
  }
}
