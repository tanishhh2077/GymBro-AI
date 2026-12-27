import type { ExerciseDetail, RoutineTargets, WeightUnit } from '@/types/workout';
import { formatWeight } from '@/core/weightDisplay';
import { countOf, durationText } from './trainingDetailText';
/** Each planned value on its own, e.g. ["3 sets", "8 reps per set", "135 lb"], for a screen that styles them apart. */
export function plannedTargetParts(targets: RoutineTargets & ExerciseDetail, unit: WeightUnit): string[] {
  return [targets.targetSets !== undefined ? countOf(targets.targetSets, 'set') : '',
    targets.targetReps !== undefined ? `${countOf(targets.targetReps, 'rep')} per set` : '',
    targets.targetSeconds !== undefined ? `${durationText(targets.targetSeconds)} per set` : '',
    targets.targetWeight !== undefined ? formatWeight(targets.targetWeight, unit, { bodyweight: targets.bodyweight === true }) : ''].filter(Boolean);
}
/** Planned values only; formatted apart from the logged-set table. A bodyweight target is added load, negative for assistance. */
export function plannedTarget(targets: RoutineTargets & ExerciseDetail, unit: WeightUnit) {
  return plannedTargetParts(targets, unit).join(' · ');
}
