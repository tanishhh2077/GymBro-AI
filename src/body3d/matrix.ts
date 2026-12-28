import type { Vec3 } from './figureFile';

export const clamp = (x: number) => Math.min(1, Math.max(0, x));
export const mix = (a: number, b: number, x: number) => a + (b - a) * x;
/** How far t is through the stretch from a to b, 0 to 1. */
export const span = (t: number, [a, b]: readonly [number, number]) => clamp((t - a) / (b - a));
export const inOut = (x: number) => x * x * x * (x * (6 * x - 15) + 10);
export const easeOut = (x: number) => 1 - (1 - x) ** 3;

// Matrices are column by column, as WebGL reads them.
export type Mat4 = Float32Array<ArrayBuffer>;
export function multiply(a: Mat4, b: Mat4): Mat4 {
  const out = new Float32Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
    let sum = 0;
    for (let k = 0; k < 4; k++) sum += a[k * 4 + r] * b[c * 4 + k];
    out[c * 4 + r] = sum;
  }
  return out;
}
export function perspective(fov: number, aspect: number, near: number, far: number): Mat4 {
  const t = 1 / Math.tan(fov / 2);
  return new Float32Array([t / aspect, 0, 0, 0, 0, t, 0, 0, 0, 0, (far + near) / (near - far), -1, 0, 0, 2 * far * near / (near - far), 0]);
}
export const orthographic = (w: number, h: number, d: number): Mat4 => new Float32Array([1 / w, 0, 0, 0, 0, 1 / h, 0, 0, 0, 0, -1 / d, 0, 0, 0, 0, 1]);
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (v: Vec3): Vec3 => { const l = Math.hypot(...v); return [v[0] / l, v[1] / l, v[2] / l]; };
export function lookAt(eye: Vec3, centre: Vec3): Mat4 {
  const z = unit([eye[0] - centre[0], eye[1] - centre[1], eye[2] - centre[2]]), x = unit(cross([0, 1, 0], z)), y = cross(z, x);
  return new Float32Array([x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dot(x, eye), -dot(y, eye), -dot(z, eye), 1]);
}
export function turnY(angle: number): Mat4 {
  const c = Math.cos(angle), s = Math.sin(angle);
  return new Float32Array([c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1]);
}
