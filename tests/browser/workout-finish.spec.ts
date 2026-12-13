import { test, expect } from './app';
import type { Page } from '@playwright/test';

async function workoutWithEmptyExercise(page: Page) {
  await page.goto('/');
  await page.getByRole('button', { name: 'Start workout', exact: true }).click();
  await page.getByLabel('Workout name', { exact: true }).fill('Synthetic finish safety');
  await page.getByRole('button', { name: 'Start workout', exact: true }).click();
  for (const name of ['Bench press', 'Curl']) {
    await page.getByLabel('Exercise name', { exact: true }).fill(name);
    await page.getByRole('button', { name: 'Add exercise', exact: true }).click();
  }
  const bench = page.getByRole('region', { name: 'Bench press', exact: true });
  await bench.getByLabel('Reps', { exact: true }).fill('5');
  await bench.getByLabel('Weight (lb)', { exact: true }).fill('100');
  await bench.getByRole('button', { name: 'Log set', exact: true }).click();
  await page.getByRole('button', { name: 'Finish workout', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Remove empty exercise and finish' })).toBeVisible();
}

test('an old finish warning never deletes a newly saved set', async ({ page }) => {
  await workoutWithEmptyExercise(page);
  const curl = page.getByRole('region', { name: 'Curl', exact: true });
  await curl.getByLabel('Reps', { exact: true }).fill('8');
  await curl.getByLabel('Weight (lb)', { exact: true }).fill('20');
  await curl.getByRole('button', { name: 'Log set', exact: true }).click();
  // The warning described the workout before this set, so it is withdrawn rather than offering a cleanup
  // that the store would refuse.
  await expect(page.getByRole('button', { name: 'Remove empty exercise and finish' })).toHaveCount(0);
  await expect(page.getByText('Curl has no logged sets')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Synthetic finish safety', exact: true })).toBeVisible();
  await expect(curl.getByRole('cell', { name: '8', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Finish workout', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Workout complete' })).toBeVisible();
  await expect(page.locator('dl > div').filter({ has: page.locator('dt', { hasText: 'Logged sets' }) }).locator('dd')).toHaveText('2');
  await page.reload();
  await page.getByRole('button', { name: 'View workout history', exact: true }).click();
  await page.getByRole('button', { name: /Synthetic finish safety/ }).click();
  await expect(page.getByRole('table', { name: 'Saved sets for Curl' })).toContainText('20 lb');
});

test('cleanup rechecks unsaved notes and finishes only after explicit discard', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await workoutWithEmptyExercise(page);
  await page.getByRole('textbox', { name: 'Workout note', exact: true }).fill('Synthetic unsaved note');
  const dialogs: string[] = [];
  page.once('dialog', dialog => { dialogs.push(dialog.message()); void dialog.dismiss(); });
  await page.getByRole('button', { name: 'Remove empty exercise and finish' }).click();
  expect(dialogs).toEqual(['Discard unsaved changes?']);
  await expect(page.getByRole('textbox', { name: 'Workout note', exact: true })).toHaveValue('Synthetic unsaved note');
  await expect(page.getByRole('region', { name: 'Curl', exact: true })).toBeVisible();
  page.once('dialog', dialog => { void dialog.accept(); });
  await page.getByRole('button', { name: 'Remove empty exercise and finish' }).click();
  await expect(page.getByRole('heading', { name: 'Workout complete' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
