import { cardioSessions, nights, type HealthReading } from '@/core/health';
import type { MuscleGroup } from '@/types/training';

export type Organ = 'heart' | 'brain';
export type Part = MuscleGroup | Organ;
/** The brain is named for what it shows. */
export const ORGAN_NAMES: Record<Organ, string> = { heart: 'Heart', brain: 'Sleep' };

/** The organs there is something to say about; the others are not drawn or named. */
export function organsWith(reading: HealthReading | null): readonly Organ[] {
  if (!reading) return [];
  const { restingHeartRate, heartRateVariability, vo2Max } = reading.daily;
  const heart = restingHeartRate || heartRateVariability || vo2Max || cardioSessions(reading).length;
  return [...(heart ? ['heart' as const] : []), ...(nights(reading).length ? ['brain' as const] : [])];
}
