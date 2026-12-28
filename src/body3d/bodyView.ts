import { loadPacked, type Figure, type FigureHead, type OrganHead } from './figureFile';
import { clamp, easeOut, inOut, mix, span } from './matrix';
import { screenBeat } from './pace';
import { BodyStage, MUSCLE_GROUPS, WAKE_LENGTH, type Camera, type MuscleGroup } from './stage';

export type BodyMode = 'standing' | 'squat';
/** Bottom, top and half width as shares of the figure's height, then the turn. */
type Framing = readonly [bottom: number, top: number, halfWidth: number, angle: number];
const FRAMES: Record<'all' | MuscleGroup, Framing> = {
  all: [-.01, 1, .235, -.42], legs: [-.01, .6, .2, -.42], back: [.5, 1.01, .24, 2.72],
  chest: [.5, 1.01, .24, -.38], shoulders: [.5, 1.01, .24, -.38], arms: [.42, 1.01, .24, -.38], core: [.42, 1.01, .24, -.38],
};
/** The front of the thighs and the glutes, which do most of a squat's work. */
const SQUAT_MUSCLES: readonly number[] = [1, 2];
const REP = { down: 1.3, hold: .15, up: 1.15, rest: .3 }, REP_LENGTH = REP.down + REP.hold + REP.up + REP.rest;
const TURN_PER_PIXEL = .012, CAMERA_SECONDS = .9;

/** How deep the squat is at a moment: down, a short hold, up, and a breath at the top. */
export function squatDepth(time: number): number {
  const t = time % REP_LENGTH, ease = (x: number) => x * x * (3 - 2 * x);
  if (t < REP.down) return .98 * ease(t / REP.down);
  if (t < REP.down + REP.hold) return .98;
  const rising = (t - REP.down - REP.hold) / REP.up;
  return rising < 1 ? .98 * (1 - ease(rising)) : 0;
}

/** The camera that fits a framing into a box of this size. */
export function frameFor([bottom, top, halfWidth, angle]: Framing, tall: number, width: number, height: number): Camera {
  const scale = Math.min(height * .88 / ((top - bottom) * tall), width / (2 * halfWidth * tall));
  return { half: height / 2 / scale, cy: (bottom + top) / 2 * tall, x: 0, y: 0, angle };
}
export function gymFrame(width: number, height: number): Camera {
  return { half: height / 2 / Math.min(height * .86 / 2, width * .96 / 1.8), cy: .98, x: 0, y: 0, angle: -.72, up: .06 };
}
const pulse = (t: number) => [0, .28].reduce((sum, b, i) => sum + (i ? .6 : 1) * Math.exp(-(((t % 1.1 - b - .08) / .07) ** 2)), 0);

/**
 * Runs one figure on screen. It draws only while something moves (waking, a turn, a squat, settling hair), so a still
 * figure costs no battery. With reduced motion there is no waking or repeating: the figure is simply shown.
 */
export class BodyView {
  private stage: BodyStage;
  private lights = new Float32Array(10);
  private request = 0;
  private last = 0;
  private wake: number;
  private lift = 0;
  private turn = 0;
  private spin = 0;
  private held = false;
  private from: Camera | null = null;
  private moved = 1;
  private camera: Camera | null = null;
  private mode: BodyMode = 'standing';
  private muscle: MuscleGroup | null = null;
  private resized: ResizeObserver;
  private closed = new AbortController();
  private measuring = false;

  constructor(private canvas: HTMLCanvasElement, stage: BodyStage, private still: boolean, wake = true) {
    this.stage = stage;
    this.wake = wake && !still ? 0 : WAKE_LENGTH;
    this.resized = new ResizeObserver(() => this.refresh());
    this.resized.observe(canvas);
    document.addEventListener('visibilitychange', this.returned);
    this.refresh();
  }

  static async open(canvas: HTMLCanvasElement, bones: HTMLCanvasElement, figure: Figure, options: { still: boolean; wake: boolean; signal: AbortSignal; onLost: () => void }) {
    const [body, organs, beat] = await Promise.all([loadPacked<FigureHead>(figure, options.signal), loadPacked<OrganHead>('organs', options.signal), screenBeat(options.signal)]);
    if (options.signal.aborted) throw new DOMException('Closed before it opened.', 'AbortError');
    const stage = new BodyStage(canvas, bones, figure, body, organs);
    stage.onLost = options.onLost;
    stage.pace.begin(beat);
    return new BodyView(canvas, stage, options.still, options.wake);
  }

  // Low Power Mode may have been switched while the app was out of sight, so watch the screen again before drawing on.
  private returned = () => {
    if (document.hidden || this.measuring) return;
    this.measuring = true;
    cancelAnimationFrame(this.request); this.request = 0;
    void screenBeat(this.closed.signal).then(beat => {
      this.measuring = false;
      if (this.closed.signal.aborted) return;
      this.stage.pace.begin(beat); this.refresh();
    });
  };

