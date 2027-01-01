import type { Vec3 } from '../../src/body3d/figureFile';
import { clamp } from '../../src/body3d/matrix';
import type { Lift, LiftName } from '../figure/files';
import { liftJoint, type FigureStage } from '../figure/stage';
import { FULL_TURN } from './camera';

interface Shot {
  /** The turn, the tilt, the middle, and the height and width to fit in metres; slim is the width on a phone. */
  readonly camera: { angle: number; up: number; cy: number; tall: number; wide: number; slim: number };
  /** Seconds to go down, stay, come up and breathe. */
  readonly tempo: readonly [number, number, number, number];
  /** The angle that is measured: the middle joint, between the other two. */
  readonly joints: readonly [string, string, string];
}
export const SHOTS: Readonly<Record<LiftName, Shot>> = {
  squat: { camera: { angle: -1, up: .05, cy: .90, tall: 1.98, wide: 1.9, slim: 1.7 }, tempo: [1.9, .3, 1.4, .8], joints: ['Thigh_L', 'Shin_L', 'Foot_L'] },
  bench: { camera: { angle: -.75, up: .34, cy: .52, tall: 1.78, wide: 2.2, slim: 2.05 }, tempo: [1.9, .3, 1.3, .8], joints: ['UpperArm_L', 'ForeArm_L', 'Hand_L'] },
  deadlift: { camera: { angle: -.9, up: .06, cy: .86, tall: 1.95, wide: 1.95, slim: 1.75 }, tempo: [1.6, .6, 1.7, .8], joints: ['Neck', 'Thigh_L', 'Shin_L'] },
};
const LIMBS: readonly (readonly [string, string])[] = [['Neck', 'Head'], ['Neck', 'Pelvis'], ...['R', 'L'].flatMap((s): [string, string][] => [
  ['Neck', `UpperArm_${s}`], [`UpperArm_${s}`, `ForeArm_${s}`], [`ForeArm_${s}`, `Hand_${s}`], ['Pelvis', `Thigh_${s}`], [`Thigh_${s}`, `Shin_${s}`], [`Shin_${s}`, `Foot_${s}`]])];

/** How far through a rep the figure is, 0 to 1, at a natural speed. */
export function repDepth(seconds: number, [down, stay, up, breathe]: Shot['tempo']): number {
  const t = seconds % (down + stay + up + breathe), ease = (x: number) => x * x * (3 - 2 * x);
  return t < down ? ease(t / down) : t < down + stay ? 1 : t < down + stay + up ? 1 - ease((t - down - stay) / up) : 0;
}
/** The angle at b, in degrees. */
export function angleAt(a: Vec3, b: Vec3, c: Vec3): number {
  const p = a.map((v, i) => v - b[i]), q = c.map((v, i) => v - b[i]), dot = p[0] * q[0] + p[1] * q[1] + p[2] * q[2];
  return Math.acos(Math.max(-1, Math.min(1, dot / (Math.hypot(...p) * Math.hypot(...q))))) * 180 / Math.PI;
}
/** The joint angle a lift is known by. A squat and a deadlift are seen from the side; a press is measured at the elbow itself. */
export function liftAngle(name: LiftName, lift: Lift, depth: number, turn: number): number {
  const seen = (joint: string): Vec3 => {
    const p = liftJoint(lift, depth, joint);
    return name === 'bench' ? p : name === 'squat' ? [Math.cos(turn) * p[0] + Math.sin(turn) * p[2], p[1], 0] : [0, p[1], p[2]];
  };
  const [a, b, c] = SHOTS[name].joints;
  return Math.round(angleAt(seen(a), seen(b), seen(c)));
}

/** Draws the joints, the limbs and the measured angle over the figure. */
export function drawMarks(canvas: HTMLCanvasElement, stage: FigureStage, name: LiftName, lift: Lift, depth: number, angle: number, slim: boolean) {
  const draw = canvas.getContext('2d'), width = canvas.clientWidth, height = canvas.clientHeight, sharp = Math.min(2, window.devicePixelRatio || 1);
  if (!draw || !width) return;
  const w = Math.round(width * sharp), h = Math.round(height * sharp);
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  draw.setTransform(sharp, 0, 0, sharp, 0, 0); draw.clearRect(0, 0, width, height); draw.lineCap = draw.lineJoin = 'round';
  const size = .8 + .2 * clamp((window.innerHeight - 500) / 400) + .25 * clamp((window.innerHeight - 900) / 400);
  const at = (joint: string) => { const p = liftJoint(lift, depth, joint), [x, y] = stage.place(joint === 'Head' ? [p[0], p[1] + .08, p[2]] : p); return { x, y }; };
  // The far side is drawn fainter, so the two legs don't read as one.
  for (const [from, to] of LIMBS) {
    const a = at(from), b = at(to);
    draw.strokeStyle = to.endsWith('_R') ? 'rgba(241,236,226,.25)' : 'rgba(241,236,226,.9)'; draw.lineWidth = 1.6 * size;
    draw.beginPath(); draw.moveTo(a.x, a.y); draw.lineTo(b.x, b.y); draw.stroke();
  }
  for (const [, joint] of LIMBS) { const p = at(joint); draw.fillStyle = joint.endsWith('_R') ? '#6f6b64' : '#f1ece2'; draw.beginPath(); draw.arc(p.x, p.y, 3.4 * size, 0, 7); draw.fill(); }
  const [a, b, c] = SHOTS[name].joints.map(at), start = Math.atan2(a.y - b.y, a.x - b.x);
  let sweep = Math.atan2(c.y - b.y, c.x - b.x) - start;
  sweep -= Math.round(sweep / FULL_TURN) * FULL_TURN;
  const arc = () => draw.arc(b.x, b.y, 30 * size, start, start + sweep, sweep < 0);
  draw.fillStyle = 'rgba(241,236,226,.28)'; draw.beginPath(); draw.moveTo(b.x, b.y); arc(); draw.fill();
  draw.strokeStyle = '#f1ece2'; draw.lineWidth = 2 * size; draw.beginPath(); arc(); draw.stroke();
  // The number stands clear of the limbs: beside the knee, under the elbow, in front of the hip.
  const font = (slim ? 34 : 54) * size, text = `${angle}°`;
  draw.font = `200 ${font}px Inter, sans-serif`; draw.textBaseline = 'middle'; draw.textAlign = 'left'; draw.fillStyle = '#f1ece2'; draw.shadowColor = '#000'; draw.shadowBlur = 14;
  const wide = draw.measureText(text).width;
  const [x, y] = name === 'squat' ? [Math.min(b.x, at('Shin_R').x) - 24 * size - wide, b.y + 26 * size] : name === 'bench' ? [b.x + 22 * size, Math.max(b.y, at('ForeArm_R').y) + 78 * size] : [b.x + 62 * size, b.y - 8 * size];
  draw.fillText(text, Math.max(14, Math.min(width - wide - 14, x)), y); draw.shadowBlur = 0;
}
