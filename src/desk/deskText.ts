import { GROUP_NAMES } from '@/core/liftPlan';
import { movedMost, trainedMost, type TrainingYear, type YearLift } from '@/core/trainingYear';
import { measured } from '@/home/homeText';
import type { MuscleGroup } from '@/types/training';

export const longDate = (at: number) => new Date(at).toLocaleDateString(undefined, { day: 'numeric', month: 'long' });
/** "Jan 4", or "Jan 2026" when that is not the year the newest week ends in. */
const since = (at: number, { weeks }: TrainingYear) => {
  const year = new Date(at).getFullYear(), thisYear = new Date(weeks[weeks.length - 1].start + 6 * 86_400_000).getFullYear();
  return new Date(at).toLocaleDateString(undefined, { month: 'short', ...(year === thisYear ? { day: 'numeric' } : { year: 'numeric' }) });
};
export const count = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`}`;
/** "legs", "legs and back" or "legs, back and arms". */
export function listed(groups: readonly MuscleGroup[]): string {
  const names = groups.map(group => GROUP_NAMES[group].toLowerCase());
  return names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
}

/** "Up 17.5 kg since Jan 4", from the lift's first week to this one. */
export function changeText({ values, first, measure }: YearLift, week: number, year: TrainingYear): string {
  const value = values[week], start = values[first];
  if (value === undefined || start === undefined) return 'Not trained yet';
  if (week === first) return 'First week';
  const change = value - start, from = `since ${since(year.weeks[first].start, year)}`;
  return change === 0 ? `Same ${from}` : `${change > 0 ? 'Up' : 'Down'} ${measured(Math.abs(change), measure)} ${from}`;
}

/** What a past week looked like, in facts from the log. */
export function weekStory(year: TrainingYear, week: number): string {
  const { daysTrained } = year.weeks[week], most = trainedMost(year, week), moved = movedMost(year, week);
  const days = daysTrained ? `${count(daysTrained, 'day')} trained.` : 'No workouts this week.';
  if (moved) return `${days} ${moved.lift.name} went from ${measured(moved.from, moved.lift.measure)} to ${measured(moved.to, moved.lift.measure)} in four weeks.`;
  return most.length ? `${days} Mostly ${listed(most)} over four weeks.` : days;
}
