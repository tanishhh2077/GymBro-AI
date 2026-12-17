import { describe, expect, it } from 'vitest';
import type { WorkoutData } from '@/types/workout';
import { createSafetyCopy, hasRecords, parseSafetyCopy, safetyCopyDecision, safetyCopyPaths, SAFETY_COPY_FORMAT } from './safetyCopy';
import { emptyWorkoutData } from './workouts';

function library(revision: number, workouts = 1): WorkoutData {
  return { ...emptyWorkoutData(), revision, history: Array.from({ length: workouts }, (_, index) => ({
    id: `w${index}`, name: 'Legs', unit: 'kg' as const, startedAt: 1000 + index, finishedAt: 2000 + index,
    exercises: [{ id: `e${index}`, name: 'Squat', sets: [{ id: `s${index}`, reps: 5, weight: 100 }] }] })) };
}

describe('safety copy file', () => {
  it('round-trips the library inside an ordinary backup', () => {
    const copy = parseSafetyCopy(createSafetyCopy(library(7, 2), 5000));
    expect(copy).toMatchObject({ savedAt: 5000, revision: 7 });
    expect(copy.backup.data.history).toHaveLength(2);
    expect(copy.backup.format).toBe('gymbro-ai-workout-backup');
  });

  it('refuses unknown formats, extra fields, mismatched revisions and invalid records', () => {
    const good = JSON.parse(createSafetyCopy(library(3), 1)) as Record<string, unknown>;
    expect(() => parseSafetyCopy(JSON.stringify({ ...good, format: 'other' }))).toThrow(/not supported/);
    expect(() => parseSafetyCopy(JSON.stringify({ ...good, extra: 1 }))).toThrow(/not supported/);
    expect(() => parseSafetyCopy(JSON.stringify({ ...good, revision: 4 }))).toThrow(/does not match/);
    expect(() => parseSafetyCopy(JSON.stringify({ ...good, backup: { format: 'gymbro-ai-workout-backup' } }))).toThrow();
    expect(() => parseSafetyCopy('{')).toThrow(/not valid JSON/);
    expect(good.format).toBe(SAFETY_COPY_FORMAT);
  });
});

describe('safetyCopyDecision', () => {
  const copyOf = (data: WorkoutData) => parseSafetyCopy(createSafetyCopy(data, 1));

  it('writes when there is no copy or the copy is empty', () => {
    expect(safetyCopyDecision(emptyWorkoutData(), null)).toBe('write');
    expect(safetyCopyDecision(library(1), copyOf({ ...emptyWorkoutData(), revision: 9 }))).toBe('write');
  });

  it('writes when this library is the same or newer than the copy', () => {
    expect(safetyCopyDecision(library(5), copyOf(library(5)))).toBe('write');
    expect(safetyCopyDecision(library(6), copyOf(library(5)))).toBe('write');
  });

  it('offers a restore and holds writes when the phone cleared the library', () => {
    expect(safetyCopyDecision(emptyWorkoutData(), copyOf(library(40, 3)))).toBe('offer');
  });

  it('offers a restore when a recreated library logged a little before the copy was noticed', () => {
    expect(safetyCopyDecision(library(2), copyOf(library(40, 3)))).toBe('offer');
  });
});

describe('hasRecords', () => {
  it('counts every kind of entered record', () => {
    expect(hasRecords(emptyWorkoutData())).toBe(false);
    expect(hasRecords({ ...emptyWorkoutData(), exerciseNotes: { Squat: 'Belt' } })).toBe(true);
    expect(hasRecords({ ...emptyWorkoutData(), bodyLog: [] })).toBe(false);
  });
});

describe('safetyCopyPaths', () => {
  it('gives each library its own two files without its name in them', () => {
    const [a, b] = safetyCopyPaths('gymbro-account:abc:person@example.com');
    expect(a).toMatch(/^gymbro-safety\/[0-9a-f]{32}-a\.json$/);
    expect(b).toBe(a.replace('-a.json', '-b.json'));
    expect(a).not.toContain('example');
    expect(safetyCopyPaths('gymbro-workouts')[0]).not.toBe(a);
  });
});

describe('safety copy refusals', () => {
  const bad = (): WorkoutData => ({ ...library(3), history: [{ ...library(3).history[0], name: '' }] });
  const wrap = (data: unknown) => JSON.stringify({ format: SAFETY_COPY_FORMAT, version: 1, savedAt: 1, revision: 3,
    backup: { format: 'gymbro-ai-workout-backup', version: 1, exportedAt: 1, data } });
  it('blames this device\'s saved workouts when writing a copy, not a chosen file', () => {
    expect(() => createSafetyCopy(bad(), 1)).toThrow(
      'The workouts saved on this device did not pass the backup checks, so no backup was made. Nothing on this device was changed.');
    expect(parseSafetyCopy(createSafetyCopy(library(3), 1)).revision).toBe(3);
  });
  it('names the safety copy when reading one, not a chosen file', () => {
    expect(() => parseSafetyCopy(wrap(bad()))).toThrow(
      "The safety copy on this phone did not pass the workout log's checks, so it cannot be restored. Nothing was changed.");
    expect(() => parseSafetyCopy(wrap({ ...library(3), version: 7 }))).toThrow('The safety copy on this phone was saved by a newer ' +
      'version of GymBro AI. Update the app on this phone, then restore it. Nothing was changed.');
    expect(parseSafetyCopy(wrap(library(3))).backup.data.history).toHaveLength(1);
  });
});
