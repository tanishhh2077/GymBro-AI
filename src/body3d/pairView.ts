import { fibresOf } from './fibreMaker';
import { loadPacked, type Figure, type FigureHead, type OrganHead } from './figureFile';
import { screenBeat } from './pace';
import { openStage, type BodyStage, type Camera } from './stage';

/** How deep each of the two squats is at a moment. */
export type PairDepths = (time: number) => readonly [then: number, now: number];
/** The front of the thighs and the glutes, lit on the newer squat only, which tells the two apart. */
const LIT = Float32Array.from({ length: 10 }, (_, group) => group === 1 || group === 2 ? 1 : 0), UNLIT = new Float32Array(10);
const PAUSE = .6;

/** Close to a side view, where depth shows best. */
function camera(width: number, height: number): Camera {
  return { half: height / 2 / Math.min(height * .84 / 2, width * .94 / 1.3), cy: .95, x: 0, y: 0, angle: -1.08, up: .06 };
}

/** Two squats side by side on one canvas. It draws while they play, and otherwise only when something changes. */
export class PairView {
  private request = 0;
  private last = 0;
  private time = 0;
  private playing = false;
  private closed = new AbortController();
  private resized: ResizeObserver;
  private depths: PairDepths = () => [0, 0];
  private from = 0;
  private to = 0;
  /** Told where the squats are, in seconds from the bottom, on every picture. */
  onTime?: (time: number) => void;

  constructor(private canvas: HTMLCanvasElement, private stage: BodyStage) {
    this.resized = new ResizeObserver(() => this.refresh());
    this.resized.observe(canvas);
  }
  static async open(canvas: HTMLCanvasElement, bones: HTMLCanvasElement, figure: Figure, signal: AbortSignal, onLost: () => void) {
    const [body, organs, beat] = await Promise.all([loadPacked<FigureHead>(figure, signal), loadPacked<OrganHead>('organs', signal), screenBeat(signal)]);
    if (signal.aborted) throw new DOMException('Closed before it opened.', 'AbortError');
    const fibres = fibresOf(figure, body);
    const stage = await openStage(canvas, bones, figure, body, organs, ['squat'], signal, onLost);
    stage.pace.begin(beat);
    const view = new PairView(canvas, stage);
    void fibres.then(made => { stage.setFibres(made); view.refresh(); });
    return view;
  }
  dispose() { this.closed.abort(); cancelAnimationFrame(this.request); this.resized.disconnect(); this.stage.dispose(); }

  show(depths: PairDepths, from: number, to: number) { this.depths = depths; this.from = from; this.to = to; this.refresh(); }
  play(on: boolean) { this.playing = on; this.refresh(); }
  seek(time: number) { this.time = time; this.refresh(); }

  private refresh() { if (!this.request && !this.closed.signal.aborted) { this.last = 0; this.stage.pace.rest(); this.request = requestAnimationFrame(this.frame); } }
  private frame = (now: number) => {
    const gap = this.last ? now - this.last : 0, dt = Math.min(.05, gap / 1000);
    this.last = now; this.request = 0;
    if (gap) this.stage.pace.add(gap);
    const width = this.canvas.clientWidth, height = this.canvas.clientHeight;
    if (!width || !height) return;
    if (this.playing) {
      // A breath at the top before it starts over.
      this.time += dt; if (this.time > this.to + PAUSE) this.time = this.from;
      this.onTime?.(Math.min(this.time, this.to));
    }
    const view = camera(width / 2, height);
    this.depths(this.time).forEach((depth, half) => this.stage.drawSquat(depth, view, half ? LIT : UNLIT, dt, !this.playing, half as 0 | 1));
    if (this.playing) this.request = requestAnimationFrame(this.frame);
  };
}
