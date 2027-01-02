import { test, expect } from './app';
import { seedYear } from './yearSample';

for (const [width, height, figure] of [[1440, 900, 'man'], [1024, 600, 'woman']] as const) {
  test(`the laptop Home fits ${width} by ${height}, and the slider moves the body and the charts`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto('/');
    await expect(page.locator('.desk')).toBeVisible();
    await seedYear(page, { figure });
    await expect(page.locator('.lift-room canvas[data-ready]')).toBeAttached({ timeout: 60_000 });
    const legs = page.getByRole('button', { name: /^Legs/ }), slider = page.getByRole('slider', { name: 'Week' });
    await expect(legs).toContainText('100 kg');
    expect(await page.evaluate(() => [document.documentElement.scrollWidth - innerWidth, document.documentElement.scrollHeight - innerHeight])).toEqual([0, 0]);

    // A press on the bars lands on the bar under the pointer.
    const bar = page.locator('.desk-bars i').nth(10), box = (await bar.boundingBox())!, track = (await page.locator('.desk-track').boundingBox())!;
    await page.mouse.click(box.x + box.width / 2, track.y + 10);
    await expect(slider).toHaveValue('10');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(/^Week of /);
    await expect(legs).not.toContainText('100 kg');
    await slider.press('ArrowRight'); await expect(slider).toHaveValue('11');
    await page.getByRole('button', { name: 'Play through the weeks' }).click();
    await expect.poll(async () => Number(await slider.inputValue())).toBeGreaterThan(13);
    await page.getByRole('button', { name: 'Pause' }).click();

    await legs.click();
    await expect(page.getByRole('heading', { name: 'Legs', exact: true })).toBeFocused();
    await expect(page.getByRole('img', { name: /^Back squat, from / })).toBeVisible();
    await page.keyboard.press('Escape');

    // A past week is for looking back, so what is next shows only on this week.
    await expect(page.getByRole('button', { name: 'Meet the future you', exact: true })).toHaveCount(0);
    await slider.press('End');
    await page.getByRole('button', { name: 'Meet the future you', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Meet the future you', exact: true })).toBeFocused();
    await page.getByRole('button', { name: 'Back to Home', exact: true }).click();
    await expect(page.locator('.desk')).toBeVisible();

    // Settle first: the figure glides back from the close view of the legs. The name follows a drawn frame or two,
    // which can take over a second on a slow machine, and moving again sooner would start it over.
    const slot = (await page.locator('.desk-body .lift-slot').boundingBox())!;
    await expect(async () => {
      await page.mouse.move(slot.x + 5, slot.y + 5); await page.mouse.move(slot.x + slot.width * .5, slot.y + slot.height * .28, { steps: 2 });
      await expect(page.locator('.desk-tag')).toContainText(/^(Chest|Core)/, { timeout: 5_000 });
    }).toPass({ timeout: 30_000 });
    await page.mouse.down(); await page.mouse.up();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(/^(Chest|Core)$/);
  });
}

test('a narrower window shows the phone’s Home', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/');
  await expect(page.locator('.desk')).toBeVisible();
  await page.setViewportSize({ width: 800, height: 800 });
  await expect(page.locator('.home-screen')).toBeVisible();
  await expect(page.locator('.desk')).toHaveCount(0);
});

test('the laptop pages keep a list beside what was chosen, and the top line on every one', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/');
  await expect(page.locator('.desk')).toBeVisible();
  await seedYear(page);
  const nav = page.getByRole('navigation', { name: 'Main navigation' }), go = (name: string) => nav.getByRole('button', { name, exact: true }).click();
  const sideways = () => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);

  await go('History');
  const workout = page.getByRole('region', { name: 'Chosen workout' }), rows = page.locator('[data-workout-id]');
  await rows.nth(2).click();
  await expect(workout.getByRole('heading', { level: 2 })).toHaveText(await rows.nth(2).locator('span').first().innerText());
  // Beside each other, both in view.
  const list = (await page.getByRole('region', { name: 'Your workouts' }).boundingBox())!, beside = (await workout.boundingBox())!;
  expect(beside.x).toBeGreaterThanOrEqual(list.x + list.width); expect(Math.abs(beside.y - list.y)).toBeLessThan(8);
  expect(await sideways()).toBe(0);

  await go('Progress');
  const exercise = page.getByRole('region', { name: 'Chosen exercise' }), chart = exercise.getByRole('img', { name: /^Heaviest logged load/ });
  await expect(exercise.getByRole('heading', { name: 'Back squat (kg)' })).toBeVisible();
  await chart.scrollIntoViewIfNeeded(); await chart.hover();
  await expect(exercise.locator('.chart-pointed')).toHaveText(/^\d+(\.\d+)? kg × 5 /);
  expect(await sideways()).toBe(0);
  // A record opens its workout with the row marked, however far down the list it is.
  await exercise.getByRole('button', { name: /^View workout Leg Day/ }).last().click();
  await expect(page.locator('[data-workout-id][aria-current="true"]')).toBeInViewport();

  await go('Check form');
  await expect(page.getByRole('heading', { name: 'Check your form' })).toBeVisible();
  const guide = (await page.locator('.page-guide').boundingBox())!, choose = (await page.getByRole('button', { name: 'Choose video' }).boundingBox())!;
  expect(guide.x).toBeGreaterThan(choose.x + choose.width); expect(await sideways()).toBe(0);
});
