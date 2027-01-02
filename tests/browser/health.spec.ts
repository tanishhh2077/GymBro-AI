import type { Page } from '@playwright/test';
import { test, expect } from './app';
import { withHealth } from './healthSample';

const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: true });
const wide = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);

for (const [width, height, size] of [[390, 844, 'default'], [320, 568, 'larger'], [844, 390, 'default']] as const) {
  test(`sleep, the heart and Apple Health fit ${width} by ${height} with ${size} text`, async ({ page, context }) => {
    await context.addInitScript(text => window.localStorage.setItem('gymbro-ai:text-size-v1', text), size);
    await page.setViewportSize({ width, height });
    await withHealth(page); await page.goto('/');
    await expect(page.locator('.lift-room canvas[data-ready]')).toBeAttached({ timeout: 60_000 });
    const sleep = button(page, /^Sleep/), heart = button(page, /^Heart/);
    await expect(sleep).toBeVisible();
    // Two names so close together must still be two places to touch.
    const [high, low] = [(await sleep.boundingBox())!, (await heart.boundingBox())!];
    expect(high.y + high.height).toBeLessThanOrEqual(low.y + 1); expect(Math.min(high.height, low.height)).toBeGreaterThanOrEqual(44);

    await sleep.click();
    const sheet = page.getByRole('dialog');
    // Today comes first: the debt, the day's line and the workout that is next. The body's light follows the line.
    const line = sheet.getByRole('slider', { name: 'Energy today' }), light = () => page.locator('.lift-room canvas').first().evaluate(canvas => Number(/[\d.]+/.exec((canvas as HTMLElement).style.filter)?.[0]));
    await expect(sheet.getByText(/^of sleep debt, from 13 of the last 14 nights$/)).toBeVisible();
    await line.focus(); await page.keyboard.press('Home'); const dark = await light();
    await page.keyboard.press('End'); for (let i = 0; i < 2; i++) await page.keyboard.press('PageDown');
    await expect(line).toHaveAttribute('aria-valuetext', /second peak$/); expect(await light()).toBeGreaterThan(dark + .2);
    expect(await sheet.evaluate(element => element.scrollWidth - element.clientWidth)).toBeLessThanOrEqual(0);
    await sheet.getByRole('button', { name: 'More sleep', exact: true }).click(); await expect(sheet.getByRole('group', { name: 'Sleep you need' })).toContainText('8 h 15');
    await sheet.getByRole('button', { name: 'Nights', exact: true }).click();
    const slept = sheet.locator('.health-slept b');
    await expect(slept).toHaveText('6 h 25 min');
    // The night with no record is a gap, and another night can be read from the chart.
    const chart = sheet.getByRole('img', { name: /^Sleep over 14 nights/ });
    await expect(chart.locator('rect')).toHaveCount(13);
    await chart.focus(); await page.keyboard.press('ArrowLeft');
    await expect(slept).not.toHaveText('6 h 25 min');
    await button(page, 'Heart').click();
    await expect(sheet.getByRole('img', { name: /^Resting heart rate, from/ })).toBeVisible();
    await sheet.getByRole('button', { name: 'Fitness', exact: true }).click();
    await expect(sheet.getByRole('img', { name: /^Cardio fitness, from/ })).toBeVisible();
    expect(await wide(page)).toBeLessThanOrEqual(0);
    await page.keyboard.press('Escape');
    await expect(sheet).toHaveCount(0);

    await button(page, 'Settings').click(); await button(page, 'Apple Health').click();
    await expect(page.getByRole('heading', { name: 'Apple Health', exact: true })).toBeFocused();
    await expect(page.getByText('148 g', { exact: true })).toBeAttached();
    expect(await wide(page)).toBeLessThanOrEqual(0);
    await button(page, 'Stop using Apple Health').click();
    await expect(button(page, 'Connect Apple Health')).toBeVisible();
    await button(page, 'Back to Home').click();
    await expect(button(page, 'Legs')).toBeVisible();
    await expect(button(page, /^Heart/)).toHaveCount(0);
  });
}

test('a tap on the heart opens it, and a tap beside it still opens the chest', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await withHealth(page); await page.goto('/');
  await expect(page.locator('.lift-room canvas[data-ready]')).toBeAttached({ timeout: 60_000 });
  await expect(button(page, 'Chest')).toBeVisible();
  const line = (await page.locator('[data-line="heart"]').boundingBox())!, chest = (await page.locator('[data-line="chest"]').boundingBox())!;
  await page.mouse.click(line.x + line.width, line.y);
  await expect(page.getByRole('dialog').getByRole('heading', { name: 'Heart', exact: true })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(button(page, 'Chest')).toBeVisible();
  await page.mouse.click(chest.x, chest.y);
  await expect(page.getByRole('dialog').getByRole('heading', { name: 'Chest', exact: true })).toBeVisible();
});

test('a copy installed without the Health permission says so', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await withHealth(page, { on: false, refused: 'NOT_SIGNED' }); await page.goto('/');
  await button(page, 'Settings').click(); await button(page, 'Apple Health').click();
  await button(page, 'Connect Apple Health').click();
  await expect(page.getByText(/installed without that permission/)).toBeVisible();
});
