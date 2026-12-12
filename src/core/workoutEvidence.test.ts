import { describe, expect, it } from 'vitest';
import type { Workout, WorkoutData } from '../types/workout';
import { buildModelInput, ModelInputError, type PreparedRecord } from './modelInput';
import { validateWorkoutData } from './workouts';
import { prepareWorkoutEvidence } from './workoutEvidence';

// Synthetic weekend: Saturday 6 Dec 2025 and Sunday 7 Dec 2025 in Chicago (UTC-6).
const hour = 60 * 60 * 1000;
const day = 24 * hour;
const satStart = Date.UTC(2025, 11, 6, 6);
const sunStart = satStart + day;
const weekend = { start: satStart, end: sunStart + day };

const legDay: Workout = {
  id: 'w-legs', name: 'Leg day', unit: 'lb', startedAt: satStart + 9 * hour, finishedAt: satStart + 10 * hour + 10 * 60_000,
  note: 'Knees felt stiff, synthetic private note',
  exercises: [
    { id: 'e-squat', name: 'Back Squat', targetSets: 3, targetReps: 5, targetWeight: 245, sets: [
      { id: 's1', reps: 5, weight: 135, kind: 'warmup' },
      { id: 's2', reps: 5, weight: 225, kind: 'regular', rpe: 8 },
      { id: 's3', reps: 4, weight: 225 },
    ] },
    { id: 'e-lunge', name: 'Walking Lunge', bodyweight: true, sets: [
      { id: 's4', reps: 10, weight: 20 },
      { id: 's5', reps: 10, weight: 0 },
    ] },
    { id: 'e-pistol', name: 'Assisted Pistol Squat', bodyweight: true, sets: [{ id: 's6', reps: 6, weight: -30, kind: 'warmup' }] },
  ],
};

function history(...workouts: Workout[]): readonly Workout[] {
  const finished = workouts.filter(workout => workout.finishedAt !== null);
  const active = workouts.find(workout => workout.finishedAt === null) ?? null;
  const data: WorkoutData = { version: 6, revision: 1, active, history: finished };
  validateWorkoutData(data); // The adapter reads validated history, so the fixtures must be valid.
  return workouts;
}

const byId = (records: readonly PreparedRecord[], id: string) => records.find(record => record.id === id);

