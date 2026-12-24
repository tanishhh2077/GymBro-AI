import { expect, openSettings, test } from './app';

test.use({ firstRunIntro: true });

test('first visit is a landing page once, and Settings can reopen it', async ({ page }) => {
  await page.goto('/');
  const title = page.getByRole('heading', { level: 1, name: 'Log the set. See the lift.' });
  const home = page.getByRole('heading', { level: 1, name: 'Workout' });
  await expect(title).toBeFocused();
  await expect(page.getByRole('navigation', { name: 'Main navigation' })).toBeHidden();

  const position = page.getByRole('slider', { name: 'Position in the rep' });
  await position.fill('0.5');
  await expect(position).toHaveAttribute('aria-valuetext', 'Knee angle 58 degrees');

  await page.getByRole('button', { name: 'Open app', exact: true }).click();
  await expect(home).toBeFocused();
  await page.reload();
  await expect(home).toBeVisible();

  await openSettings(page);
  await page.getByRole('button', { name: 'Show welcome page', exact: true }).click();
  await expect(title).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(title).toBeFocused();
  await page.getByRole('button', { name: 'Analyze a video', exact: true }).first().click();
  await expect(page.getByRole('button', { name: 'Analyze', exact: true })).toHaveAttribute('aria-current', 'page');
});

for (const width of [320, 390, 768, 1280]) test(`the landing page fits a ${width} px window`, async ({ page }) => {
  await page.setViewportSize({ width, height: 800 });
  await page.addInitScript(() => window.localStorage.setItem('gymbro-ai:text-size-v1', 'larger'));
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
});