  dispose() {
    this.closed.abort(); document.removeEventListener('visibilitychange', this.returned);
    cancelAnimationFrame(this.request); this.resized.disconnect(); this.stage.dispose();
  }

  /** What to show. A change moves the camera there and forgets how far the figure was turned. */
  show(mode: BodyMode, muscle: MuscleGroup | null) {
    if (mode === this.mode && muscle === this.muscle) return;
    // The two scenes have different rooms, so the camera only glides within the standing one.
    const glide = mode === 'standing' && this.mode === 'standing' && !this.still;
    this.from = glide && this.camera ? { ...this.camera } : null;
    this.moved = this.from ? 0 : 1;
    if (this.mode !== mode) this.lift = 0;
    this.mode = mode; this.muscle = muscle; this.turn = this.spin = 0; this.wake = WAKE_LENGTH;
    this.refresh();
  }

  /** Follows a finger; the figure keeps a little of the speed when let go. */
  drag(pixels: number, seconds: number) {
    const angle = pixels * TURN_PER_PIXEL;
    this.held = true; this.turn += angle;
    if (seconds > 0) this.spin = mix(this.spin, angle / seconds, .4);
    this.refresh();
  }
  release(flick: boolean) { this.held = false; if (!flick || this.still) this.spin = 0; this.refresh(); }
  turnBy(angle: number) { this.turn += angle; this.spin = 0; this.refresh(); }

  muscleAt(x: number, y: number) { return this.mode === 'standing' ? this.stage.muscleAt(x, y) : null; }

  private refresh() { if (!this.request && !this.measuring) { this.last = 0; this.stage.pace.rest(); this.request = requestAnimationFrame(this.frame); } }

  private frame = (now: number) => {
    const gap = this.last ? now - this.last : 0, dt = Math.min(.05, gap / 1000);
    this.last = now; this.request = 0;
    if (gap) this.stage.pace.add(gap);
    const width = this.canvas.clientWidth, height = this.canvas.clientHeight;
    if (!width || !height) return;

    let busy = false;
    const lit = this.mode === 'squat' ? SQUAT_MUSCLES : this.muscle ? MUSCLE_GROUPS[this.muscle] as readonly number[] : [];
    for (let g = 0; g < this.lights.length; g++) {
      const goal = lit.includes(g) ? 1 : 0, left = goal - this.lights[g];
      if (this.still || Math.abs(left) < .004) this.lights[g] = goal;
      else { this.lights[g] += left * Math.min(1, dt * 9); busy = true; }
    }
    if (!this.held && this.spin) {
      this.turn += this.spin * dt; this.spin *= Math.exp(-dt * 3.2);
      if (Math.abs(this.spin) < .02) this.spin = 0; else busy = true;
    }
    if (this.mode === 'squat') {
      const camera = gymFrame(width, height);
      camera.angle += this.turn; this.camera = camera;
      if (!this.still) { this.lift += dt; busy = true; }
      this.stage.drawSquat(this.still ? .98 : squatDepth(this.lift), camera, this.lights, dt, this.still);
    } else {
      let camera = frameFor(FRAMES[this.muscle ?? 'all'], this.stage.tall, width, height);
      if (this.from && this.moved < 1) {
        this.moved = clamp(this.moved + dt / CAMERA_SECONDS);
        camera = glide(this.from, camera, inOut(this.moved));
        if (this.moved < 1) busy = true;
      }
      camera.angle += this.turn; this.camera = camera;
      if (this.wake < WAKE_LENGTH) { this.wake = Math.min(WAKE_LENGTH, this.wake + dt); busy = true; }
      const waking = this.wake < WAKE_LENGTH, glow = this.muscle ? 0 : easeOut(span(this.wake, [1.35, 1.9]));
      this.stage.drawStanding(this.wake, camera, this.lights, waking && this.wake > 1.6 ? pulse(this.wake) : 0, glow, dt, this.still);
    }
    if (busy || this.held || this.stage.hair.stirring) this.request = requestAnimationFrame(this.frame);
  };
}

/** Partway from one camera to another, turning the short way round. */
function glide(a: Camera, b: Camera, k: number): Camera {
  const turn = b.angle - a.angle, short = turn - Math.round(turn / (2 * Math.PI)) * 2 * Math.PI;
  return { half: Math.exp(mix(Math.log(a.half), Math.log(b.half), k)), cy: mix(a.cy, b.cy, k), x: mix(a.x, b.x, k), y: mix(a.y, b.y, k), angle: a.angle + short * k };
}
