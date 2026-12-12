import { describe, expect, it } from 'vitest';
import type { Workout } from '@/types/workout';
import { buildCoachTrainingInput } from './coachTrainingInput';
import type { CoachCheckInEvidenceInput } from './coachCheckInEvidence';
import type { AvailabilityGap, PreparedRecord } from './modelInput';
import { ModelInputError } from './modelInput';
import type { NutritionEntry } from './nutritionEvidence';
import type { SleepRequest, SleepSample } from './sleepEvidence';
import { MODEL_RESPONSE_FORMAT, requestCoachResponse } from './modelResponse';

const hour = 3_600_000;
const day = Date.UTC(2026, 11, 12, 6);
const request = {
  question: 'What training and recovery context relates to my planned run?',
  range: { start: day, end: day + 44 * hour },
};

const workout: Workout = {
  id: 'leg-day', name: 'Lifting', unit: 'lb', startedAt: day + 8 * hour, finishedAt: day + 9 * hour,
  exercises: [{ id: 'squat', name: 'Squat', sets: [{ id: 'set-1', reps: 5, weight: 185 }] }],
  note: 'Private workout note',
};
const vega = {
  id: 42, sport: 'run', started_at: new Date(day + 14 * hour).toISOString(), elapsed_s: 1800,
  distance_m: 5200, source_filename: 'Private watch file.gpx',
};
const checkIn: CoachCheckInEvidenceInput = {
  window: { start: day + 24 * hour, end: day + 36 * hour },
  plannedRun: { id: 'next-run', start: day + 37 * hour, intensity: 'easy' },
  checkIn: { id: 'morning', at: day + 32 * hour, feeling: 'unsure' },
};
const preparedGap: AvailabilityGap = {
  id: 'sleep-gap', domain: 'sleep', reason: 'unavailable', detail: null,
  source: { origin: 'Synthetic watch', relay: null }, start: day + 20 * hour, end: day + 30 * hour,
};
const meal: PreparedRecord = {
  id: 'meal', domain: 'nutrition', status: 'recorded', label: 'Dinner',
  source: { origin: 'Synthetic diary', relay: null, sourceRecordId: 'meal-1' },
  time: { precision: 'instant', at: day + 18 * hour, timeZone: null },
  measurements: [{ name: 'Carbohydrate', value: 85, unit: 'g' }], note: null,
};

const appleRun: PreparedRecord = {
  id: 'apple-run', domain: 'exercise', status: 'recorded', label: 'Recorded run',
  source: { origin: 'Synthetic watch', relay: 'Apple Health', sourceRecordId: 'apple-run-1' },
  time: { precision: 'interval', start: day + 14 * hour, end: day + 14.5 * hour, timeZone: null },
  measurements: [{ name: 'Distance', value: 5100, unit: 'm' }], note: null,
};

const nutritionEntry: NutritionEntry = {
  id: 'diary-day', label: 'Dinner', source: meal.source,
  time: { precision: 'day', date: '2026-12-12', timeZone: 'America/Chicago' },
  nutrients: [{ name: 'carbohydrate', amount: 0, unit: 'g' }],
};
const sleepRequest: SleepRequest = {
  id: 'overnight',
  window: { start: day + 22 * hour, end: day + 30 * hour, timeZone: 'America/Chicago' },
  feed: { origin: null, relay: 'Apple Health' },
};
const sleepSamples: SleepSample[] = [
  { stage: 'in-bed', start: day + 22 * hour, end: day + 30 * hour,
    source: { origin: 'Synthetic watch', relay: 'Apple Health', sourceRecordId: 'bed-one' } },
  { stage: 'asleep', start: day + 23 * hour, end: day + 29 * hour,
    source: { origin: 'Synthetic watch', relay: 'Apple Health', sourceRecordId: 'sleep-one' } },
  { stage: 'deep', start: day + 24 * hour, end: day + 25 * hour,
    source: { origin: 'Synthetic watch', relay: 'Apple Health', sourceRecordId: 'deep-one' } },
];

