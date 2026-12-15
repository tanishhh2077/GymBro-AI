import { test, expect, setRestControlsOpen } from './app';

test('idle analysis respects reduced motion without continuously running decoration', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await page.getByRole('button', { name: 'Analyze', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Choose video', exact: true })).toBeVisible();
  const continuous = await page.evaluate(() => document.getAnimations().filter(animation =>
    animation.effect?.getTiming().iterations === Infinity).length);
  expect(continuous).toBe(0);
});

test('both primary tasks stay within reach on a compact phone', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Start workout', exact: true })).toBeEnabled();
  await expect(page.getByRole('button', { name: 'Start workout', exact: true })).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole('button', { name: 'Analyze', exact: true })).toBeInViewport({ ratio: 1 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('opening Help from the bottom arrives at its heading and returns to Home clearly', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await page.getByRole('button', { name: 'Help', exact: true }).click();
  const help = page.getByRole('heading', { name: 'Help', exact: true });
  await expect(help).toBeInViewport({ ratio: 1 });
  await expect(help).toBeFocused();
  await page.getByRole('button', { name: 'Back to Workout', exact: true }).click();
  const home = page.getByRole('heading', { name: 'Workout', exact: true });
  await expect(home).toBeInViewport({ ratio: 1 });
  await expect(home).toBeFocused();
});

test('logged measurements stay separated and their actions fit a phone row', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Start workout', exact: true }).click();
  await page.getByRole('button', { name: 'Start workout', exact: true }).click();
  await page.getByLabel('Exercise name', { exact: true }).fill('Bench press');
  await page.getByRole('button', { name: 'Add exercise', exact: true }).click();
  await page.getByLabel('Reps', { exact: true }).fill('8');
  await page.getByLabel('Weight (lb)', { exact: true }).fill('60');
  await page.getByRole('button', { name: 'Log set', exact: true }).click();
  const table = page.getByRole('table', { name: 'Logged sets for Bench press', exact: true });
  await table.scrollIntoViewIfNeeded();
  const textBounds = async (label: string) => table.getByRole('columnheader', { name: label, exact: true }).evaluate(element => {
    const range = document.createRange(); range.selectNodeContents(element);
    const rect = range.getBoundingClientRect(); return { left: rect.left, right: rect.right };
  });
  const reps = await textBounds('Reps'), weight = await textBounds('Weight');
  expect(weight.left - reps.right).toBeGreaterThanOrEqual(8);
  await expect(table.getByRole('row')).toHaveCount(2);
  for (const name of ['Analyze video for set 1 of Bench press', 'Edit set 1 for Bench press', 'Remove set 1 for Bench press']) {
    await expect(table.getByRole('button', { name, exact: true })).toBeInViewport({ ratio: 1 });
  }
});

test('idle timer leaves room for the workout and keeps optional controls discoverable', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, 'vibrate', { value: undefined, configurable: true }));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Start workout', exact: true }).click();
  await page.getByRole('button', { name: 'Start workout', exact: true }).click();
  const timer = page.getByRole('region', { name: 'Rest timer', exact: true });
  expect((await timer.boundingBox())!.height).toBeLessThanOrEqual(320);
  await setRestControlsOpen(page, true);
  const options = timer.getByText('Timer options', { exact: true });
  await options.click();
  await expect(timer.getByLabel('Sound on completion', { exact: true })).toBeVisible();
  await timer.getByLabel('Start rest automatically after logging a set', { exact: true }).check();
  await options.click();
  await expect(timer.getByText('Auto-rest on', { exact: true })).toBeVisible();
  await expect(timer.getByLabel('Sound on completion', { exact: true })).toBeHidden();
  await expect(timer.getByText(/Resets on reload or a new workout/)).toBeVisible();
  await options.click();
  await timer.getByLabel('Vibrate on completion', { exact: true }).click();
  await options.click();
  await expect(timer.getByRole('status').filter({ hasText: 'Vibration is unavailable in this browser.' })).toBeVisible();
});
