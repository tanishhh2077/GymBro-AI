import { Buffer } from 'node:buffer';
import { test, expect, openFullForm, goTo } from './app';
import { expectReadable } from './readability';

test('looks the same whatever light or dark setting the phone uses', async ({ page }) => {
  await page.goto('/');
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme });
    await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(10, 10, 10)');
  }
});

test('workout, library, progress and video controls are readable at phone width', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await expectReadable(page.locator('body'));
  await expectReadable(page.getByRole('combobox', { name: 'Text size', exact: true }));
  await page.keyboard.press('Escape');
  await expectReadable(page.locator('.home-line b'));
  await openFullForm(page);
  await expectReadable(page.getByLabel('Workout name', { exact: true }));
  await expectReadable(page.getByRole('button', { name: 'Start workout', exact: true }));
  await page.getByLabel('Workout name', { exact: true }).fill('Synthetic workout');
  await page.getByRole('button', { name: 'Start workout', exact: true }).click();
  await page.getByText('Browse exercise library', { exact: true }).click();
  await page.getByLabel('Search exercise library', { exact: true }).fill('bench press');
  const useBench = page.getByRole('button', { name: 'Use Bench press', exact: true });
  await expectReadable(useBench.locator('span').first()); await useBench.click();
  await page.getByRole('button', { name: 'Add exercise', exact: true }).click();
  await page.getByLabel('Reps', { exact: true }).fill('8');
  await page.getByLabel('Weight (lb)', { exact: true }).fill('60');
  await page.getByRole('button', { name: 'Log set', exact: true }).click();
  await expect(page.getByRole('row')).toHaveCount(2);
  await page.getByRole('button', { name: 'Finish workout', exact: true }).click();
  await page.getByRole('button', { name: 'Back to Home', exact: true }).click();
  await goTo(page, 'Progress');
  await expectReadable(page.getByRole('heading', { name: 'Progress', exact: true }));
  await page.getByRole('button', { name: 'Open details for Bench press (lb)', exact: true }).click();
  await expectReadable(page.locator('svg[role=img] path.text-accent'));
  await goTo(page, 'Analyze');
  await expectReadable(page.getByRole('button', { name: 'Choose video', exact: true }));
  await page.locator('input[type=file]').setInputFiles({ name: 'empty.mp4', mimeType: 'video/mp4', buffer: Buffer.alloc(0) });
  const alert = page.getByRole('alert', { name: 'Video not accepted' });
  await expect(alert).toBeVisible(); await expectReadable(alert.locator('strong'));
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
