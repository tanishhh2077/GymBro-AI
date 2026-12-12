import type { Workout } from '@/types/workout';
import {
  mergeConfirmedDuplicates, type ConfirmedDuplicateLink, type DeduplicatedActivities, type MergeConflict, type MergedActivity,
} from './coachActivityDedup';
import { prepareCoachCheckInEvidence, type CoachCheckInEvidenceInput } from './coachCheckInEvidence';
import {
  buildModelInput, ModelInputError, type AvailabilityGap, type ModelInput,
  type ModelInputOptions, type ModelInputRequest, type PreparedRecord, type RecordTime,
} from './modelInput';
import { prepareVegaActivityEvidence, type VegaActivityEvidenceFields } from './vegaActivityEvidence';
import { prepareWorkoutEvidence, type WorkoutSetSource } from './workoutEvidence';

export interface CoachTrainingInput {
  request: ModelInputRequest;
  /** Validated history and already-confirmed source snapshots for the same athlete. */
  workoutHistory?: readonly Workout[];
  vegaActivities?: readonly VegaActivityEvidenceFields[];
  vegaReadAt?: number | null;
  checkIn?: CoachCheckInEvidenceInput;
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
}

/** Assemble a snapshot. The caller verifies current source bindings before supplying data. */
export function buildCoachTrainingInput({
  request, workoutHistory = [], vegaActivities = [], vegaReadAt = null,
  checkIn, prepared = [], gaps = [], confirmedDuplicates = [],
}: CoachTrainingInput, options?: ModelInputOptions): CoachTrainingRequest {
  const workout = prepareWorkoutEvidence(workoutHistory, request.range);
  const current = checkIn && prepareCoachCheckInEvidence(checkIn);
  const records = [
    ...workout.records,
    ...vegaActivities.map(activity => prepareVegaActivityEvidence(activity, vegaReadAt)),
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

  const allGaps = [...gaps, ...(current?.gaps ?? [])];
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
