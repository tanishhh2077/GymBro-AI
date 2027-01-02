import type { MuscleGroup } from '@/types/training';
import type { Workout } from '@/types/workout';
import { GROUPS, groupFor } from './liftPlan';
import { muscleProgress, lastTrained, type MainLift } from './muscleProgress';
import { weeklyMuscleTraining, type WeeklyMuscleTraining } from './weeklyMuscleTraining';
import { buildWorkoutProgress } from './workoutProgress';

/** One exercise, week by week. */
export interface YearLift {
  readonly name: string;
  readonly measure: MainLift['measure'];
  /** The best of each week it was trained. A week without it repeats the one before; weeks before the first time are undefined. */
  readonly values: readonly (number | undefined)[];
  /** The week of the first value. */
  readonly first: number;
}
export interface TrainingYear {
  /** Oldest first; the last one is this week. */
  readonly weeks: readonly WeeklyMuscleTraining[];
  /** The exercises of each muscle, the one its progress follows first. */
  readonly lifts: Readonly<Record<MuscleGroup, readonly YearLift[]>>;
}
const YEAR = 52, FEWEST = 12, LATELY = 4;

/** Everything the laptop screen's time slider moves through: up to a year, and at least twelve weeks so a new library is not one wide bar. */
export function trainingYear(history: readonly Workout[], now: number): TrainingYear {
  const all = weeklyMuscleTraining(history, now, YEAR), older = history.some(({ finishedAt }) => finishedAt !== null && finishedAt < all[0].start);
  const trained = older ? 0 : all.findIndex(week => week.daysTrained > 0);
  const weeks = all.slice(Math.min(YEAR - FEWEST, trained < 0 ? YEAR : trained)), latest = lastTrained(history);
  const progress = buildWorkoutProgress(history);
  const lifts = Object.fromEntries(GROUPS.map(group => {
    // The same lift the phone follows; after a long break, the one that was followed when it began.
    const main = muscleProgress(history, group, now).lift ?? (latest[group] === undefined ? undefined : muscleProgress(history, group, latest[group]).lift);
    const found = progress
      .filter(lift => groupFor(lift.name) === group && (!lift.bodyweight || lift.repRecords.every(record => record.weight === 0)))
      .flatMap(lift => {
        const measure = lift.bodyweight ? 'reps' as const : lift.unit, values: (number | undefined)[] = [];
        const value = (record: { reps: number; weight: number }) => lift.bodyweight ? record.reps : record.weight;
        // A lift from before these weeks starts them at what it last was.
        const before = lift.workouts.filter(record => record.finishedAt < weeks[0].start).at(-1);
        let times = 0;
        for (const { start, end } of weeks) {
          const done = lift.workouts.filter(record => record.finishedAt >= start && record.finishedAt < end);
          times += done.length;
          values.push(done.length ? Math.max(...done.map(value)) : values.length ? values.at(-1) : before && value(before));
        }
        return times ? [{ times, lift: { name: lift.name, measure, values, first: values.findIndex(value => value !== undefined) } }] : [];
      });
    const isMain = (lift: YearLift) => Number(lift.name === main?.name && lift.measure === main.measure);
    return [group, found.sort((a, b) => isMain(b.lift) - isMain(a.lift) || b.times - a.times).map(item => item.lift)];
  })) as unknown as Record<MuscleGroup, YearLift[]>;
  return { weeks, lifts };
}

/** The muscles with the most regular sets in the four weeks up to this one: at most three, and none far behind the first. */
export function trainedMost({ weeks }: TrainingYear, week: number): MuscleGroup[] {
  const lately = weeks.slice(Math.max(0, week + 1 - LATELY), week + 1);
  const sums = GROUPS.map(group => ({ group, sets: lately.reduce((sum, item) => sum + item.sets[group], 0) })).sort((a, b) => b.sets - a.sets);
  return sums.filter(({ sets }) => sets > 0 && sets >= sums[0].sets * .62).slice(0, 3).map(item => item.group);
}

/** The followed lift that grew by the largest share over the four weeks up to this one. */
export function movedMost({ lifts }: TrainingYear, week: number): { lift: YearLift; from: number; to: number } | undefined {
  return GROUPS.flatMap(group => {
    const lift = lifts[group][0], from = lift?.values[Math.max(0, week - LATELY)], to = lift?.values[week];
    return lift && from !== undefined && to !== undefined && from > 0 && to > from ? [{ lift, from, to }] : [];
  }).sort((a, b) => b.to / b.from - a.to / a.from)[0];
}
