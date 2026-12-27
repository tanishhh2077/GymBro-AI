/**
 * Turns the app's own validated lifting history into PreparedRecord evidence for buildModelInput, so a
 * coach request can relate logged gym sessions to other training without any external connection.
 *
 * One record is one actually logged set of a completed workout that overlaps the window, using the
 * same overlap rule as buildModelInput. Active workouts, planned targets, exercises without logged sets
 * and every free-text note (workout and exercise notes) are left out. A set without a kind is a
 * regular set, as in the rest of the app. Loads stay in the workout's own unit; nothing is converted,
 * summed or interpreted here.
 *
 * Workout, exercise and set IDs may each be 80 characters, too long to combine within the model
 * input's 128-character record ID, and exercise and set IDs are unique only within their workout. The
 * record ID therefore names the workout ID and the exercise and set positions, and `sources` maps each
 * record ID back to the exact stored IDs. sourceRecordId stays null because no single stored ID is
 * unique across a library.
 *
 * The workout validator limits an exercise name only by trimming and length, so a restored or synced
 * name can hold characters the model input refuses (control characters other than tab and line feed,
 * and unpaired surrogates). One such set would make buildModelInput reject the whole request, so the
 * label shows each of those characters as U+FFFD instead. The swap keeps the name's length, so the
 * label stays within its limit, and the stored workout is never changed. Different names can then
 * share a label, so that record's `sources` entry carries the exact stored name and the reason.
 */
import type { SetKind, Workout } from '../types/workout';
import { APP_NAME } from './names';
import { ModelInputError, type Measurement, type PreparedRecord, type RecordTime } from './modelInput';

export const WORKOUT_EVIDENCE_ORIGIN = APP_NAME;
const MAX_WINDOW_MS = 31 * 24 * 60 * 60 * 1000;
const MAX_TIME = 8.64e15;

/** Stands in a label for each character of the exercise name that the model input cannot carry. */
export const LABEL_REPLACEMENT_CHARACTER = '\uFFFD';
// Mirrors modelInput's text rule: \p{Cc} less tab, line feed and U+0080-U+009F, plus unpaired surrogates.
const UNSAFE_LABEL_CHARACTER = /(?![\t\n\u0080-\u009f])\p{Cc}|\p{Cs}/gu;

export interface LabelSubstitution { reason: 'unsafe-characters'; storedName: string }
export interface WorkoutSetSource {
  workoutId: string; exerciseId: string; setId: string; kind: SetKind;
  /** Present only when the label does not show the stored exercise name exactly. */
  labelSubstitution?: LabelSubstitution;
}
export interface WorkoutEvidence { records: PreparedRecord[]; sources: Map<string, WorkoutSetSource> }

/** `window` holds integer epoch milliseconds and spans at most 31 days, the model request's limit. */
export function prepareWorkoutEvidence(history: readonly Workout[], window: { start: number; end: number }): WorkoutEvidence {
  const { start, end } = window;
  if (!isTime(start) || !isTime(end) || end <= start || end - start > MAX_WINDOW_MS) {
    throw new ModelInputError('invalid-request', 'The workout window must end after it starts and span at most 31 days.');
  }
  const records: PreparedRecord[] = [];
  const sources = new Map<string, WorkoutSetSource>();
  for (const workout of history) {
    if (workout.finishedAt === null || !overlaps(workout.startedAt, workout.finishedAt, start, end)) continue;
    const time: RecordTime = workout.finishedAt === workout.startedAt
      ? { precision: 'instant', at: workout.startedAt, timeZone: null }
      : { precision: 'interval', start: workout.startedAt, end: workout.finishedAt, timeZone: null };
    workout.exercises.forEach((exercise, exerciseIndex) => {
      const shownName = exercise.name.replace(UNSAFE_LABEL_CHARACTER, LABEL_REPLACEMENT_CHARACTER);
      exercise.sets.forEach((set, setIndex) => {
        const kind: SetKind = set.kind === 'warmup' ? 'warmup' : 'regular';
        const id = `gymbro-set:${workout.id}:${exerciseIndex + 1}:${setIndex + 1}`;
        const load: Measurement = exercise.bodyweight !== true ? { name: 'weight', value: set.weight, unit: workout.unit }
          : set.weight < 0 ? { name: 'assistance', value: -set.weight, unit: workout.unit }
            : { name: 'added load', value: set.weight, unit: workout.unit };
        records.push({
          id, domain: 'exercise', status: 'recorded',
          label: `${shownName} set ${setIndex + 1}, ${kind === 'warmup' ? 'warm-up' : 'regular'}`,
          source: { origin: WORKOUT_EVIDENCE_ORIGIN, relay: null, sourceRecordId: null },
          time,
          measurements: [
            set.reps === undefined ? { name: 'time', value: set.seconds, unit: 'seconds' } : { name: 'reps', value: set.reps, unit: 'reps' }, load,
            ...(set.rpe !== undefined ? [{ name: 'RPE', value: set.rpe, unit: 'of 10' }] : []),
          ],
          note: null,
        });
        sources.set(id, { workoutId: workout.id, exerciseId: exercise.id, setId: set.id, kind,
          ...(shownName !== exercise.name && { labelSubstitution: { reason: 'unsafe-characters', storedName: exercise.name } }) });
      });
    });
  }
  return { records, sources };
}

// Matches buildModelInput: an instant counts on either endpoint, an interval must overlap by more than a touch.
function overlaps(start: number, end: number, windowStart: number, windowEnd: number) {
  return start === end ? start >= windowStart && start <= windowEnd : start < windowEnd && end > windowStart;
}

function isTime(value: number) { return Number.isSafeInteger(value) && value >= 0 && value <= MAX_TIME; }
