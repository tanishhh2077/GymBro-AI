import { expect, it } from 'vitest';
import type { Workout } from '@/types/workout';
import { lastTrained, muscleProgress } from './muscleProgress';

const DAY = 86_400_000, now = new Date(2026, 11, 31, 18).getTime();
type Lift = [name: string, sets: { reps?: number; weight?: number; kind?: 'warmup' }[], more?: object];
const workout = (ago: number, ...lifts: Lift[]): Workout => ({ id: `w${ago}`, name: 'Day', unit: 'kg', startedAt: now - ago * DAY - 1000, finishedAt: now - ago * DAY,
  exercises: lifts.map(([name, sets, more], i) => ({ id: `w${ago}-${i}`, name, ...more, sets: sets.map((set, j) => ({ id: `w${ago}-${i}-${j}`, reps: 5, weight: 60, ...set })) })) });

it('follows the lift trained most often, by its heaviest set in each workout', () => {
  const history = [workout(1, ['Back squat', [{ weight: 95 }, { weight: 100 }]], ['Leg press', [{ weight: 200 }]]), workout(8, ['Back squat', [{ weight: 90 }]]), workout(9, ['Bench press', [{ weight: 70 }]])];
  const legs = muscleProgress(history, 'legs', now);
  expect(legs.lift).toMatchObject({ name: 'Back squat', measure: 'kg' });
  expect(legs.lift!.points.map(point => point.value)).toEqual([90, 100]);
  expect(legs).toMatchObject({ setsThisWeek: 3, lastTrainedAt: now - DAY });
});

it('says nothing about a muscle that was never trained', () => {
  expect(muscleProgress([workout(1, ['Bench press', [{}]])], 'legs', now)).toEqual({ setsThisWeek: 0 });
});

it('leaves warm-ups out', () => {
  const history = [workout(1, ['Back squat', [{ kind: 'warmup', weight: 40 }]])];
  expect(muscleProgress(history, 'legs', now)).toEqual({ setsThisWeek: 0 });
  expect(lastTrained(history)).toEqual({});
});

it('counts reps for a bodyweight exercise, and follows none once weight is added to some sets', () => {
  const plain = [workout(1, ['Pull-up', [{ reps: 9, weight: 0 }], { bodyweight: true }]), workout(4, ['Pull-up', [{ reps: 7, weight: 0 }], { bodyweight: true }])];
  expect(muscleProgress(plain, 'back', now).lift).toMatchObject({ measure: 'reps', points: [{ value: 7 }, { value: 9 }] });
  const mixed = [workout(0, ['Pull-up', [{ reps: 5, weight: 10 }], { bodyweight: true }]), ...plain];
  expect(muscleProgress(mixed, 'back', now).lift).toBeUndefined();
});

it('drops a lift not done for months but still says when the muscle was trained', () => {
  const at = muscleProgress([workout(200, ['Back squat', [{}]])], 'legs', now);
  expect(at.lift).toBeUndefined(); expect(at.lastTrainedAt).toBe(now - 200 * DAY);
});

it('shows at most the last twelve workouts', () => {
  const history = Array.from({ length: 15 }, (_, i) => workout(i * 2, ['Back squat', [{ weight: 100 - i }]]));
  const { points } = muscleProgress(history, 'legs', now).lift!;
  expect(points).toHaveLength(12); expect(points.at(-1)!.value).toBe(100); expect(points[0].value).toBe(89);
});
