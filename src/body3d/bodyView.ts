import { fibresOf } from './fibreMaker';
import { loadPacked, type Figure, type FigureHead, type LiftHead, type LiftName, type OrganHead } from './figureFile';
import { clamp, easeOut, inOut, mix, span } from './matrix';
import { screenBeat } from './pace';
import type { BodyShape, Reshaper } from './reshape/reshaper';
import type { Growth, Measures } from './reshape/tapes';
import { BodyStage, MUSCLE_GROUPS, WAKE_LENGTH, type BodyMark, type Camera, type MuscleGroup, type Organ, type Spot, type StageShape } from './stage';

export type BodyMode = 'standing' | 'squat' | LiftName;
/** Bottom, top and half width as shares of the figure's height, then the turn. */
type Framing = readonly [bottom: number, top: number, halfWidth: number, angle: number];
const FRAMES = {
  all: [-.01, 1, .235, -.42], allBack: [-.01, 1, .235, 2.72], legs: [-.01, .6, .2, -.42], legsBack: [-.01, .6, .2, 2.72], back: [.5, 1.01, .24, 2.72],
  chest: [.5, 1.01, .24, -.38], shoulders: [.5, 1.01, .24, -.38], arms: [.42, 1.01, .24, -.38], core: [.42, 1.01, .24, -.38],
  head: [.795, 1.015, .175, -.42],
} satisfies Record<MuscleGroup | 'all' | 'allBack' | 'legsBack' | 'head', Framing>;
export type FrameName = keyof typeof FRAMES;
/** How strongly the muscles light on each of two figures, 0 to 1. */
export type PairLight = readonly [left: number, right: number];
const PAIR_TURN = .55, PAIR_SECONDS = 1.5;
/** Where on the canvas the figure stands, in CSS pixels. */
export interface Place { left: number; top: number; width: number; height: number }
/** The muscles that do most of each lift's work: front of the thighs and glutes; chest and shoulders; glutes, back of the
 * thighs and back. The triceps press too, but the figure's arm is one area and the biceps and forearm would light with them. */
const LIFT_MUSCLES: Record<Exclude<BodyMode, 'standing'>, readonly number[]> = { squat: [1, 2], bench: [5, 7], deadlift: [2, 3, 6] };
const REP = { down: 1.3, hold: .15, up: 1.15, rest: .3 }, REP_LENGTH = REP.down + REP.hold + REP.up + REP.rest;
const TURN_PER_PIXEL = .012, CAMERA_SECONDS = .9, NO_MARKS: readonly BodyMark[] = [], NO_ORGANS: readonly Organ[] = [];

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
/** The camera for a canvas of this size that puts a framing inside one part of it. */
export function frameInside(framing: Framing, tall: number, place: Place, width: number, height: number): Camera {
  const inner = frameFor(framing, tall, place.width, place.height);
  return { ...inner, half: inner.half * height / place.height,
    x: (place.left + place.width / 2) / width * 2 - 1, y: 1 - (place.top + place.height / 2) / height * 2 };
}
/** Height and width to fit in metres, the height to look at, and the turn and tilt that show the lift best. */
const GYM_VIEWS = { squat: [2, 1.8, .98, -.72, .06], bench: [1.72, 2.05, .56, -.8, .3], deadlift: [2, 1.8, .9, -1.25, .08] } as const;
export function gymFrame(width: number, height: number, lift: Exclude<BodyMode, 'standing'> = 'squat'): Camera {
  const [tall, wide, cy, angle, up] = GYM_VIEWS[lift];
  return { half: height / 2 / Math.min(height * .86 / tall, width * .96 / wide), cy, x: 0, y: 0, angle, up };
}
const pulse = (t: number) => [0, .28].reduce((sum, b, i) => sum + (i ? .6 : 1) * Math.exp(-(((t % 1.1 - b - .08) / .07) ** 2)), 0);

/**
 * Runs one figure on screen. It draws only while something moves (waking, a turn, a squat, settling hair), so a still
 * figure costs no battery. With reduced motion there is no waking or repeating: the figure is simply shown.
 */
export class BodyView {
  private stage: BodyStage;
  private lights = new Float32Array(10);
  private organs: Record<Organ, number> = { heart: 0, brain: 0 };
  private request = 0;
  private last = 0;
  private wake: number;
  private lift = 0;
  /** Where a squat's depth comes from when something else, such as a video, sets the pace. */
  private paced: { depth: () => number; moving: boolean } | null = null;
  private turn = 0;
  private spin = 0;
  private held = false;
  /** Seconds a change of shape takes. */
  private shaping = 0;
  private from: Camera | null = null;
  private moved = 1;
  private camera: Camera | null = null;
  private mode: BodyMode = 'standing';
  private muscle: MuscleGroup | null = null;
  /** Set by `stand`, for a figure that shares its canvas with a screen's text. */
  private standing: { frame: FrameName; lights: readonly number[]; place: Place; marks: readonly BodyMark[]; organs: readonly Organ[]; pair?: PairLight } | null = null;
  /** How far one figure has parted into two, 0 to 1. */
  private parted = 1;
  private pairLights = [new Float32Array(10), new Float32Array(10)] as const;
  private resized: ResizeObserver;
  /** Called after each picture; `front` is true once the figure has settled facing the viewer. */
  onDrawn?: (front: boolean) => void;
  private closed = new AbortController();
  private measuring = false;

