import type { WorkoutData } from '../../src/types/workout';
import { test, expect } from './app';

// Synthetic records only. At Larger text on a 360 px phone the warm-up fields had shrunk until
// 102.5 showed as "102" and 62.5 as "62", so the lifter could not read the load about to be logged.
function data(): WorkoutData {
  const day = 86_400_000;
  return { version: 6, revision: 0,
    history: [{ id: 'h', name: 'Synthetic push', unit: 'kg', startedAt: day, finishedAt: day + 3_600_000,
      exercises: [{ id: 'he', name: 'Bench press', sets: [{ id: 'hs', reps: 5, weight: 102.5 }] }] }],
    active: { id: 'a', name: 'Synthetic', unit: 'kg', startedAt: 10 * day, finishedAt: null,
      exercises: [{ id: 'ae', name: 'Bench press', sets: [] }] } };
}

test.use({ viewport: { width: 360, height: 740 } });
test.beforeEach(async ({ context }) => {
  await context.addInitScript(() => { window.localStorage.setItem('gymbro-ai:text-size-v1', 'larger'); });
});

test('warm-up weights stay readable in their fields at Larger text on a 360 px phone', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(async incoming => {
    const path = '/src/store/workoutRepository.ts';
    const { createWorkoutRepository } = await import(path) as typeof import('../../src/store/workoutRepository');
    const repository = createWorkoutRepository(indexedDB);
    const current = await repository.load();
    await repository.save(current.revision, { ...incoming, revision: current.revision });
  }, data());
  await page.reload();
  await page.getByRole('button', { name: /Resume workout/ }).click();
  await page.locator('summary', { hasText: 'Exercise settings' }).click();
  await page.getByRole('button', { name: 'Suggest warm-up sets for Bench press' }).click();
  const form = page.getByRole('form', { name: 'Warm-up suggestion for Bench press' });
  await expect(form.getByLabel('Working weight (kg)')).toHaveValue('102.5');
  await expect(form.getByLabel('Warm-up 2 weight (kg)')).toHaveValue('62.5');
  const clipped = await form.locator('input').evaluateAll(inputs => inputs
    .filter(input => input.scrollWidth > input.clientWidth)
    .map(input => `${(input as HTMLInputElement).labels?.[0]?.textContent}: ${(input as HTMLInputElement).value}`));
  expect(clipped).toEqual([]);
});
