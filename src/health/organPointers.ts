import { nights, type HealthReading } from '@/core/health';
import { daysBetween } from '@/core/liftPlan';
import type { OrganPointer } from '@/home/BodyPointers';
import { organsWith } from '@/home/parts';
import { lengthText, metricText } from './healthText';

/** The heart and sleep with the number to show beside each. An older number would read as today's, so it is left out. */
export function organPointers(reading: HealthReading | null, now: number): readonly OrganPointer[] {
  return organsWith(reading).map(organ => {
    const night = organ === 'brain' ? nights(reading!).at(-1) : undefined, resting = organ === 'heart' ? reading!.daily.restingHeartRate?.at(-1) : undefined;
    const value = night?.asleep !== undefined && daysBetween(night.at, now) === 0 ? lengthText(night.asleep, true)
      : resting && daysBetween(resting.at, now) <= 1 ? metricText('restingHeartRate', resting.value, 'kg') : undefined;
    return { organ, ...(value ? { value } : {}) };
  });
}
