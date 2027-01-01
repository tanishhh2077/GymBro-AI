import type { MainLift } from '@/core/muscleProgress';
import { measured } from './homeText';
import { PointChart } from './PointChart';

/** One lift over time. */
export function LiftChart({ lift: { name, points, measure } }: { lift: MainLift }) {
  return <PointChart name={name} points={points} text={value => measured(value, measure)} columns={['Workout', measure === 'reps' ? 'Most reps' : 'Heaviest set']} />;
}
