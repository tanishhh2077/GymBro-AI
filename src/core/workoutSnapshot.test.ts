import { describe, expect, it, vi } from 'vitest';
import { checkedLibraryFit, emptyWorkoutData, nextRevisionSnapshot, STORAGE_LIMIT_MESSAGE, validateWorkoutData, workoutSnapshot, WorkoutError } from './workouts';
import { LEGACY_LIBRARY_CHARACTERS, libraryUsage, libraryWarning, MAX_LIBRARY_BYTES, measureLibraryFit } from './librarySize';
import { fillToLibraryLimit, worstCaseLibrary, worstCaseWorkout } from '../../tests/libraryLimit';
import type { Workout, WorkoutData } from '@/types/workout';

let counter = 0;
function workout(finishedAt: number | null = 2000): Workout {
  counter += 1;
  return { id: `w${counter}`, name: 'Push', unit: 'kg', startedAt: 1000, finishedAt,
    exercises: [{ id: `e${counter}`, name: 'Bench', sets: [{ id: `s${counter}`, reps: 5, weight: 60 }] }] };
}
function library(): WorkoutData {
  return { ...emptyWorkoutData(), active: workout(null), history: [workout(), workout()],
    routines: [{ id: 'r1', name: 'Plan', unit: 'kg', exercises: [{ id: 'x1', name: 'Bench' }] }],
    goals: [{ id: 'g1', name: 'Bench', unit: 'kg', weight: 100, reps: 1, createdAt: 1 }],
    bodyLog: [{ id: 'b1', date: 1, weight: 80, unit: 'kg' }], exerciseNotes: { Bench: 'Pause' } };
}
/** A schema6 library whose JSON is exactly `characters` long, from workouts with long notes. */
function ofCharacters(characters: number, revision: number): WorkoutData {
  const item = (index: number, note: string): Workout => ({ id: `n${String(index).padStart(5, '0')}`, name: 'Push', unit: 'kg',
    startedAt: 1000, finishedAt: 2000, note, exercises: [{ id: 'e', name: 'Bench', sets: [{ id: 's', reps: 5, weight: 60 }] }] });
  const base = JSON.stringify({ ...emptyWorkoutData(), revision }).length;
  const each = JSON.stringify(item(0, 'x'.repeat(1000))).length + 1;
  const history = Array.from({ length: Math.ceil((characters - base + 1) / each) }, (_, i) => item(i, 'x'.repeat(1000)));
  let excess = JSON.stringify({ ...emptyWorkoutData(), revision, history }).length - characters;
  for (const index of [history.length - 1, history.length - 2]) {
    const cut = Math.min(excess, 999);
    history[index] = item(index, 'x'.repeat(1000 - cut)); excess -= cut;
  }
  const data = { ...emptyWorkoutData(), revision, history };
  if (JSON.stringify(data).length !== characters) throw new Error('The fixture could not land exactly on the length.');
  return data;
}
function deeplyFrozen(value: unknown): boolean {
  if (value === null || typeof value !== 'object') return true;
  return Object.isFrozen(value) && Object.values(value).every(deeplyFrozen);
}

