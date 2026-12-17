import { Buffer } from 'node:buffer';
import { test, expect, sessionSnapshot } from './app';

// Cold development-server transforms can exceed 30 s on a shared machine.
// Keep normal assertion waits; this suite does not measure startup performance.
test.use({ navigationTimeout: 120_000 });

// An undecodable synthetic file is enough: linking does not depend on the
// processing outcome, and the real decoder still runs and reports failure.
const invalidVideo = { name: 'invalid.mp4', mimeType: 'video/mp4', buffer: Buffer.from('not a movie') };

for (const scenario of [
  { name: 'Bench press', catalog: 'bench-press', custom: false, history: false },
  { name: 'Back squat', catalog: 'back-squat', custom: false, history: true },
  { name: 'My press', catalog: 'dumbbell-shoulder-press', custom: true, history: false },
]) test(`links ${scenario.name} with an explicit catalog choice and returns to its exact set`, async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Start workout', exact: true }).click();
  await page.getByLabel('Workout name', { exact: true }).fill('Synthetic linked workout');
  await page.getByRole('button', { name: 'Start workout', exact: true }).click();
  await page.getByLabel('Exercise name', { exact: true }).fill(scenario.name);
  await page.getByRole('button', { name: 'Add exercise', exact: true }).click();
  await page.getByLabel('Reps', { exact: true }).fill('5');
  await page.getByLabel('Weight (lb)', { exact: true }).fill('135');
  await page.getByRole('button', { name: 'Log set', exact: true }).click();

  if (scenario.history) {
    await page.getByRole('button', { name: 'Finish workout', exact: true }).click();
    await page.getByRole('button', { name: 'Workout', exact: true }).click();
    await page.getByRole('button', { name: 'View workout history', exact: true }).click();
    await page.getByRole('button', { name: /Synthetic linked workout/ }).click();
  }
  await page.getByRole('button', { name: `Analyze video for set 1 of ${scenario.name}`, exact: true }).click();
  const picker = page.getByRole('combobox', { name: 'Exercise for this analysis' });
  if (scenario.custom) {
    await expect(picker).toHaveValue('');
    await expect(page.getByRole('button', { name: 'Choose video', exact: true })).toBeDisabled();
    await picker.selectOption(scenario.catalog);
  }
  await expect(picker).toHaveValue(scenario.catalog);
  await expect(page.getByText(`For your logged set 1 of ${scenario.name}: 5 reps × 135 lb`, { exact: false })).toBeVisible();
  await page.locator('input[type=file]').setInputFiles(invalidVideo);
  await expect(page.getByRole('alert')).toContainText('The video could not be read');
  await expect(page.getByText(`Linked to your logged set 1 of ${scenario.name}`, { exact: false })).toBeVisible();
  const [clip] = (await sessionSnapshot(page)).clips;
  expect(clip.errorKind).toBe('video-load');
  await expect(picker).toBeDisabled();
  const binding = await page.evaluate(async () => {
    const path = '/src/store/useSessionStore.ts';
    const { useSessionStore } = await import(path) as typeof import('../../src/store/useSessionStore');
    return { exercise: useSessionStore.getState().analysisExerciseId, name: useSessionStore.getState().clips[0].linkedExerciseName };
  });
  expect(binding).toEqual({ exercise: scenario.catalog, name: scenario.name });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

  await page.getByRole('button', { name: 'Back to set', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Synthetic linked workout', exact: true })).toBeVisible();
  await expect(page.locator('tr[id^="set-row-"]').first()).toBeFocused();
  await expect(page.getByRole('button', { name: `View analysis for set 1 of ${scenario.name}`, exact: true })).toBeVisible();
});
