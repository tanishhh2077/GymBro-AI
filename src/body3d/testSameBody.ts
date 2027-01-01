type Places = ArrayLike<number>;

/**
 * How many points of the approved body have no point of a copy within `reach` metres. Both are lists of x, y, z in metres,
 * in the same pose. A copy packed with more triangles still has every approved point, so a true copy gives 0.
 * It catches a copy made from an older sculpture, such as one with the fingers from before their repair.
 */
export function pointsMissingFrom(copy: Places, approved: Places, reach = .002): number {
  const boxes = new Map<string, number[]>(), box = (v: number) => Math.floor(v / reach);
  for (let i = 0; i < copy.length; i += 3) {
    const key = `${box(copy[i])},${box(copy[i + 1])},${box(copy[i + 2])}`, inside = boxes.get(key);
    if (inside) inside.push(i); else boxes.set(key, [i]);
  }
  const near = (i: number) => {
    const x = box(approved[i]), y = box(approved[i + 1]), z = box(approved[i + 2]);
    for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (let c = -1; c < 2; c++)
      for (const o of boxes.get(`${x + a},${y + b},${z + c}`) ?? [])
        if (Math.hypot(copy[o] - approved[i], copy[o + 1] - approved[i + 1], copy[o + 2] - approved[i + 2]) <= reach) return true;
    return false;
  };
  let missing = 0;
  for (let i = 0; i < approved.length; i += 3) if (!near(i)) missing++;
  return missing;
}

/** Turns packed 0 to 65,535 places into metres, given the corners of the box they fill. */
export const inMetres = (places: Places, lo: readonly number[], hi: readonly number[]) =>
  Float64Array.from(places, (v, i) => lo[i % 3] + v / 65_535 * (hi[i % 3] - lo[i % 3]));
