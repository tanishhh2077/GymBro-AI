import process from 'node:process';
import { test, expect } from './app';
import type { Page } from '@playwright/test';

const press = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' }).first().click();
/** Nothing sticks out sideways and every control is big enough for a thumb. */
async function fits(page: Page, where: string) {
  const problems = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('[data-screen="shape"] button, .lift-sheet button, .lift-foot p, .shape-changes')].flatMap(item => {
    const box = item.getBoundingClientRect(), name = item.getAttribute('aria-label') ?? item.textContent;
    return box.left < -1 || box.right > innerWidth + 1 || (item.matches('button') && (box.width < 43.5 || box.height < 43.5)) ? [`${name} is ${box.width}x${box.height} at ${box.left}`] : [];
  }));
  expect(problems, where).toEqual([]);
  const folder = process.env.SHOTS;
  if (folder) { await page.waitForTimeout(2500); await page.screenshot({ path: `${folder}/${page.viewportSize()!.width}-${where}.png` }); }
}
async function measure(page: Page, field: string, value: string) {
  await page.locator(`[data-field="${field}"]`).click();
  await page.getByRole('textbox').fill(value);
  const cut = await page.getByRole('textbox').evaluate(input => input.scrollWidth - input.clientWidth);
  expect(cut, `${field} is cut off`).toBeLessThanOrEqual(1);
  await fits(page, field); await press(page, 'Done');
}

for (const [width, height, size] of [[390, 844, ''], [320, 568, '125%']] as const) {
  test(`someone builds their body, saves it and looks back, ${width} by ${height} ${size}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    if (size) await page.addInitScript(value => document.addEventListener('DOMContentLoaded', () => { document.documentElement.style.fontSize = value; }), size);
    await page.goto('/');
    await press(page, 'Settings'); await press(page, /^Build your body/); await fits(page, 'note');
    await press(page, /18 or over/);
    await page.locator('[data-field="height"]').click(); await press(page, 'kg, cm'); await press(page, 'Done');
    await measure(page, 'height', '175'); await measure(page, 'weight', '88');
    // A tape that was not typed is estimated once the figure has its shape.
    await expect(page.locator('[data-field="chest"]')).toContainText(/\d+ cm/); await fits(page, 'built');
    await measure(page, 'waist', '92'); await press(page, 'Save this body');
    await expect(page.getByText('Saved.', { exact: true })).toBeVisible();
    await press(page, 'Standard figure'); await expect(page.getByText(/^This is the standard figure/)).toBeVisible(); await fits(page, 'standard');
    await press(page, 'My shape'); await press(page, 'How close is it?'); await page.getByRole('switch').click(); await fits(page, 'about');
    await expect(page.getByText('Add your neck first.')).toBeVisible();
    await page.keyboard.press('Escape');
    // An earlier day, logged by hand, gives Over time something to compare.
    await page.evaluate(async () => {
      const path = '/src/store/useWorkoutStore.ts', { workoutStore } = await import(/* @vite-ignore */ path), state = workoutStore.getState();
      const result = await state.addBodyEntry({ date: Date.now() - 60 * 86_400_000, weight: 96, unit: 'kg', measurements: { waist: 101 }, lengthUnit: 'cm' }, state.newId());
      if (!result.ok) throw new Error('The earlier day was not saved.');
    });
    await press(page, 'Over time'); await expect(page.getByRole('table')).toContainText('101 cm'); await fits(page, 'time');
    await page.getByRole('slider', { name: 'Date' }).press('Home'); await fits(page, 'time-first');
    await press(page, 'Back to your measurements'); await expect(page.locator('[data-field="waist"]')).toContainText('92 cm');
  });
}
