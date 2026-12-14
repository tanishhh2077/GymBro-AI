import type { BodyMeasurementName } from '@/types/body';

/** Visible names of the fixed body measurements, in sentence case. */
export const BODY_MEASUREMENT_LABELS: Record<BodyMeasurementName, string> = {
  neck: 'Neck',
  chest: 'Chest',
  waist: 'Waist',
  hips: 'Hips',
  leftArm: 'Left arm',
  rightArm: 'Right arm',
  leftThigh: 'Left thigh',
  rightThigh: 'Right thigh',
};
