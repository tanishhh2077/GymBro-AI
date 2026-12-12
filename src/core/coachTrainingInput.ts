import type { Workout } from '@/types/workout';
import {
  mergeConfirmedDuplicates, type ConfirmedDuplicateLink, type DeduplicatedActivities, type MergeConflict, type MergedActivity,
} from './coachActivityDedup';
import { prepareCoachCheckInEvidence, type CoachCheckInEvidenceInput } from './coachCheckInEvidence';
import {
  buildModelInput, ModelInputError, type AvailabilityGap, type ModelInput,
  type ModelInputOptions, type ModelInputRequest, type PreparedRecord, type RecordTime,
} from './modelInput';
import {
  prepareNutritionEvidence, type MissingNutrients, type NutritionConflict, type NutritionEntry, type NutritionRequest,
} from './nutritionEvidence';
import { normalizeSleep, type SleepEvidence, type SleepRequest, type SleepSample } from './sleepEvidence';
import { prepareVegaActivityEvidence, type VegaActivityEvidenceFields } from './vegaActivityEvidence';
import { prepareWorkoutEvidence, type WorkoutSetSource } from './workoutEvidence';

export interface CoachTrainingInput {
  request: ModelInputRequest;
  /** Validated history and already-confirmed source snapshots for the same athlete. */
  workoutHistory?: readonly Workout[];
  vegaActivities?: readonly VegaActivityEvidenceFields[];
  vegaReadAt?: number | null;
  checkIn?: CoachCheckInEvidenceInput;
  nutrition?: { request: NutritionRequest; entries: readonly NutritionEntry[] };
  sleepWindows?: readonly { request: SleepRequest; samples: readonly SleepSample[] }[];
  prepared?: readonly PreparedRecord[];
  gaps?: readonly AvailabilityGap[];
  confirmedDuplicates?: readonly ConfirmedDuplicateLink[];
}

export interface CoachTrainingRequest {
  modelInput: ModelInput;
  /** Local provenance for the evidence panel. Only modelInput is intended for a model. */
  workoutSources: Map<string, WorkoutSetSource>;
  activityMerges: Map<string, MergedActivity>;
  activityConflicts: MergeConflict[];
  nutritionMissing: MissingNutrients[];
  nutritionConflicts: NutritionConflict[];
  sleepEvidence: SleepEvidence[];
}

/** Assemble a snapshot. The caller verifies current source bindings before supplying data. */
export function buildCoachTrainingInput({
  request, workoutHistory = [], vegaActivities = [], vegaReadAt = null,
  checkIn, nutrition, sleepWindows = [], prepared = [], gaps = [], confirmedDuplicates = [],
}: CoachTrainingInput, options?: ModelInputOptions): CoachTrainingRequest {
  const workout = prepareWorkoutEvidence(workoutHistory, request.range);
  const current = checkIn && prepareCoachCheckInEvidence(checkIn);
  const diary = nutrition && prepareNutritionEvidence(nutrition.request, nutrition.entries);
  const sleepEvidence = sleepWindows.map(entry => normalizeSleep(entry.request, entry.samples));
  const orderedSleepWindows = sleepWindows.map(entry => entry.request.window).sort((a, b) => a.start - b.start);
  if (orderedSleepWindows.some((window, index) => index > 0 && window.start < orderedSleepWindows[index - 1].end)) {
    throw new ModelInputError('invalid-request', 'Sleep windows cannot overlap in one coach request.');
  }

  const preparedSleep = prepared.filter(record => record?.domain === 'sleep' && record.status === 'recorded');
  for (const [index, result] of sleepEvidence.entries()) {
    if (result.status !== 'available') continue;
    const window = sleepWindows[index].request.window;
    const overlapsPrepared = preparedSleep.some(({ time }) => {
      if (time == null) return false;
      return time.precision === 'instant'
        ? time.at >= window.start && time.at < window.end
        : overlapsRange(time, window);
    });
    if (overlapsPrepared) {
      throw new ModelInputError('invalid-request', 'A normalized sleep window overlaps prepared sleep evidence.');
    }
  }

  const records = [
    ...workout.records,
    ...vegaActivities.map(activity => prepareVegaActivityEvidence(activity, vegaReadAt)),
    ...(diary?.records ?? []),
    ...sleepEvidence.flatMap(result => result.status === 'available' ? [result.record] : []),
    ...prepared,
    ...(current?.records ?? []),
  ];

  // Deduplicate across the whole snapshot so a removed copy cannot hide a repeated ID.
  const merged = confirmedDuplicates.length ? mergeConfirmedDuplicates(records, confirmedDuplicates) : null;
  for (const id of merged?.mergedIdOf.keys() ?? []) {
    if (workout.sources.has(id)) {
      throw new ModelInputError('invalid-record', 'A lifting set cannot be merged as a whole activity.');
    }
  }

  const allGaps = [
    ...gaps, ...(current?.gaps ?? []), ...(diary?.gaps ?? []),
    ...sleepEvidence.flatMap(result => result.status === 'available' ? [] : [result.gap]),
  ];
  if (merged && allGaps.some(gap => gap != null && merged.mergedIdOf.has(gap.id))) {
    throw new ModelInputError('duplicate-id', 'An availability gap reuses the identifier of an activity copy.');
  }

  const selected = merged && chooseInRangeRepresentatives(merged, records, request.range);
  const target = request.targetRecordId ?? current?.targetRecordId;
  const targetRecordId = target === undefined ? undefined : selected?.mergedIdOf.get(target) ?? target;
  const modelInput = buildModelInput(
    { ...request, targetRecordId }, selected?.records ?? records, allGaps, options,
  );

  return {
    modelInput,
    workoutSources: workout.sources,
    activityMerges: selected?.merges ?? new Map(),
    activityConflicts: selected?.conflicts ?? [],
    nutritionMissing: diary?.missing ?? [],
    nutritionConflicts: diary?.conflicts ?? [],
    sleepEvidence,
  };
}

function overlapsRange(time: RecordTime, range: ModelInputRequest['range']) {
  return time.precision === 'instant'
    ? time.at >= range.start && time.at <= range.end
    : time.start < range.end && time.end > range.start;
}

function chooseInRangeRepresentatives(
  merged: DeduplicatedActivities, originals: readonly PreparedRecord[], range: ModelInputRequest['range'],
): DeduplicatedActivities {
  const replacements = new Map<string, string>();
  const merges = new Map(merged.merges);
  const originalById = new Map(originals.map(record => [record.id, record]));
  const records = merged.records.map(record => {
    const group = merges.get(record.id);
    if (!group || overlapsRange(record.time, range)) return record;
    const inRange = group.members.find(member => overlapsRange(member.time, range));
    if (!inRange) return record;

    // A source outside the window cannot represent one inside it. Use a member's own
    // timing and provenance, and keep the merge's conflict-filtered measurements.
    const representative = originalById.get(inRange.recordId)!;
    replacements.set(record.id, representative.id);
    merges.delete(record.id);
    merges.set(representative.id, {
      ...group, members: [inRange, ...group.members.filter(member => member !== inRange)],
    });
    return { ...representative, measurements: record.measurements };
  });

  const currentId = (id: string) => replacements.get(id) ?? id;
  return {
    records,
    merges,
    mergedIdOf: new Map([...merged.mergedIdOf].map(([id, mergedId]) => [id, currentId(mergedId)])),
    conflicts: merged.conflicts.map(conflict => ({ ...conflict, mergedRecordId: currentId(conflict.mergedRecordId) })),
  };
}
