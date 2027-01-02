import type { Page } from '@playwright/test';

/** Saves a made-up year of training (or its last weeks) in the open app's library: three or four days a week, two weeks off, lifts that grow. */
export async function seedYear(page: Page, { weeks = 52, figure = 'man', name = 'Sam' }: { weeks?: number; figure?: 'man' | 'woman'; name?: string } = {}) {
  await page.evaluate(async ({ weeks, figure, name }) => {
    const path = '/src/store/workoutRepository.ts', core = '/src/core/workouts.ts';
    const { createWorkoutRepository } = await import(path) as typeof import('../../src/store/workoutRepository');
    const { emptyWorkoutData } = await import(core) as typeof import('../../src/core/workouts');
    type Lift = readonly [name: string, from: number, to: number, sets: number];
    const days: Record<string, readonly Lift[]> = {
      'Leg Day': [['Back squat', 50, 100, 5], ['Romanian deadlift', 40, 80, 4], ['Leg press', 90, 160, 3], ['Standing calf raise', 30, 60, 3]],
      'Push Day': [['Bench press', 35, 72.5, 5], ['Overhead press', 20, 42.5, 4], ['Lateral raise', 5, 10, 3]],
      'Pull Day': [['Bent-over row', 30, 65, 5], ['Lat pulldown', 30, 55, 4], ['Barbell curl', 12.5, 30, 3]],
      'Core Day': [['Cable crunch', 15, 40, 4], ['Back squat', 40, 90, 3]],
    };
    const history = [], noon = new Date(); noon.setHours(12, 0, 0, 0);
    for (let ago = weeks - 1; ago >= 0; ago--) {
      // Two weeks off in the summer.
      if (ago === 24 || ago === 25) continue;
      for (const [i, [title, lifts]] of Object.entries(days).entries()) {
        if (i === 3 && ago % 3) continue;
        const at = new Date(noon); at.setDate(at.getDate() - at.getDay() - ago * 7 + 1 + i * 2);
        if (at.getTime() >= Date.now() || i === 1 && ago > 26 && ago < 38 && ago % 2) continue;
        const done = 1 - ago / (weeks + 1) - (ago < 24 && ago > 19 ? .08 : 0), id = `${title.replace(' ', '-')}-${ago}`, finishedAt = at.getTime();
        history.push({ id, name: title, unit: 'kg' as const, startedAt: finishedAt - 3_600_000, finishedAt, exercises: lifts.map(([exercise, from, to, sets], e) => ({
          id: `${id}-${e}`, name: exercise, targetSets: sets, targetReps: 5,
          sets: Array.from({ length: sets }, (_, s) => ({ id: `${id}-${e}-${s}`, reps: 5, weight: Math.round((from + (to - from) * done) / 2.5) * 2.5 })) })) });
      }
    }
    history.reverse();
    const repository = createWorkoutRepository(indexedDB), current = await repository.load();
    await repository.save(current.revision, { ...emptyWorkoutData(), revision: current.revision, history, about: { name, figure } });
  }, { weeks, figure, name });
  await page.reload();
}
