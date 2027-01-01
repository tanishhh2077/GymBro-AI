import type { BodyMark } from '@/body3d/stage';
import type { SoreSpot } from '@/core/soreSpots';

/** Glowing marks for the spots that hurt, and small dots for the others. */
export const soreMarks = (spots: readonly SoreSpot[], sore: readonly SoreSpot[] = spots): readonly BodyMark[] =>
  // The glowing ones are drawn last, over the dots.
  [...spots].sort((a, b) => Number(sore.includes(a)) - Number(sore.includes(b))).map(({ id, joints }) => ({ key: id, joints, on: sore.includes(spots.find(spot => spot.id === id)!), glow: true }));
