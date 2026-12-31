import { expect, openSettings, test } from './app';

test('Settings opens a skippable three-step intro', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1, name: 'Workout' })).toBeVisible();
  const intro = page.getByRole('dialog', { name: 'Welcome to Narova' });
  await expect(intro).toBeHidden();
  await openSettings(page);
  await page.getByRole('button', { name: 'Show intro again', exact: true }).click();
  await expect(intro).toBeVisible();
  await expect(intro).toContainText('Step 1 of 3');
  await expect(intro.getByRole('heading', { name: 'Log workouts and routines' })).toBeFocused();

  await intro.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(intro).toContainText('Step 2 of 3');
  await expect(intro.getByRole('heading', { name: 'Progress, records and optional backups' })).toBeFocused();
  await intro.getByRole('button', { name: 'Back', exact: true }).click();
  await expect(intro).toContainText('Step 1 of 3');
  await intro.getByRole('button', { name: 'Next', exact: true }).click();
  await intro.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(intro.getByRole('heading', { name: 'Exercise video observations on this device' })).toBeVisible();
  await expect(intro).toContainText('never uploaded');

  await intro.getByRole('button', { name: 'Get started', exact: true }).click();
  await expect(intro).toBeHidden();
  await expect(page.getByRole('button', { name: 'Settings', exact: true })).toBeFocused();

  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await page.getByRole('button', { name: 'Show intro again', exact: true }).click();
  await expect(intro).toContainText('Step 1 of 3');
  await page.keyboard.press('Escape');
  await expect(intro).toBeHidden();
});
