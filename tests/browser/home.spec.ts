import type { Page } from '@playwright/test';
import { test, expect } from './app';

/** Two leg days and a push day, so the plan by turns is Leg Day and Legs has a line to draw. */
async function seed(page: Page) {
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Lift', exact: true })).toBeEnabled();
  await page.evaluate(async () => {
    const path = '/src/store/workoutRepository.ts', core = '/src/core/workouts.ts';
    const { createWorkoutRepository } = await import(path) as typeof import('../../src/store/workoutRepository');
    const { emptyWorkoutData } = await import(core) as typeof import('../../src/core/workouts');
    const day = (id: string, name: string, ago: number, exercise: string, weight: number) => {
      const finishedAt = Date.now() - ago * 86_400_000;
      return { id, name, unit: 'kg' as const, startedAt: finishedAt - 1000, finishedAt,
        exercises: [{ id: `${id}-e`, name: exercise, targetSets: 1, targetReps: 5, sets: [{ id: `${id}-s`, reps: 5, weight }] }] };
    };
    const repository = createWorkoutRepository(indexedDB), current = await repository.load();
    await repository.save(current.revision, { ...emptyWorkoutData(), revision: current.revision,
      history: [day('push', 'Push Day', 1, 'Bench press', 70), day('legs', 'Leg Day', 3, 'Back squat', 100), day('legs-before', 'Leg Day', 10, 'Back squat', 90)] });
  });
  await page.reload();
  await expect(page.getByRole('button', { name: 'Lift', exact: true })).toBeEnabled();
}
const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: true });
const wide = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);

for (const [width, height, size] of [[390, 844, 'default'], [320, 568, 'larger'], [844, 390, 'default']] as const) {
  test(`Home, a muscle and the next workout fit ${width} by ${height} with ${size} text`, async ({ page, context }) => {
    await context.addInitScript(text => window.localStorage.setItem('gymbro-ai:text-size-v1', text), size);
    await page.setViewportSize({ width, height });
    await seed(page);
    await expect(page.locator('.lift-room canvas[data-ready]')).toBeAttached({ timeout: 60_000 });
    // The names stand beside the body, at the height of the muscle they point to.
    const chest = button(page, 'Chest'), legs = button(page, 'Legs'), line = button(page, /Leg Day is next$/);
    await expect(legs).toBeVisible();
    const [high, low, foot] = await Promise.all([chest, legs, line].map(async item => (await item.boundingBox())!));
    expect(high.y + high.height).toBeLessThanOrEqual(low.y + 1); expect(low.y + low.height).toBeLessThanOrEqual(foot.y + 1);
    expect(await wide(page)).toBeLessThanOrEqual(0);

    await legs.click();
    const sheet = page.getByRole('dialog');
    await expect(sheet.getByRole('heading', { name: 'Legs', exact: true })).toBeFocused();
    await expect(sheet.getByRole('img', { name: 'Back squat, from 90 kg to 100 kg', exact: true })).toBeVisible();
    await sheet.getByRole('button', { name: 'Core', exact: true }).click();
    await expect(sheet.getByRole('heading', { name: 'Core', exact: true })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(sheet).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'Home', exact: true })).toBeFocused();

    await line.click();
    await expect(sheet.getByText('The one you did longest ago', { exact: true })).toBeVisible();
    const open = sheet.getByRole('button', { name: 'Open Leg Day', exact: true });
    await open.scrollIntoViewIfNeeded(); await expect(open).toBeInViewport({ ratio: 1 });
    await open.click();
    await expect(page.getByRole('heading', { name: 'Leg Day', exact: true })).toBeVisible();
    expect(await wide(page)).toBeLessThanOrEqual(0);
  });
}

test('a tap on the body opens the muscle under the finger, and the figure is not loaded again on the way to Lift', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await seed(page);
  const figure = page.locator('.lift-room canvas[data-ready]');
  await expect(figure).toBeAttached({ timeout: 60_000 });
  await expect(button(page, 'Chest')).toBeVisible();
  await figure.evaluate(element => { (element as HTMLElement).dataset.first = 'yes'; });
  const dot = (await page.locator('[data-line="chest"]').boundingBox())!;
  await page.mouse.click(dot.x, dot.y);
  await expect(page.getByRole('dialog').getByRole('heading', { name: 'Chest', exact: true })).toBeVisible();
  await page.keyboard.press('Escape');
  await button(page, 'Lift').click();
  await expect(button(page, 'Back to Home')).toBeVisible();
  await expect(page.locator('.lift-room canvas[data-first]')).toHaveCount(1);
});
