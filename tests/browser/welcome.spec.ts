import { test, expect } from './app';
import type { Page } from '@playwright/test';

test.use({ opening: true });

const press = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' }).first().click();
const title = (page: Page, name: string | RegExp) => expect(page.getByRole('heading', { level: 1, name, exact: typeof name === 'string' })).toBeVisible({ timeout: 30_000 });
/** Nothing sticks out sideways, every control is big enough for a thumb, and the way on can be reached. */
async function fits(page: Page, where: string) {
  const problems = await page.evaluate(() => {
    const found: string[] = [];
    if (document.documentElement.scrollWidth > innerWidth) found.push('the page scrolls sideways');
    for (const item of document.querySelectorAll<HTMLElement>('.lift-screen button, .lift-screen input, .lift-screen h1, .lift-screen p')) {
      const box = item.getBoundingClientRect(), name = item.getAttribute('aria-label') ?? item.textContent;
      if (!box.width) continue;
      if (box.left < -1 || box.right > innerWidth + 1) found.push(`${name} is cut off`);
      if (item.matches('button, input') && (box.width < 43.5 || box.height < 43.5)) found.push(`${name} is ${box.width}x${box.height}`);
      if (item.matches('button') && item.scrollWidth > item.clientWidth + 1) found.push(`${name} does not fit its button`);
    }
    return found;
  });
  expect(problems, where).toEqual([]);
}
const saved = (page: Page) => page.evaluate(async () => {
  const path = '/src/store/workoutRepository.ts';
  const { createWorkoutRepository } = await import(path) as typeof import('../../src/store/workoutRepository');
  return createWorkoutRepository(indexedDB).load();
});

for (const [width, height, size] of [[390, 844, ''], [320, 568, '125%'], [844, 390, '']] as const) {
  test(`the opening and setup lead to Lift and fit ${width} by ${height} ${size}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    if (size) await page.addInitScript(value => document.addEventListener('DOMContentLoaded', () => { document.documentElement.style.fontSize = value; }), size);
    await page.goto('/');
    await title(page, 'What’s your goal?'); await fits(page, 'goal'); await press(page, 'Build muscle');
    await title(page, /^How many days/); await fits(page, 'days'); await press(page, '3 days');
    await title(page, 'How do you split them?'); await fits(page, 'split'); await press(page, /^Build my own/);
    await title(page, 'Tap your muscles'); await press(page, 'Chest'); await fits(page, 'tap');
    await press(page, 'Choose or type'); await fits(page, 'choose');
    await page.getByLabel('Type a muscle or exercise').fill('sled push'); await press(page, /^Add “Sled push”/);
    await title(page, 'Which muscle is it for?'); await fits(page, 'which muscle'); await press(page, 'Legs');
    await press(page, 'Next day'); await press(page, 'Back'); await press(page, 'Back');
    await title(page, 'How do you split them?'); await press(page, /^Push, pull, legs/);
    await title(page, 'Anything we should work around?'); await fits(page, 'care'); await press(page, 'Shoulders'); await press(page, 'Continue');
    await title(page, 'How should Mitra talk?'); await fits(page, 'voice'); await press(page, /^Honest friend/);
    await title(page, 'About you'); await fits(page, 'about, metric or not'); await press(page, 'lb, ft'); await fits(page, 'about in pounds');
    await page.getByLabel('Name', { exact: true }).fill('Asha'); await press(page, 'kg, cm'); await press(page, 'Done');
    await title(page, 'Welcome, Asha'); await title(page, 'Home');
    expect(await saved(page)).toMatchObject({ training: { goal: 'muscle', daysPerWeek: 3, coachVoice: 'friend', plan: { name: 'Push, pull, legs' } }, about: { name: 'Asha', injuries: ['Shoulders'] } });

    await press(page, 'Lift'); await press(page, /^Push Day/);
    await expect(page.getByText('Goes easy on your shoulders')).toBeVisible(); await fits(page, 'the first workout');
    await expect(page.locator('.lift-exercise-name').filter({ hasText: /^Overhead press$/ })).toHaveCount(0);
    await press(page, 'Back'); await press(page, 'Back to Home');
    await press(page, 'Settings'); await press(page, 'You and your plan'); await title(page, 'You and your plan'); await fits(page, 'details');

    // Reloading the page is not opening the app, so nothing plays again.
    await page.reload(); await title(page, 'Home');
  });
}

test('later openings greet over the whole body, and a tap goes on', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => { for (const key of ['guest']) localStorage.setItem(`gymbro-setup-v1:${key}`, 'done'); });
  await page.goto('/');
  await expect(page.locator('[data-screen="hello"] h1')).not.toBeEmpty();
  await expect(page.locator('.lift-room canvas[data-ready]')).toBeAttached({ timeout: 30_000 });
  await expect(page.getByRole('button', { name: 'Settings', exact: true })).toBeHidden();
  await press(page, 'Continue');
  await title(page, 'Home');
});

test('a body that cannot be drawn holds nothing up', async ({ page }) => {
  await page.addInitScript(() => { Reflect.deleteProperty(window, 'WebGL2RenderingContext'); });
  await page.goto('/');
  await title(page, 'What’s your goal?');
});

test('the rings on the body pick what to work around', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await title(page, 'What’s your goal?'); await press(page, 'Skip'); await title(page, /^How many days/); await press(page, 'Skip');
  await title(page, 'Anything we should work around?');
  // The figure stands in the middle of its space; its knees are a little below halfway to the floor.
  const knees = page.getByRole('button', { name: 'Knees', exact: true }), slot = (await page.locator('.lift-slot').boundingBox())!;
  await expect(async () => {
    for (let y = .62; y < .82; y += .04) for (const x of [-.06, .06]) {
      if (await knees.getAttribute('aria-pressed') === 'true') return;
      await page.mouse.click(slot.x + slot.width * (.5 + x), slot.y + slot.height * y);
    }
    await expect(knees).toHaveAttribute('aria-pressed', 'true', { timeout: 200 });
  }).toPass({ timeout: 15_000 });
});
