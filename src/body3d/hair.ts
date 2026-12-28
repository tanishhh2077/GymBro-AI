import type { Figure, Vec3 } from './figureFile';
import { mix } from './matrix';

/** One spring for the end of the ponytail and one for short hair, both dragged along by the head. */
export class HairSpring {
  private at: Vec3 | null = null;
  private x: Vec3 = [0, 0, 0];
  private v: Vec3 = [0, 0, 0];
  private yaw = 0;
  private lag = 0;
  private lagSpeed = 0;
  private who = '';

  /** True while the hair is still settling after a move. */
  get stirring() {
    const at = this.at;
    return Math.hypot(...this.v) > .004 || Math.abs(this.lagSpeed) > .01 || (!!at && Math.hypot(...this.x.map((x, i) => x - at[i])) > .0008);
  }

  /** Moves the springs to the head's new place and gives the drift the shader needs. A jump starts them afresh. */
  drift(who: string, figure: Figure, tie: Vec3, yaw: number, dt: number, still: boolean): Vec3 {
    const c = Math.cos(yaw), s = Math.sin(yaw), l = [tie[0], tie[1] - .17, tie[2] - .05];
    const p: Vec3 = [c * l[0] + s * l[2], l[1], c * l[2] - s * l[0]], from = this.at;
    if (still || !from || this.who !== who || dt > .3 || Math.hypot(...p.map((x, i) => x - from[i])) > .5) {
      this.at = p; this.x = [...p]; this.v = [0, 0, 0]; this.lag = this.lagSpeed = 0; this.yaw = yaw; this.who = who;
      return [0, 0, 0];
    }
    const steps = Math.max(1, Math.ceil(dt * 120)), q = dt / steps, turn = 2 * Math.PI;
    const dy = yaw - this.yaw - Math.round((yaw - this.yaw) / turn) * turn;
    for (let i = 1; i <= steps; i++) {
      for (let a = 0; a < 3; a++) {
        const goal = mix(from[a], p[a], i / steps);
        this.v[a] += (78 * (goal - this.x[a]) - 3.9 * this.v[a]) * q;
        this.x[a] += this.v[a] * q;
      }
      this.lag -= dy / steps;
      this.lagSpeed += (-300 * this.lag - 10 * this.lagSpeed) * q;
      this.lag += this.lagSpeed * q;
    }
    this.at = p; this.yaw = yaw; this.lag = Math.max(-.5, Math.min(.5, this.lag));
    const d = this.x.map((x, i) => x - p[i]), length = Math.hypot(...d), far = .085;
    if (length > far) d.forEach((x, i) => { d[i] = x * far / length; this.x[i] = p[i] + d[i]; });
    // Rising and dropping swings it back and in, sideways it is free, and it never goes through the neck.
    const z = s * d[0] + c * d[2] - Math.abs(d[1]) * .8;
    return [c * d[0] - s * d[2], this.lag * (figure === 'male' ? .30 : .16), Math.min(.006, z)];
  }
}
