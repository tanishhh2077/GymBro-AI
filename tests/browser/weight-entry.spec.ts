import type { Page } from '@playwright/test';
import type { WorkoutData } from '../../src/types/workout';
import { test, expect } from './app';

// Synthetic records only. A number field drops a comma it cannot read, so "22,5" becomes 225 in a point locale;
// the Workout screen flags that. Retyping over the whole value must clear the flag without losing a keystroke.
function data(): WorkoutData {
  return { version: 6, revision: 0, history: [],
    active: { id: 'a', name: 'Synthetic', unit: 'kg', startedAt: 86_400_000, finishedAt: null,
      exercises: [{ id: 'ae', name: 'Bench press', sets: [] }] } };
}

async function open(page: Page) {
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
  return page.getByRole('form', { name: 'Log a set for Bench press' });
}

test('a weight retyped over a dropped comma logs the retyped number', async ({ page }) => {
  const form = await open(page);
  await form.getByLabel('Reps', { exact: true }).fill('5');
  const weight = form.getByLabel('Weight (kg)', { exact: true });
  await weight.click();
  await page.keyboard.type('22,5');
  await expect(weight).toHaveValue('225');
  await expect(form.getByRole('alert')).toHaveCount(1);
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.type('22.5');
  await expect(weight).toHaveValue('22.5');
  await expect(form.getByRole('alert')).toHaveCount(0);
  await form.getByRole('button', { name: 'Log set' }).click();
  await expect(form.getByRole('status')).toHaveText('Set 1 saved: 5 reps at 22.5 kg.');
});

test('Enter straight after a dropped comma logs nothing', async ({ page }) => {
  // Chromium runs queued keystrokes and Enter ahead of timers, so the refusal cannot wait for a re-render.
  const form = await open(page);
  await form.getByLabel('Reps', { exact: true }).fill('5');
  await form.getByLabel('Weight (kg)', { exact: true }).click();
  await page.keyboard.type('22,5');
  await page.keyboard.press('Enter');
  await expect(form.getByText('Set not saved. Retype the weight first.')).toBeVisible();
  await expect(page.getByRole('table', { name: 'Logged sets for Bench press' })).toHaveCount(0);
});
