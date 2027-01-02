import { GROUP_NAMES } from '@/core/liftPlan';
import { movedMost, trainedMost, type TrainingYear, type YearLift } from '@/core/trainingYear';
import { measured, shortDate } from '@/home/homeText';
import type { MuscleGroup } from '@/types/training';

export const longDate = (at: number) => new Date(at).toLocaleDateString(undefined, { day: 'numeric', month: 'long' });
export const count = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`}`;
/** "legs", "legs and back" or "legs, back and arms". */
export function listed(groups: readonly MuscleGroup[]): string {
  const names = groups.map(group => GROUP_NAMES[group].toLowerCase());
  return names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
}

/** "Up 17.5 kg since 4 Jan", from the lift's first week to this one. */
export function changeText({ values, first, measure }: YearLift, week: number, year: TrainingYear): string {
  const value = values[week], start = values[first];
  if (value === undefined || start === undefined) return 'Not trained yet';
  if (week === first) return 'First week';
  const change = value - start, since = `since ${shortDate(year.weeks[first].start)}`;
  return change === 0 ? `Same ${since}` : `${change > 0 ? 'Up' : 'Down'} ${measured(Math.abs(change), measure)} ${since}`;
}

/** What a past week looked like, in facts from the log. */
export function weekStory(year: TrainingYear, week: number): string {
  const { daysTrained } = year.weeks[week], most = trainedMost(year, week), moved = movedMost(year, week);
  const days = daysTrained ? `${count(daysTrained, 'day')} trained.` : 'No workouts this week.';
  if (moved) return `${days} ${moved.lift.name} went from ${measured(moved.from, moved.lift.measure)} to ${measured(moved.to, moved.lift.measure)} in four weeks.`;
  return most.length ? `${days} Mostly ${listed(most)} over four weeks.` : days;
}
