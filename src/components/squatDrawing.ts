/**
 * Geometry for the landing page's drawn squat: a side view in centimetres, with
 * the floor at y = 0 and y pointing up. It is an illustration, never pose output.
 */
export interface Point { readonly x: number; readonly y: number }
export interface SquatPose {
  readonly toe: Point; readonly heel: Point; readonly ankle: Point; readonly knee: Point; readonly hip: Point;
  readonly shoulder: Point; readonly elbow: Point; readonly head: Point; readonly bar: Point;
}

const SHIN = 41, THIGH = 43, TORSO = 50;
/** The bar stays above the middle of the foot, so its path is a vertical line. */
const BAR_X = 6;
/** Radius of a full-size 20 kg plate (450 mm across). */
export const PLATE_RADIUS = 22.5;
const radians = (degrees: number) => degrees * Math.PI / 180;

/** Limb lengths stay fixed; only the joint angles change with depth (0 standing, 1 at the bottom). */
export function squatPose(depth: number): SquatPose {
  if (!Number.isFinite(depth) || depth < 0 || depth > 1) throw new RangeError('Squat depth must be from 0 to 1.');
  const shin = radians(5 + 27 * depth), thigh = radians(7 + 83 * depth);
  const ankle = { x: 0, y: 8 };
  const knee = { x: ankle.x + SHIN * Math.sin(shin), y: ankle.y + SHIN * Math.cos(shin) };
  const hip = { x: knee.x - THIGH * Math.sin(thigh), y: knee.y + THIGH * Math.cos(thigh) };
  const lean = Math.asin((BAR_X + 5 - hip.x) / TORSO);
  const shoulder = { x: hip.x + TORSO * Math.sin(lean), y: hip.y + TORSO * Math.cos(lean) };
  const elbowAngle = lean + radians(-12);
  return {
    toe: { x: 19, y: 0 }, heel: { x: -6, y: 0 }, ankle, knee, hip, shoulder,
    elbow: { x: shoulder.x - 25 * Math.sin(elbowAngle), y: shoulder.y - 25 * Math.cos(elbowAngle) },
    head: { x: shoulder.x + 23 * Math.sin(lean * .5), y: shoulder.y + 23 * Math.cos(lean * .5) },
    bar: { x: BAR_X, y: shoulder.y + 2 },
  };
}

/** The angle between hip, knee and ankle, in degrees; 180 is a straight leg. */
export function kneeAngle({ hip, knee, ankle }: SquatPose): number {
  const a = Math.atan2(hip.y - knee.y, hip.x - knee.x), b = Math.atan2(ankle.y - knee.y, ankle.x - knee.x);
  const difference = Math.abs(a - b) * 180 / Math.PI;
  return difference > 180 ? 360 - difference : difference;
}

const ease = (value: number) => { const t = Math.min(1, Math.max(0, value)); return t * t * (3 - 2 * t); };

/** Depth over one repetition: down, a short pause, and up. */
export function repDepth(progress: number): number {
  return progress < .5 ? ease((progress - .06) / .4) : 1 - ease((progress - .56) / .36);
}
