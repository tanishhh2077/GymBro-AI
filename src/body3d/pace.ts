const SIXTY = 1000 / 60;

/**
 * Keeps the movement even. When pictures keep coming late, this first asks for a lighter figure in the closer views,
 * then for a little less fineness, and stays there: a softer edge is far harder to notice than a stutter.
 */
export class Pace {
  /** True once closer views should use the lighter figure. */
  lighter = false;
  /** Share of the full sharpness to draw at. */
  ease = 1;
  private beat = SIXTY;
  private slow = 0;
  private late: { frames: number; time: number } | null = null;

  /** Starts afresh for a screen that shows a new picture every beat milliseconds. */
  begin(beat: number) { this.beat = beat; this.lighter = false; this.ease = 1; this.slow = 0; this.late = null; }

  /** Forget the running count after a pause, so the wait is not read as slowness. */
  rest() { this.late = null; }

  /** gap is the time since the last picture, in milliseconds. */
  add(gap: number) {
    if (gap > 250) { this.late = null; return; }
    const late = this.late ??= { frames: 0, time: 0 };
    late.frames++; late.time += gap;
    if (late.time < 700) return;
    const behind = 1 - late.frames * this.beat / late.time;
    this.late = null;
    if (behind < .04) { this.slow = 0; return; }
    if (++this.slow < 2 && behind < .15) return;
    this.slow = 0;
    if (!this.lighter) this.lighter = true; else this.ease = Math.max(.7, this.ease * .9);
  }
}

/** The beat to aim for: 60 a second, or the slower rate a phone holds its screen to, as in Low Power Mode. */
export function beatFrom(gaps: readonly number[]): number {
  const median = [...gaps].sort((a, b) => a - b)[gaps.length >> 1] ?? SIXTY;
  return median < 22 ? SIXTY : Math.min(50, median);
}

/**
 * Learns how often the screen shows a new picture, by watching it while nothing is drawn. Once drawing starts, a phone
 * that is held back and one that is struggling look the same.
 */
export function screenBeat(signal: AbortSignal): Promise<number> {
  return new Promise(resolve => {
    const gaps: number[] = [];
    let last = 0;
    const tick = (now: number) => {
      if (signal.aborted) { resolve(SIXTY); return; }
      if (last) gaps.push(now - last);
      last = now;
      if (gaps.length < 9) requestAnimationFrame(tick); else resolve(beatFrom(gaps));
    };
    requestAnimationFrame(tick);
  });
}
