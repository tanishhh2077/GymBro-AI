import process from 'node:process';
import { test, expect } from './app';
import type { Page } from '@playwright/test';

const press = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' }).first().click();
/** Nothing sticks out sideways and every control is big enough for a thumb. */
async function fits(page: Page, where: string) {
  const problems = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.lift-sheet button, .lift-marked button, .lift-marked span')].flatMap(item => {
    const box = item.getBoundingClientRect(), name = item.getAttribute('aria-label') ?? item.textContent;
    return box.left < -1 || box.right > innerWidth + 1 || (item.matches('button') && (box.width < 43.5 || box.height < 43.5)) ? [`${name} is ${box.width}x${box.height} at ${box.left}`] : [];
  }));
  expect(problems, where).toEqual([]);
  const folder = process.env.SHOTS;
  if (folder) { await page.waitForTimeout(600); await page.screenshot({ path: `${folder}/${page.viewportSize()!.width}-${where}.png` }); }
}

for (const [width, height, size, colorScheme] of [[390, 844, '', 'light'], [320, 568, '125%', 'dark']] as const) {
  test(`an exercise can be left out of suggestions and allowed again, ${width} by ${height} ${size}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ reducedMotion: 'reduce', colorScheme });
    if (size) await page.addInitScript(value => document.addEventListener('DOMContentLoaded', () => { document.documentElement.style.fontSize = value; }), size);
    await page.goto('/');
    await press(page, 'Lift'); await press(page, /^Start new/); await press(page, 'Arms'); await press(page, 'Build workout');
    await press(page, /^Overhead triceps extension/); await fits(page, 'sheet');
    await press(page, 'Don’t suggest this');
    await expect(page.getByText('Lift won’t suggest overhead triceps extension again.', { exact: true })).toBeVisible();
    await press(page, /^Skull crusher/); await press(page, 'Don’t suggest this');
    const list = page.getByRole('list', { name: 'Exercises' });
    await expect(list.getByRole('button', { name: /^Dip/ })).toBeVisible(); await fits(page, 'swapped');
    await press(page, 'Add exercise'); await page.getByRole('searchbox').fill('triceps');
    await expect(page.getByRole('button', { name: /^Skull crusher/ })).toContainText('Not suggested'); await fits(page, 'search');
    await press(page, 'Close'); await press(page, 'Back'); await press(page, 'Build workout');
    await expect(list.getByRole('button', { name: /^Dip/ })).toBeVisible();
    await expect(list.getByRole('button', { name: /^(Skull crusher|Overhead triceps extension)/ })).toHaveCount(0);
    await press(page, 'Back'); await press(page, 'Back'); await press(page, 'Back to Home');
    await press(page, 'Settings'); await press(page, 'You and your plan'); await fits(page, 'details'); await press(page, /^Not suggested/);
    await expect(page.getByRole('dialog', { name: 'Not suggested' })).toBeVisible(); await fits(page, 'settings');
    await press(page, 'Suggest Skull crusher again'); await press(page, 'Suggest Overhead triceps extension again'); await fits(page, 'settings-empty');
    await press(page, 'Close'); await expect(page.getByRole('button', { name: /^Not suggested/ })).toContainText('Nothing');
  });
}