describe('validated workout snapshots', () => {
  it('returns a deeply frozen plain copy and leaves the caller object mutable', () => {
    const input = library();
    const snapshot = workoutSnapshot(input);
    expect(snapshot).toEqual(input);
    expect(snapshot).not.toBe(input);
    expect(deeplyFrozen(snapshot)).toBe(true);
    expect(Object.isFrozen(input) || Object.isFrozen(input.history[0])).toBe(false);
  });
  it('cannot be mutated after validation', () => {
    const snapshot = workoutSnapshot(library());
    const set = snapshot.history[0].exercises[0].sets[0] as { reps: number };
    expect(() => { set.reps = 0; }).toThrow(TypeError);
    expect(() => { (snapshot.history as Workout[]).push(workout()); }).toThrow(TypeError);
    expect(() => { (snapshot.exerciseNotes as Record<string, string>).Bench = ''; }).toThrow(TypeError);
    expect(validateWorkoutData(snapshot)).toBe(snapshot);
  });
  it('reuses unchanged validated parts and copies only the edited ones', () => {
    const first = workoutSnapshot(library());
    expect(workoutSnapshot(first)).toBe(first);
    const draft = { ...first, active: { ...first.active!, name: 'Pull' } };
    const second = workoutSnapshot(draft);
    expect(second.history).toBe(first.history);
    expect(second.routines).toBe(first.routines);
    expect(second.active).not.toBe(draft.active);
    expect(second.active?.name).toBe('Pull');
  });
  it('captures values once, so later changes to the caller object are not saved', () => {
    const input = library() as { active: { name: string } } & WorkoutData;
    const snapshot = workoutSnapshot(input);
    input.active.name = 'Changed later';
    expect(snapshot.active?.name).toBe('Push');
  });
  it('stores negative zero as zero like the former JSON snapshot', () => {
    const input = library();
    const draft = { ...input, active: { ...input.active!, exercises: [{ id: 'e0', name: 'Bench', sets: [{ id: 's0', reps: 1, weight: -0 }] }] } };
    expect(Object.is(workoutSnapshot(draft).active!.exercises[0].sets[0].weight, 0)).toBe(true);
  });
  it('still checks document-wide rules when every workout was already validated', () => {
    const first = workoutSnapshot(library());
    expect(() => workoutSnapshot({ ...first, history: [first.history[0], first.history[0]] })).toThrow(WorkoutError);
    expect(() => workoutSnapshot({ ...first, history: [first.active!, ...first.history] })).toThrow(WorkoutError);
    expect(() => workoutSnapshot({ ...first, active: first.history[0] })).toThrow(WorkoutError);
    expect(() => workoutSnapshot({ ...first, history: Array.from({ length: 1001 }, () => first.history[0]) })).toThrow(WorkoutError);
    expect(() => workoutSnapshot({ ...first, routines: [first.routines![0], first.routines![0]] })).toThrow(WorkoutError);
  });
  it('rejects a validated active workout moved into history on its own', () => {
    const first = workoutSnapshot(library());
    // Without the role in the cache key, the unfinished workout would pass as finished history.
    expect(() => workoutSnapshot({ ...first, active: null, history: [first.active!, ...first.history] })).toThrow(WorkoutError);
  });
  it('rechecks validated parts against an older schema version', () => {
    const base = library();
    const first = workoutSnapshot({ version: 6, revision: 0, active: null, history: [{ ...base.history[0], note: 'Felt strong' }],
      routines: [{ id: 'r1', name: 'Plan', unit: 'kg', exercises: [{ id: 'x1', name: 'Bench', targetWeight: 100 }] }] });
    // Schema3 has no workout notes or target weights, so reused version-6 parts must not pass there.
    expect(() => validateWorkoutData({ ...first, version: 3, routines: [] })).toThrow(WorkoutError);
    expect(() => validateWorkoutData({ ...first, version: 3, history: [] })).toThrow(WorkoutError);
    expect(validateWorkoutData({ ...first, version: 3, history: [], routines: [] })).toBeTruthy();
  });
  it('checks the total size even when the large parts were validated before', () => {
    const first = workoutSnapshot(fillToLibraryLimit(worstCaseLibrary(9), worstCaseWorkout));
    expect(workoutSnapshot({ ...first, active: null }).history).toBe(first.history);
    // One more revision digit crosses the limit although every workout was validated before.
    expect(() => workoutSnapshot({ ...first, revision: 10 })).toThrow(STORAGE_LIMIT_MESSAGE);
  });
  it('rejects invalid data with the same typed error and does not accept it later', () => {
    const input = library();
    const broken = { ...input, history: [{ ...input.history[0], unit: 'stone' }] };
    expect(() => workoutSnapshot(broken)).toThrow(new WorkoutError('validation', 'Saved workout data is invalid or exceeds the supported limits.'));
    expect(() => validateWorkoutData(broken)).toThrow(WorkoutError);
  });
  it('fully rechecks caller objects even when the caller froze them', () => {
    const input = library();
    const outer = Object.freeze({ ...input });
    expect(validateWorkoutData(outer)).toBe(outer);
    (input.history[0].exercises[0].sets[0] as { reps: number }).reps = 0;
    expect(() => validateWorkoutData(outer)).toThrow(WorkoutError);
  });
  describe('nextRevisionSnapshot', () => {
    /** What a full check of the incremented copy decides: the snapshot, or the error it throws. */
    const fullCheck = (valid: WorkoutData) => {
      try { return workoutSnapshot({ ...valid, revision: valid.revision + 1 }); } catch (error) { return error; }
    };
    const shortcut = (valid: WorkoutData) => {
      try { return nextRevisionSnapshot(valid); } catch (error) { return error; }
    };
    it('returns the same frozen, checked document as a full check, sharing every part', () => {
      const first = workoutSnapshot(library());
      const next = nextRevisionSnapshot(first);
      expect(next).toEqual({ ...first, revision: 1 });
      expect(JSON.stringify(next)).toBe(JSON.stringify(fullCheck(first)));
      expect(deeplyFrozen(next)).toBe(true);
      expect(next.history).toBe(first.history);
      expect(next.active).toBe(first.active);
      expect(validateWorkoutData(next)).toBe(next);
      expect(workoutSnapshot(next)).toBe(next);
      expect(first.revision).toBe(0);
    });
    it.each([
      ['refuses a library at the byte limit when 9 becomes 10', 9, 0],
      ['saves a library at the byte limit when 8 becomes 9', 8, 0],
      ['saves a library one byte under the limit when 99 becomes 100', 99, 1],
      ['refuses a library at the byte limit when 99 becomes 100', 99, 0],
    ])('%s, exactly as a full check decides', (_, revision, under) => {
      const valid = workoutSnapshot(fillToLibraryLimit(worstCaseLibrary(revision), worstCaseWorkout, MAX_LIBRARY_BYTES - under));
      const expected = fullCheck(valid), actual = shortcut(valid);
      if (expected instanceof Error) expect(actual).toEqual(expected);
      else expect(JSON.stringify(actual)).toBe(JSON.stringify(expected));
      expect(expected instanceof Error).toBe(under === 0 && String(revision + 1).length > String(revision).length);
      if (expected instanceof Error) expect(expected).toEqual(new WorkoutError('validation', STORAGE_LIMIT_MESSAGE));
    });
    it('carries each copy\'s own size into the next increment', () => {
      // One byte under at 9; 10 reaches the limit and 11..99 stay on it, so 100 must be refused.
      let current = workoutSnapshot(fillToLibraryLimit(worstCaseLibrary(9), worstCaseWorkout, MAX_LIBRARY_BYTES - 1));
      while (current.revision < 99) current = nextRevisionSnapshot(current);
      expect(fullCheck(current)).toEqual(new WorkoutError('validation', STORAGE_LIMIT_MESSAGE));
      expect(() => nextRevisionSnapshot(current)).toThrow(STORAGE_LIMIT_MESSAGE);
    });
    it('does not serialize a checked library again, above or below the old character cap', () => {
      const large = workoutSnapshot(fillToLibraryLimit(worstCaseLibrary(9), worstCaseWorkout, MAX_LIBRARY_BYTES - 1));
      const small = workoutSnapshot(library());
      const stringify = vi.spyOn(JSON, 'stringify');
      try {
        // The returned copy is recorded too, so the save after it needs no serialization either.
        expect(nextRevisionSnapshot(nextRevisionSnapshot(large)).revision).toBe(11);
        expect(nextRevisionSnapshot(nextRevisionSnapshot(small)).revision).toBe(2);
        expect(stringify).not.toHaveBeenCalled();
      } finally { stringify.mockRestore(); }
    });
    it('keeps each checked copy\'s fit equal to measuring it, through 9 to 10 and 99 to 100', () => {
      // A library one character under the old cap at revision 8 reaches the cap at 10 without measured bytes and
      // crosses it at 100, where the fit is measured again; the worst case, above the cap and over the warning,
      // carries its bytes throughout.
      const nearCap = workoutSnapshot(ofCharacters(LEGACY_LIBRARY_CHARACTERS - 1, 8));
      const aboveCap = workoutSnapshot({ ...worstCaseLibrary(8), history: Array.from({ length: 760 }, (_, i) => worstCaseWorkout(i)) });
      for (const first of [nearCap, aboveCap, workoutSnapshot({ ...library(), revision: 8 })]) {
        let current = first;
        while (current.revision < 102) {
          if ([8, 9, 10, 11, 98, 99, 100, 101].includes(current.revision)) {
            const fit = checkedLibraryFit(current);
            expect(fit).toEqual(measureLibraryFit(JSON.stringify(current)));
            const usage = libraryUsage(current);
            expect(libraryWarning(current, fit)).toEqual(usage.fraction < 0.9 ? undefined : usage);
          }
          current = nextRevisionSnapshot(current);
        }
      }
      expect(JSON.stringify({ ...nearCap, revision: 10 }).length).toBe(LEGACY_LIBRARY_CHARACTERS);
      expect(checkedLibraryFit(aboveCap)?.bytes).toBeDefined();
    });
    it('has no fit for a document this module did not check', () => {
      const checked = workoutSnapshot(library());
      expect(checkedLibraryFit(checked)).toEqual(measureLibraryFit(JSON.stringify(checked)));
      expect(checkedLibraryFit({ ...checked })).toBeUndefined();
      expect(checkedLibraryFit(Object.freeze({ ...checked }))).toBeUndefined();
    });
    it('fully checks a document this module did not check, even when the caller froze it', () => {
      const input = library();
      const outer = Object.freeze({ ...input, history: [{ ...input.history[0], unit: 'stone' }] }) as WorkoutData;
      expect(() => nextRevisionSnapshot(outer)).toThrow(new WorkoutError('validation', 'Saved workout data is invalid or exceeds the supported limits.'));
      const legacy = workoutSnapshot({ version: 1, revision: 3, active: null, history: [workout()] });
      expect(nextRevisionSnapshot(legacy)).toEqual({ ...legacy, revision: 4 });
    });
    it('refuses a revision past the largest safe integer like a full check', () => {
      const first = workoutSnapshot({ ...library(), revision: Number.MAX_SAFE_INTEGER });
      expect(shortcut(first)).toEqual(fullCheck(first));
      expect(() => nextRevisionSnapshot(first)).toThrow(WorkoutError);
    });
  });
  it('keeps legacy records readable and normalizes their version', () => {
    const legacy = { version: 1, revision: 3, active: null, history: [workout()] };
    const snapshot = workoutSnapshot(legacy);
    expect(snapshot).toEqual({ ...legacy, version: 6 });
    expect(deeplyFrozen(snapshot)).toBe(true);
  });
});
