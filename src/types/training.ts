import type { LengthUnit } from './body';
import type { WeightUnit } from './workout';

export type MuscleGroup = 'chest' | 'back' | 'shoulders' | 'arms' | 'core' | 'legs';
export type TrainingGoal = 'strength' | 'muscle' | 'fitness' | 'event';
export type CoachVoice = 'calm' | 'friend' | 'tough' | 'brief';
/** One day of a plan. `exercises` holds exact names the person picked; without it the day covers whole muscles. */
export interface PlanDay { readonly muscles: readonly MuscleGroup[]; readonly exercises?: readonly string[] }
export interface TrainingPlan { readonly name: string; readonly days: readonly PlanDay[] }
/** Every answer is optional, so a skipped question is stored as absent rather than guessed. */
export interface TrainingSetup {
  readonly goal?: TrainingGoal;
  readonly daysPerWeek?: number;
  readonly plan?: TrainingPlan;
  readonly coachVoice?: CoachVoice;
  /** Schema8: exercises the person asked not to be offered, as named when they said so. Omitted when there are none. */
  readonly avoid?: readonly string[];
}
/**
 * `unit` is present exactly when `weight` is, and `lengthUnit` exactly when `height` is. A birth year is stored
 * rather than an age, because an age goes out of date.
 */
export interface PersonalDetails {
  readonly name?: string;
  readonly height?: number;
  readonly lengthUnit?: LengthUnit;
  readonly weight?: number;
  readonly unit?: WeightUnit;
  readonly birthYear?: number;
  readonly figure?: 'man' | 'woman';
  /** Old injuries or sore spots, in the person's words. */
  readonly injuries?: readonly string[];
}