  private shaper: Promise<Reshaper> | null = null;

  constructor(private canvas: HTMLCanvasElement, stage: BodyStage, private still: boolean, wake = true, private openShaper?: () => Promise<Reshaper>, private openLift?: (name: LiftName) => Promise<void>) {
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
    const view = new BodyView(canvas, stage, options.still, options.wake, async () => {
      const [{ reshaperFor }, shares] = await Promise.all([import('./reshape/reshaper'), loadPacked(`${figure}-shares`)]);
      return reshaperFor(figure, body, shares);
    }, async name => stage.addLift(name, await loadPacked<LiftHead>(`${figure}-${name}`, options.signal)));
    // The fibers only show on a lit muscle, so nobody waits for them.
    void fibresOf(figure, body).then(fibres => { stage.setFibres(fibres); view.refresh(); });
    return view;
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

  /** Brings a lift that has a file of its own, before `show` asks for it. */
  async bring(name: LiftName) { await this.openLift?.(name); }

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

  /** Shows the lift at the depth this returns, asked before each picture while `moving`, and once when it stops. */
  follow(depth: () => number, moving: boolean) { this.paced = { depth, moving }; this.refresh(); }

  /** Stands the figure in one part of the canvas with these muscle numbers lit, these joints ringed and these organs showing. */
  stand(frame: FrameName, lights: readonly number[], place: Place, marks: readonly BodyMark[] = NO_MARKS, organs: readonly Organ[] = NO_ORGANS, pair?: PairLight) {
    const old = this.standing;
    if (old && old.frame === frame && String(old.lights) === String(lights) && String(old.organs) === String(organs) && JSON.stringify(old.marks) === JSON.stringify(marks) && String(old.pair) === String(pair) && (['left', 'top', 'width', 'height'] as const).every(k => old.place[k] === place[k])) return;
    if (!old?.pair !== !pair) { this.from = null; this.moved = 1; this.turn = this.spin = 0; this.parted = this.still ? 1 : 0; this.pairLights.forEach(lights => lights.fill(0)); }
    // A new view glides there; a resize during a glide keeps gliding.
    else if (old && !this.still && this.camera && old.frame !== frame) { this.from = { ...this.camera }; this.moved = 0; this.turn = this.spin = 0; }
    else if (old && !this.still && this.camera && this.moved >= 1 && Math.abs(old.place.height - place.height) + Math.abs(old.place.top - place.top) > 2) {
      this.from = { ...this.camera, angle: this.camera.angle - this.turn }; this.moved = 0;
    }
    this.standing = { frame, lights, place, marks, organs, ...(pair ? { pair } : {}) };
    this.refresh();
  }

  /** The body for these measurements, or the sculpted one without them, for `reshape`. The first one takes longer, because the figure is studied first. */
  async shapeFor(measures: Measures | null, growth?: Growth): Promise<BodyShape> {
    if (!this.openShaper) throw new Error('This figure cannot be reshaped.');
    // A failed download may work the next time.
    this.shaper ??= this.openShaper().catch((error: unknown) => { this.shaper = null; throw error; });
    return (await this.shaper).fit(measures, growth);
  }

  /** Glides the standing figure, or the left of two, into someone's own shape, or back to the sculpted one with null. `right` is the other of two. */
  reshape(shape: StageShape | null, seconds = .65, right: StageShape | null = null) {
    this.stage.reshape(shape); this.stage.reshape(right, 1); this.shaping = this.still ? 0 : seconds;
    if (this.still) this.stage.glideShape(1);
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

  /** The organ under a finger, among those showing. */
  organAt(x: number, y: number): Organ | null { const organ = this.stage.organAt(x, y); return organ && this.standing?.organs.includes(organ) ? organ : null; }

  spot(part: Spot) { return this.stage.spot(part); }

  /** The ringed joint under a finger. */
  markAt(x: number, y: number) { return this.stage.markAt(this.standing?.marks ?? NO_MARKS, x, y); }

  private refresh() { if (!this.request && !this.measuring && !this.closed.signal.aborted) { this.last = 0; this.stage.pace.rest(); this.request = requestAnimationFrame(this.frame); } }

  private frame = (now: number) => {
    const gap = this.last ? now - this.last : 0, dt = Math.min(.05, gap / 1000);
    this.last = now; this.request = 0;
    if (gap) this.stage.pace.add(gap);
    const width = this.canvas.clientWidth, height = this.canvas.clientHeight;
    if (!width || !height) return;

    let busy = false;
    const lit = this.standing ? this.standing.lights : this.mode !== 'standing' ? LIFT_MUSCLES[this.mode] : this.muscle ? MUSCLE_GROUPS[this.muscle] as readonly number[] : [];
    for (let g = 0; g < this.lights.length; g++) {
      const goal = lit.includes(g) ? 1 : 0, left = goal - this.lights[g];
      if (this.still || Math.abs(left) < .004) this.lights[g] = goal;
      else { this.lights[g] += left * Math.min(1, dt * 9); busy = true; }
    }
    for (const organ of ['heart', 'brain'] as const) {
      const goal = this.standing?.organs.includes(organ) ? 1 : 0, left = goal - this.organs[organ];
      if (this.still || Math.abs(left) < .004) this.organs[organ] = goal;
      else { this.organs[organ] += left * Math.min(1, dt * 6); busy = true; }
    }
    if (!this.held && this.spin) {
      this.turn += this.spin * dt; this.spin *= Math.exp(-dt * 3.2);
      if (Math.abs(this.spin) < .02) this.spin = 0; else busy = true;
    }
    if (this.mode === 'standing' && this.stage.reshaping) { this.stage.glideShape(this.shaping ? dt / this.shaping : 1); if (this.stage.reshaping) busy = true; }
    const pair = this.standing?.pair;
    if (pair && this.standing) {
      const { place, frame } = this.standing, half = place.width / 2;
      this.wake = WAKE_LENGTH; this.camera = null;
      this.parted = Math.min(1, this.parted + dt / PAIR_SECONDS);
      if (this.parted < 1) busy = true;
      // Both start in the middle, where the split picture shows one whole body, and step apart.
      const apart = inOut(this.parted);
      const cameras = ([0, 1] as const).map(side => {
        const camera = frameInside(FRAMES[frame], this.stage.tall, { ...place, left: place.left + half / 2 + (side - .5) * half * apart, width: half }, width, height);
        // Each turned a little toward the other, as two people talking stand.
        return { ...camera, angle: (side ? -PAIR_TURN : PAIR_TURN) * apart + this.turn };
      }) as [Camera, Camera];
      this.pairLights.forEach((lights, side) => lights.forEach((was, g) => {
        const goal = lit.includes(g) ? pair[side] * apart : 0, left = goal - was;
        if (this.still || Math.abs(left) < .004) lights[g] = goal; else { lights[g] += left * Math.min(1, dt * 5); busy = true; }
      }));
      this.stage.drawPair(cameras, this.pairLights, (place.left + half) / width);
      this.onDrawn?.(false);
    } else if (this.mode !== 'standing') {
      const camera = gymFrame(width, height, this.mode);
      camera.angle += this.turn; this.camera = camera;
      if (this.paced) busy ||= this.paced.moving;
      else if (!this.still) { this.lift += dt; busy = true; }
      this.stage.drawLift(this.mode, this.paced ? this.paced.depth() : this.still ? .98 : squatDepth(this.lift), camera, this.lights, dt, this.still);
    } else {
      let camera = this.standing ? frameInside(FRAMES[this.standing.frame], this.stage.tall, this.standing.place, width, height)
        : frameFor(FRAMES[this.muscle ?? 'all'], this.stage.tall, width, height);
      if (this.from && this.moved < 1) {
        this.moved = clamp(this.moved + dt / CAMERA_SECONDS);
        camera = glide(this.from, camera, inOut(this.moved));
        if (this.moved < 1) busy = true;
      }
      camera.angle += this.turn; this.camera = camera;
      if (this.wake < WAKE_LENGTH) { this.wake = Math.min(WAKE_LENGTH, this.wake + dt); busy = true; }
      const waking = this.wake < WAKE_LENGTH, glow = this.muscle || this.standing ? 0 : easeOut(span(this.wake, [1.35, 1.9]));
      this.stage.drawStanding(this.wake, camera, this.lights, waking && this.wake > 1.6 ? pulse(this.wake) : 0, { heart: Math.max(glow, this.organs.heart), brain: Math.max(glow, this.organs.brain) }, dt, this.still);
      if (this.standing?.marks.length && !waking) this.stage.drawMarks(this.standing.marks);
      this.onDrawn?.(!waking && this.moved >= 1 && Math.cos(camera.angle) > .45);
    }
    if (busy || this.held || this.stage.hair.stirring) this.request = requestAnimationFrame(this.frame);
  };
}

/** Partway from one camera to another, turning the short way round. */
function glide(a: Camera, b: Camera, k: number): Camera {
  const turn = b.angle - a.angle, short = turn - Math.round(turn / (2 * Math.PI)) * 2 * Math.PI;
  return { half: Math.exp(mix(Math.log(a.half), Math.log(b.half), k)), cy: mix(a.cy, b.cy, k), x: mix(a.x, b.x, k), y: mix(a.y, b.y, k), angle: a.angle + short * k };
}
