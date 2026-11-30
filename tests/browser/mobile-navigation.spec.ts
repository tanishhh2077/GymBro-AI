import { test, expect } from './app';

test('workout landing separates training from preferences and keeps destinations reachable', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Workout', exact: true })).toBeVisible();
  await expect(page.getByText('Your second set of eyes.', { exact: true })).toHaveCount(0);
  await expect(page.getByLabel('Appearance', { exact: true })).toHaveCount(0);
  const navigation = page.getByRole('navigation', { name: 'Main navigation' });
  await expect(navigation.getByRole('button', { name: 'History', exact: true })).toBeInViewport({ ratio: 1 });
  await expect(navigation.getByRole('button', { name: 'Progress', exact: true })).toBeInViewport({ ratio: 1 });
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  const settings = page.getByRole('dialog', { name: 'Settings', exact: true });
  await expect(settings.getByRole('combobox', { name: 'Appearance', exact: true })).toBeVisible();
  await settings.getByRole('combobox', { name: 'Appearance', exact: true }).selectOption('light');
  await page.keyboard.press('Escape');
  await expect(settings).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Settings', exact: true })).toBeFocused();
  await navigation.getByRole('button', { name: 'History', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Workout history', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await page.getByRole('button', { name: 'Help', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Help', exact: true })).toBeFocused();
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await page.getByRole('button', { name: 'Help', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Settings', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Settings', exact: true })).toBeFocused();
});

test('cancelled Settings navigation keeps a workout draft and modal focus', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Start workout', exact: true }).click();
  await page.getByLabel('Workout name', { exact: true }).fill('Draft session');
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  page.once('dialog', dialog => dialog.dismiss());
  await page.getByRole('button', { name: 'Help', exact: true }).click();
  const settings = page.getByRole('dialog', { name: 'Settings', exact: true });
  await expect(settings).toBeVisible();
  await expect(settings).toHaveAttribute('data-state', 'open');
  await expect(settings.getByRole('button', { name: 'Help', exact: true })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.getByLabel('Workout name', { exact: true })).toHaveValue('Draft session');
});

test('exercise settings stay secondary and preserve entered set values', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Start workout', exact: true }).click();
  await page.getByRole('button', { name: 'Start workout', exact: true }).click();
  await page.getByLabel('Exercise name', { exact: true }).fill('Bench press');
  await page.getByRole('button', { name: 'Add exercise', exact: true }).click();
  const exercise = page.getByRole('region', { name: 'Bench press', exact: true });
  await expect(exercise.getByLabel('Default rest', { exact: true })).toBeHidden();
  await exercise.getByLabel('Reps', { exact: true }).fill('8');
  await exercise.getByText('Exercise settings', { exact: true }).click();
  await exercise.getByLabel('Default rest', { exact: true }).selectOption('180');
  await exercise.getByText('Exercise settings', { exact: true }).click();
  await expect(exercise.getByLabel('Default rest', { exact: true })).toBeHidden();
  await expect(exercise.getByLabel('Reps', { exact: true })).toHaveValue('8');
  await exercise.getByText('Exercise settings', { exact: true }).click();
  await expect(exercise.getByLabel('Default rest', { exact: true })).toHaveValue('180');
});
