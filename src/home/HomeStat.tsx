import { useMemo } from 'react';
import { weeklyMuscleTraining } from '@/core/weeklyMuscleTraining';
import type { Workout } from '@/types/workout';
import { useNow } from './useNow';

/** Days trained since the week began. It opens past workouts. */
export function HomeStat({ history, onHistory }: { history: readonly Workout[]; onHistory: () => void }) {
  const now = useNow();
  // A workout finished after `now` was taken still belongs to this week.
  const days = useMemo(() => weeklyMuscleTraining(history, now, 1)[0].daysTrained, [history, now]);
  return <button type="button" className="home-stat" onClick={onHistory}>
    <b>{days} <small>{days === 1 ? 'day' : 'days'}</small></b> <span>Trained this week</span>
  </button>;
}
