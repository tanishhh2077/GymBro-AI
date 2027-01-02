/** Texture size. It repeats in every direction, and a power of two lets the chip make smaller copies for far views. */
export const GRAIN_SIZE = 64;

/**
 * A block of smooth random unevenness for the metal's surface: how it leans along x, y and z, then its height. The chip
 * blends it away with distance, so it never shimmers the way noise worked out for each pixel does.
 */
export function makeGrain(): Uint8Array<ArrayBuffer> {
  const N = GRAIN_SIZE, height = new Float32Array(N ** 3), ease = (t: number) => t * t * (3 - 2 * t);
  let seed = 7;
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  for (const [step, strength] of [[16, .30], [8, .32], [4, .38]]) {
    const cells = N / step, knots = Float32Array.from({ length: cells ** 3 }, random);
    const knot = (x: number, y: number, z: number) => knots[((z % cells) * cells + y % cells) * cells + x % cells];
    for (let z = 0, i = 0; z < N; z++) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++, i++) {
      const X = Math.floor(x / step), Y = Math.floor(y / step), Z = Math.floor(z / step), a = ease(x / step - X), b = ease(y / step - Y), c = ease(z / step - Z);
      const row = (j: number, k: number) => knot(X, Y + j, Z + k) * (1 - a) + knot(X + 1, Y + j, Z + k) * a;
      height[i] += strength * ((row(0, 0) * (1 - b) + row(1, 0) * b) * (1 - c) + (row(0, 1) * (1 - b) + row(1, 1) * b) * c);
    }
  }
  const at = (x: number, y: number, z: number) => height[((z & N - 1) * N + (y & N - 1)) * N + (x & N - 1)];
  const slope = (d: number) => Math.max(0, Math.min(255, Math.round(127.5 - d * 560))), out = new Uint8Array(N ** 3 * 4);
  for (let z = 0, i = 0; z < N; z++) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++, i += 4) {
    out[i] = slope(at(x + 1, y, z) - at(x - 1, y, z)); out[i + 1] = slope(at(x, y + 1, z) - at(x, y - 1, z));
    out[i + 2] = slope(at(x, y, z + 1) - at(x, y, z - 1)); out[i + 3] = Math.round(at(x, y, z) * 255);
  }
  return out;
}