describe('buildCoachTrainingInput', () => {
  it('builds a synthetic request across sources with the explicit plan as its target', async () => {
    const { modelInput, workoutSources } = buildCoachTrainingInput({
      request, workoutHistory: [workout], vegaActivities: [vega], checkIn,
      prepared: [meal], gaps: [preparedGap],
    });

    expect(modelInput.evidence.map(record => record.recordId)).toEqual([
      'gymbro-set:leg-day:1:1', 'vega-activity:42', 'meal', 'check-in:morning', 'planned-run:next-run',
    ]);
    const [lift, recordedRun, dinner, feeling, plan] = modelInput.evidence;
    expect(lift.measurements).toContainEqual({ name: 'weight', value: 185, unit: 'lb' });
    expect(workoutSources.get(lift.recordId)).toMatchObject({ workoutId: 'leg-day', setId: 'set-1' });
    expect(recordedRun.measurements).toContainEqual({ name: 'Distance', value: 5200, unit: 'm' });
    expect(dinner.domain).toBe('nutrition');
    expect(feeling.domain).toBe('wellbeing');
    expect(plan.status).toBe('planned');
    expect(modelInput.question.targetRef).toBe(plan.ref);
    expect(modelInput.gaps).toMatchObject([{ gapId: 'sleep-gap', domain: 'sleep' }]);
    expect(JSON.stringify(modelInput)).not.toContain('Private');

    const result = await requestCoachResponse(modelInput, async ({ requestId, input }) => ({
      format: MODEL_RESPONSE_FORMAT, version: 1, requestId, status: 'answer',
      statements: [{ kind: 'observation', ref: input.evidence[0].ref, measurement: 'weight' }],
    }), { requestId: 'synthetic-training-composition' });
    expect(result).toMatchObject({
      status: 'accepted', statements: [{ measurement: { name: 'weight', value: 185, unit: 'lb' } }],
      sources: { gaps: [{ gapId: 'sleep-gap' }] },
    });
  });

  it('prepares diary entries and sleep samples inside the same request as a planned run', () => {
    const result = buildCoachTrainingInput({
      request, checkIn,
      nutrition: { request: { nutrients: ['carbohydrate', 'protein'] }, entries: [nutritionEntry] },
      sleepWindows: [{ request: sleepRequest, samples: sleepSamples }],
    });
    expect(result.modelInput.evidence.find(item => item.domain === 'nutrition')).toMatchObject({
      time: { precision: 'day', date: '2026-12-12' },
      measurements: [{ name: 'carbohydrate', value: 0, unit: 'g' }],
      note: 'Not reported by the source: protein.',
    });
    expect(result.modelInput.evidence.find(item => item.domain === 'sleep')).toMatchObject({
      measurements: [{ name: 'asleep', value: 360, unit: 'min' }],
    });
    expect(result.modelInput.gaps).toEqual([]);
    expect(result.nutritionMissing).toEqual([{ recordId: 'diary-day', nutrients: ['protein'] }]);
    expect(result.sleepEvidence).toMatchObject([{ status: 'available', contributingRecordIds: expect.arrayContaining(['sleep-one', 'deep-one']) }]);
    expect(JSON.stringify(result.modelInput)).not.toContain('sleep-one');
  });

  it('keeps conflicting diary reads and empty sleep windows as distinct gaps', () => {
    const result = buildCoachTrainingInput({
      request,
      nutrition: { request: { nutrients: ['carbohydrate'] }, entries: [
        nutritionEntry,
        { ...nutritionEntry, id: 'other-diary-read', nutrients: [{ name: 'carbohydrate', amount: 5, unit: 'g' }] },
      ] },
      sleepWindows: [
        { request: { ...sleepRequest, window: { ...sleepRequest.window, start: day + 12 * hour, end: day + 22 * hour } }, samples: [] },
        { request: { ...sleepRequest, id: 'overnight-counted' }, samples: sleepSamples },
      ],
    });
    expect(result.modelInput.evidence.map(item => item.recordId)).toEqual(['overnight-counted']);
    expect(result.modelInput.gaps).toMatchObject([
      { domain: 'nutrition', reason: 'unavailable' }, { domain: 'sleep', reason: 'not-recorded', gapId: 'overnight' },
    ]);
    expect(result.nutritionConflicts).toMatchObject([{ entryIds: ['diary-day', 'other-diary-read'] }]);
    expect(result.sleepEvidence.map(item => item.status)).toEqual(['missing', 'available']);
  });

  it('rejects overlapping sleep windows before sending two totals for the same time', () => {
    expect(() => buildCoachTrainingInput({
      request, sleepWindows: [
        { request: sleepRequest, samples: sleepSamples },
        { request: { ...sleepRequest, id: 'overlaps-overnight',
          window: { ...sleepRequest.window, start: day + 28 * hour, end: day + 32 * hour } }, samples: sleepSamples },
      ],
    })).toThrow('Sleep windows cannot overlap');
  });

  it('rejects a prepared sleep total overlapping a sleep total it prepares itself', () => {
    const earlierRead: PreparedRecord = {
      id: 'other-overnight', domain: 'sleep', status: 'recorded', label: 'Asleep',
      source: { origin: 'Other watch', relay: null, sourceRecordId: 'other-sleep' },
      time: { precision: 'interval', ...sleepRequest.window },
      measurements: [{ name: 'asleep', value: 390, unit: 'min' }], note: null,
    };
    expect(() => buildCoachTrainingInput({
      request, prepared: [earlierRead], sleepWindows: [{ request: sleepRequest, samples: sleepSamples }],
    })).toThrow('overlaps prepared sleep evidence');

    const withGap = buildCoachTrainingInput({
      request, prepared: [earlierRead], sleepWindows: [{ request: sleepRequest, samples: [] }],
    });
    expect(withGap.modelInput.evidence.map(item => item.recordId)).toEqual([earlierRead.id]);
    expect(withGap.modelInput.gaps).toMatchObject([{ gapId: sleepRequest.id, reason: 'not-recorded' }]);
  });

  it('preserves typed input errors for malformed prepared records and sleep timestamps', () => {
    expect(() => buildCoachTrainingInput({ request, prepared: [null as unknown as PreparedRecord] }))
      .toThrow(ModelInputError);
    const missingTime = { ...meal, domain: 'sleep', time: null } as unknown as PreparedRecord;
    expect(() => buildCoachTrainingInput({
      request, prepared: [missingTime], sleepWindows: [{ request: sleepRequest, samples: sleepSamples }],
    })).toThrow(ModelInputError);
  });

  it('keeps separate runs until the athlete confirms a link, then remaps a capped target', () => {
    const requestAboutVegaCopy = { ...request, targetRecordId: 'vega-activity:42' };
    const data = { request: requestAboutVegaCopy, vegaActivities: [vega], prepared: [appleRun] };
    expect(buildCoachTrainingInput(data).modelInput.evidence).toHaveLength(2);

    const combined = buildCoachTrainingInput({
      ...data, confirmedDuplicates: [{ confirmedBy: 'athlete', recordIds: ['vega-activity:42', appleRun.id] }],
    }, { maxEvidence: 1 });
    expect(combined.modelInput.evidence.map(item => item.recordId)).toEqual([appleRun.id]);
    expect(combined.modelInput.question.targetRef).toBe(combined.modelInput.evidence[0].ref);
    expect(combined.modelInput.evidence[0].measurements.map(measurement => measurement.name)).not.toContain('Distance');
    expect(combined.activityMerges.get(appleRun.id)?.members.map(member => member.recordId))
      .toEqual([appleRun.id, 'vega-activity:42']);
    expect(combined.activityConflicts).toMatchObject([{ kind: 'measurement', name: 'Distance' }]);
  });

  it('rejects a gap that reuses a record ID even when a duplicate link removes the copy', () => {
    expect(() => buildCoachTrainingInput({
      request, vegaActivities: [vega], prepared: [appleRun],
      confirmedDuplicates: [{ confirmedBy: 'athlete', recordIds: [appleRun.id, 'vega-activity:42'] }],
      gaps: [{ ...preparedGap, id: 'vega-activity:42' }],
    })).toThrow('reuses the identifier');
  });

  it('keeps a confirmed activity when only its non-primary copy overlaps the request', () => {
    const boundary = day + 14.25 * hour;
    const appleOutside: PreparedRecord = {
      ...appleRun, time: { precision: 'interval', start: day + 14 * hour, end: boundary, timeZone: null },
    };
    const result = buildCoachTrainingInput({
      request: { ...request, range: { start: boundary, end: boundary + hour }, targetRecordId: appleRun.id },
      vegaActivities: [vega], prepared: [appleOutside],
      confirmedDuplicates: [{ confirmedBy: 'athlete', recordIds: [appleRun.id, 'vega-activity:42'] }],
    });
    const [activity] = result.modelInput.evidence;
    expect(activity.recordId).toBe('vega-activity:42');
    expect(activity.source.relay).toBe('Vega');
    expect(activity.time).toMatchObject({ end: new Date(day + 14.5 * hour).toISOString() });
    expect(result.modelInput.question.targetRef).toBe(activity.ref);
    expect(result.activityMerges.get(activity.recordId)?.members.map(member => member.recordId))
      .toEqual(['vega-activity:42', appleRun.id]);
    expect(result.activityConflicts).toEqual(expect.arrayContaining([
      expect.objectContaining({ kind: 'time', mergedRecordId: activity.recordId }),
      expect.objectContaining({ kind: 'measurement', mergedRecordId: activity.recordId, name: 'Distance' }),
    ]));
  });

  it('retains an explicit unanswered check-in and avoids inventing a run target', () => {
    const result = buildCoachTrainingInput({
      request, checkIn: { ...checkIn, plannedRun: null, checkIn: null }, gaps: [preparedGap],
    });
    expect(result.modelInput.evidence).toEqual([]);
    expect(result.modelInput.question.targetRef).toBeUndefined();
    expect(result.modelInput.gaps).toMatchObject([
      { gapId: 'sleep-gap' },
      { domain: 'wellbeing', reason: 'not-recorded' },
    ]);
  });

  it('refuses a confirmed activity link that would replace a recorded lifting set', () => {
    const copy: PreparedRecord = {
      ...appleRun, time: { precision: 'interval', start: workout.startedAt, end: workout.finishedAt!, timeZone: null },
    };
    expect(() => buildCoachTrainingInput({
      request, workoutHistory: [workout], prepared: [copy],
      confirmedDuplicates: [{ confirmedBy: 'athlete', recordIds: [copy.id, 'gymbro-set:leg-day:1:1'] }],
    })).toThrow(ModelInputError);
  });
});
