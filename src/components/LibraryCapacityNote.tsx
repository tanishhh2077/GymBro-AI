import { useMemo } from 'react';
import type { WorkoutData } from '@/types/workout';
import { libraryUsage, MAX_COMPLETED_WORKOUTS, MAX_LIBRARY_BYTES } from '@/core/librarySize';

/** A quiet early warning once the workout log reaches 90% of its workout count or storage limit. */
export function LibraryCapacityNote({ data }: { data: WorkoutData }) {
  const usage = useMemo(() => libraryUsage(data), [data]);
  if (usage.fraction < 0.9) return null;
  const byCount = usage.workouts / MAX_COMPLETED_WORKOUTS >= usage.bytes / MAX_LIBRARY_BYTES;
  const full = usage.fraction >= 1;
  const amount = full ? 'full' : `${Math.floor(usage.fraction * 100)}% full`;
  const limit = byCount ? `it holds up to ${MAX_COMPLETED_WORKOUTS} finished workouts`
    : full ? 'it has reached its storage limit' : 'it is near its storage limit';
  return <p className="text-sm text-warn">
    {`Your workout log is ${amount}: ${limit}. Export a backup, then delete old workouts${byCount ? '' : ' or body log entries'} to make room. `}
    The app never removes history itself.
  </p>;
}