describe('prepareWorkoutEvidence', () => {
  it('turns each logged set of a completed leg session into cited lifting evidence', () => {
    const { records, sources } = prepareWorkoutEvidence(history(legDay), weekend);

    expect(records.map(record => record.label)).toEqual([
      'Back Squat set 1, warm-up', 'Back Squat set 2, regular', 'Back Squat set 3, regular',
      'Walking Lunge set 1, regular', 'Walking Lunge set 2, regular', 'Assisted Pistol Squat set 1, warm-up',
    ]);
    expect(byId(records, 'gymbro-set:w-legs:1:2')).toEqual({
      id: 'gymbro-set:w-legs:1:2', domain: 'exercise', label: 'Back Squat set 2, regular', status: 'recorded',
      source: { origin: 'GymBro AI', relay: null, sourceRecordId: null },
      time: { precision: 'interval', start: legDay.startedAt, end: legDay.finishedAt, timeZone: null },
      measurements: [
        { name: 'reps', value: 5, unit: 'reps' }, { name: 'weight', value: 225, unit: 'lb' }, { name: 'RPE', value: 8, unit: 'of 10' },
      ],
      note: null,
    });
    expect(sources.get('gymbro-set:w-legs:1:2')).toEqual({ workoutId: 'w-legs', exerciseId: 'e-squat', setId: 's2', kind: 'regular' });
    expect(sources.size).toBe(records.length);
  });

  it('labels warm-ups separately and reads a set without a kind as regular', () => {
    const { records, sources } = prepareWorkoutEvidence(history(legDay), weekend);
    expect(sources.get('gymbro-set:w-legs:1:1')).toMatchObject({ setId: 's1', kind: 'warmup' });
    expect(byId(records, 'gymbro-set:w-legs:1:1')?.label).toBe('Back Squat set 1, warm-up');
    expect(sources.get('gymbro-set:w-legs:1:3')).toMatchObject({ setId: 's3', kind: 'regular' });
    expect(byId(records, 'gymbro-set:w-legs:1:3')?.measurements).toEqual([
      { name: 'reps', value: 4, unit: 'reps' }, { name: 'weight', value: 225, unit: 'lb' },
    ]);
  });

  it('keeps added load and assistance on bodyweight exercises instead of a plain weight', () => {
    const { records } = prepareWorkoutEvidence(history(legDay), weekend);
    expect(byId(records, 'gymbro-set:w-legs:2:1')?.measurements).toEqual([
      { name: 'reps', value: 10, unit: 'reps' }, { name: 'added load', value: 20, unit: 'lb' },
    ]);
    expect(byId(records, 'gymbro-set:w-legs:2:2')?.measurements).toEqual([
      { name: 'reps', value: 10, unit: 'reps' }, { name: 'added load', value: 0, unit: 'lb' },
    ]);
    expect(byId(records, 'gymbro-set:w-legs:3:1')?.measurements).toEqual([
      { name: 'reps', value: 6, unit: 'reps' }, { name: 'assistance', value: 30, unit: 'lb' },
    ]);
  });

  it('uses only actual logged sets, never targets, and skips an exercise with no logged sets', () => {
    // A completed workout cannot hold an exercise without sets, so this input bypasses validation on purpose.
    const planned: Workout = { ...legDay, id: 'w-plan', exercises: [
      { id: 'e-press', name: 'Leg Press', targetSets: 3, targetReps: 10, targetWeight: 300, sets: [] },
      legDay.exercises[0],
    ] };
    const { records } = prepareWorkoutEvidence([planned], weekend);

    expect(records.some(record => record.label.startsWith('Leg Press'))).toBe(false);
    const values = records.flatMap(record => record.measurements.map(measurement => measurement.value));
    expect(values).not.toContain(245);
    expect(values).not.toContain(300);
    expect(records.map(record => record.id)).toEqual(['gymbro-set:w-plan:2:1', 'gymbro-set:w-plan:2:2', 'gymbro-set:w-plan:2:3']);
  });

  it('leaves out an active workout that has not finished', () => {
    const active: Workout = {
      id: 'w-active', name: 'Leg day', unit: 'lb', startedAt: sunStart + 8 * hour, finishedAt: null, exercises: legDay.exercises,
    };
    const { records } = prepareWorkoutEvidence(history(legDay, active), weekend);
    expect(records.some(record => record.id.startsWith('gymbro-set:w-active:'))).toBe(false);
    expect(records).toHaveLength(6);
  });

  it('keeps each session in its own unit without converting mixed lb and kg history', () => {
    const kgDay: Workout = {
      id: 'w-kg', name: 'Travel gym', unit: 'kg', startedAt: sunStart + 7 * hour, finishedAt: sunStart + 8 * hour,
      exercises: [
        { id: 'e-squat', name: 'Back Squat', sets: [{ id: 's1', reps: 5, weight: 100 }] },
        { id: 'e-dip', name: 'Dip', bodyweight: true, sets: [{ id: 's2', reps: 8, weight: -10 }] },
      ],
    };
    const { records } = prepareWorkoutEvidence(history(legDay, kgDay), weekend);
    expect(byId(records, 'gymbro-set:w-kg:1:1')?.measurements).toContainEqual({ name: 'weight', value: 100, unit: 'kg' });
    expect(byId(records, 'gymbro-set:w-kg:2:1')?.measurements).toContainEqual({ name: 'assistance', value: 10, unit: 'kg' });
    expect(byId(records, 'gymbro-set:w-legs:1:2')?.measurements).toContainEqual({ name: 'weight', value: 225, unit: 'lb' });
  });

  it('selects workouts that overlap the window and keeps the full times of one that crosses its edge', () => {
    const before: Workout = { ...legDay, id: 'w-before', startedAt: satStart - 3 * hour, finishedAt: satStart - 2 * hour };
    const touching: Workout = { ...legDay, id: 'w-touch', startedAt: satStart - hour, finishedAt: satStart };
    const crossing: Workout = { ...legDay, id: 'w-cross', startedAt: satStart - hour / 2, finishedAt: satStart + hour / 2 };
    const { records } = prepareWorkoutEvidence(history(before, touching, crossing, legDay), weekend);

    const workouts = new Set(records.map(record => record.id.split(':')[1]));
    expect([...workouts]).toEqual(['w-cross', 'w-legs']);
    expect(byId(records, 'gymbro-set:w-cross:1:1')?.time).toEqual({
      precision: 'interval', start: crossing.startedAt, end: crossing.finishedAt, timeZone: null,
    });
  });

  it('records a workout that finished when it started as one instant', () => {
    const quick: Workout = { ...legDay, id: 'w-quick', finishedAt: legDay.startedAt };
    const { records } = prepareWorkoutEvidence(history(quick), weekend);
    expect(records[0].time).toEqual({ precision: 'instant', at: legDay.startedAt, timeZone: null });
  });

  it('rejects a window that is not a valid span of at most 31 days', () => {
    for (const window of [
      { start: weekend.end, end: weekend.start }, { start: 1.5, end: 10 }, { start: 0, end: 32 * day },
    ]) {
      expect(() => prepareWorkoutEvidence([legDay], window)).toThrow(ModelInputError);
    }
  });

  it('feeds buildModelInput so a logged leg session sits beside a planned Sunday run without its notes', () => {
    const run: PreparedRecord = {
      id: 'planned-run', domain: 'exercise', label: 'Planned long run', status: 'planned', note: null,
      source: { origin: 'Synthetic plan', relay: null, sourceRecordId: null },
      time: { precision: 'interval', start: sunStart + 15 * hour, end: sunStart + 16 * hour, timeZone: 'America/Chicago' },
      measurements: [{ name: 'distance', value: 16, unit: 'km' }],
    };
    const { records } = prepareWorkoutEvidence(history(legDay), weekend);
    const input = buildModelInput(
      { question: 'Should I keep tomorrow\'s long run after leg day?', range: weekend, targetRecordId: run.id }, [...records, run]);

    expect(input.evidence).toHaveLength(7);
    expect(input.question.targetRef).toBe(input.evidence.find(item => item.recordId === run.id)?.ref);
    const squat = input.evidence.find(item => item.recordId === 'gymbro-set:w-legs:1:2');
    expect(squat).toMatchObject({
      domain: 'exercise', status: 'recorded', label: 'Back Squat set 2, regular', partlyOutsideRange: false,
      source: { origin: 'GymBro AI', relay: null, sourceRecordId: null },
      time: { precision: 'interval', start: new Date(legDay.startedAt).toISOString(), timeZone: null },
    });
    expect(squat?.measurements).toContainEqual({ name: 'weight', value: 225, unit: 'lb' });
    expect(JSON.stringify(input)).not.toContain('Knees felt stiff');
  });

  // The saved-workout validator checks only trimming and length, in every schema version, so these names are valid.
  const oddNames = [
    ['e-bell', 'Bench\u0007Press', 'Bench\uFFFDPress'], ['e-nul', '\u0000Row', '\uFFFDRow'],
    ['e-cr', 'Hip\rThrust', 'Hip\uFFFDThrust'], ['e-del', 'Curl\u007f', 'Curl\uFFFD'],
    ['e-high', 'Dip \ud83d', 'Dip \uFFFD'], ['e-low', '\ude00Fly', '\uFFFDFly'],
    ['e-long', '\u0001'.repeat(80), '\uFFFD'.repeat(80)],
  ] as const;
  const oddDay: Workout = {
    id: 'w-odd', name: 'Odd names', unit: 'lb', startedAt: legDay.startedAt, finishedAt: legDay.finishedAt,
    exercises: oddNames.map(([id, name], index) => ({ id, name, sets: [{ id: `s${index + 1}`, reps: 5, weight: 135 }] })),
  };

  it('shows characters the model input rejects as U+FFFD and keeps the exact stored name in sources', () => {
    for (const version of [1, 2, 6] as const) {
      expect(() => validateWorkoutData({ version, revision: 1, active: null, history: [oddDay] })).not.toThrow();
    }
    const stored = JSON.stringify(oddDay);
    const { records, sources } = prepareWorkoutEvidence(history(oddDay), weekend);

    expect(records.map(record => record.label)).toEqual(oddNames.map(([, , shown]) => `${shown} set 1, regular`));
    oddNames.forEach(([exerciseId, name], index) => {
      expect(sources.get(`gymbro-set:w-odd:${index + 1}:1`)).toStrictEqual({
        workoutId: 'w-odd', exerciseId, setId: `s${index + 1}`, kind: 'regular',
        labelSubstitution: { reason: 'unsafe-characters', storedName: name },
      });
    });
    expect(JSON.stringify(oddDay)).toBe(stored);

    const input = buildModelInput({ question: 'How did Saturday go?', range: weekend }, records);
    expect(input.evidence.map(item => item.label).sort()).toEqual(records.map(record => record.label).sort());
  });

  it('keeps two names that differ only in replaced characters apart through their sources', () => {
    const pair: Workout = { ...legDay, id: 'w-pair', exercises: [
      { id: 'e-a', name: 'Row\u0001A', sets: [{ id: 's1', reps: 8, weight: 95 }] },
      { id: 'e-b', name: 'Row\u0002A', sets: [{ id: 's2', reps: 8, weight: 95 }] },
    ] };
    const { records, sources } = prepareWorkoutEvidence(history(pair), weekend);
    expect(records.map(record => record.label)).toEqual(['Row\uFFFDA set 1, regular', 'Row\uFFFDA set 1, regular']);
    expect(sources.get('gymbro-set:w-pair:1:1')?.labelSubstitution?.storedName).toBe('Row\u0001A');
    expect(sources.get('gymbro-set:w-pair:2:1')?.labelSubstitution?.storedName).toBe('Row\u0002A');
  });

  it('keeps ordinary names, tabs, line feeds and paired surrogates exactly, with no substitution entry', () => {
    const plain: Workout = { ...legDay, id: 'w-plain', exercises: [
      { id: 'e-tab', name: 'Pull\tUp', sets: [{ id: 's1', reps: 6, weight: 0 }] },
      { id: 'e-lf', name: 'Face\nPull', sets: [{ id: 's2', reps: 12, weight: 30 }] },
      { id: 'e-emoji', name: 'Curl 💪', sets: [{ id: 's3', reps: 10, weight: 25 }] },
    ] };
    const { records, sources } = prepareWorkoutEvidence(history(legDay, plain), weekend);
    expect(records.filter(record => record.id.startsWith('gymbro-set:w-plain:')).map(record => record.label))
      .toEqual(['Pull\tUp set 1, regular', 'Face\nPull set 1, regular', 'Curl 💪 set 1, regular']);
    expect(byId(records, 'gymbro-set:w-legs:1:2')).toStrictEqual({
      id: 'gymbro-set:w-legs:1:2', domain: 'exercise', label: 'Back Squat set 2, regular', status: 'recorded',
      source: { origin: 'GymBro AI', relay: null, sourceRecordId: null },
      time: { precision: 'interval', start: legDay.startedAt, end: legDay.finishedAt, timeZone: null },
      measurements: [
        { name: 'reps', value: 5, unit: 'reps' }, { name: 'weight', value: 225, unit: 'lb' }, { name: 'RPE', value: 8, unit: 'of 10' },
      ],
      note: null,
    });
    for (const source of sources.values()) expect(source).not.toHaveProperty('labelSubstitution');
    expect(sources.get('gymbro-set:w-plain:1:1')).toStrictEqual({ workoutId: 'w-plain', exerciseId: 'e-tab', setId: 's1', kind: 'regular' });
    expect(() => buildModelInput({ question: 'How did Saturday go?', range: weekend }, records)).not.toThrow();
  });
});
