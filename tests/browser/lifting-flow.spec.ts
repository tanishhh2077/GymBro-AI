import { test, expect } from './app';
import type { Page } from '@playwright/test';

const press = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' }).first().click();
const names = (page: Page) => page.locator('.lift-exercise-name').allTextContents();
const saved = (page: Page) => page.evaluate(async () => {
  const path = '/src/store/workoutRepository.ts';
  const { createWorkoutRepository } = await import(path) as typeof import('../../src/store/workoutRepository');
  return (await createWorkoutRepository(indexedDB).load());
});
async function seed(page: Page) {
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Lift', exact: true })).toBeEnabled();
  await page.evaluate(async () => {
    const path = '/src/store/workoutRepository.ts';
    const { createWorkoutRepository } = await import(path) as typeof import('../../src/store/workoutRepository');
    const repository = createWorkoutRepository(indexedDB), current = await repository.load(), end = Date.now() - 5 * 86_400_000;
    const exercise = (id: string, name: string, weight: number, targetSets: number) => ({ id, name, targetSets, targetReps: 5,
      sets: Array.from({ length: targetSets }, (_, i) => ({ id: `${id}-${i}`, reps: 5, weight })) });
    await repository.save(current.revision, { ...current, history: [{ id: 'legs', name: 'Synthetic leg day', unit: 'kg', startedAt: end - 3_600_000, finishedAt: end,
      exercises: [exercise('squat', 'Back squat', 102.5, 2), exercise('press', 'Leg press', 160, 1), exercise('curl', 'Lying leg curl', 45, 1), exercise('calf', 'Standing calf raise', 60, 1)] }] });
  });
  await page.reload();
  await press(page, 'Lift');
}
/** Nothing sticks out sideways, and every control is big enough for a thumb. */
async function fits(page: Page, where: string) {
  const problems = await page.evaluate(() => {
    const found: string[] = [];
    if (document.documentElement.scrollWidth > innerWidth) found.push('the page scrolls sideways');
    for (const item of document.querySelectorAll<HTMLElement>('.lift-screen button, .lift-sheet button, .lift-screen h1, .lift-screen p, .lift-screen dd')) {
      const box = item.getBoundingClientRect(), name = item.getAttribute('aria-label') ?? item.textContent;
      if (!box.width || item.classList.contains('sr-only')) continue;
      if (box.left < -1 || box.right > innerWidth + 1) found.push(`${name} is cut off`);
      if (item.tagName === 'BUTTON' && (box.width < 43.5 || box.height < 43.5)) found.push(`${name} is ${box.width}x${box.height}`);
    }
    return found;
  });
  expect(problems, where).toEqual([]);
}

for (const [width, height, size] of [[390, 844, ''], [320, 568, '125%'], [844, 390, '']] as const) {
  test(`one workout from Lift to Finish fits ${width} by ${height} ${size}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    if (size) await page.addInitScript(value => document.addEventListener('DOMContentLoaded', () => { document.documentElement.style.fontSize = value; }), size);
    await seed(page); await fits(page, 'choose');
    await press(page, /^Start new/); await press(page, 'Chest'); await fits(page, 'pick');
    await press(page, 'Build workout'); await fits(page, 'built list'); await press(page, 'Back'); await press(page, 'Back');
    await press(page, /^Synthetic leg day/); await fits(page, 'list');
    await press(page, /^Back squat/); await fits(page, 'plan sheet'); await press(page, 'Close');
    await press(page, 'Start workout'); await fits(page, 'set');
    await press(page, /^Weight, 102.5 kg/); await press(page, 'More weight'); await fits(page, 'adjusting');
    await press(page, 'More'); await fits(page, 'more'); await press(page, 'Close');
    await press(page, 'Done'); await expect(page.getByRole('timer')).toBeVisible(); await fits(page, 'rest');
    await press(page, 'All exercises'); await fits(page, 'list during the workout');
    await press(page, 'Finish'); await fits(page, 'summary');
    await press(page, 'Finish');
    await expect(page.getByRole('status').filter({ hasText: 'Workout saved.' })).toBeVisible();
    const data = await saved(page);
    expect(data.active).toBeNull();
    expect(data.history.find(workout => workout.id !== 'legs')!.exercises).toMatchObject([{ name: 'Back squat', sets: [{ reps: 5, weight: 105 }] }]);
  });
}

test('drags an exercise before and during a workout, and keeps the order after a reload', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await seed(page); await press(page, /^Synthetic leg day/);
  const drag = async (name: string, rows: number) => {
    const grip = page.getByRole('button', { name: `Move ${name}`, exact: true }), box = (await grip.boundingBox())!;
    const row = (await page.locator('[data-block]').first().boundingBox())!.height, x = box.x + box.width / 2, y = box.y + box.height / 2;
    await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x, y + rows * row, { steps: 8 }); await page.mouse.up();
  };
  await drag('Back squat', 2);
  expect(await names(page)).toEqual(['Leg press', 'Lying leg curl', 'Back squat', 'Standing calf raise']);
  await press(page, 'Start workout'); await press(page, 'All exercises');
  await drag('Standing calf raise', -3);
  await expect.poll(() => names(page)).toEqual(['Standing calf raise', 'Leg press', 'Lying leg curl', 'Back squat']);
  await page.reload();
  await expect(page.getByRole('heading', { level: 1, name: 'Synthetic leg day' })).toBeVisible();
  expect(await names(page)).toEqual(['Standing calf raise', 'Leg press', 'Lying leg curl', 'Back squat']);
});

test('alternates a superset, and reopens on the set that is next', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await seed(page); await press(page, /^Synthetic leg day/); await press(page, 'Start workout');
  await press(page, 'More');
  await page.getByRole('switch', { name: 'Superset with Leg press' }).click(); await press(page, 'Close');
  await press(page, 'Done');
  await expect(page.getByRole('heading', { level: 1, name: 'Leg press' })).toBeVisible();
  await press(page, 'Done');
  await expect(page.getByRole('timer')).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', { level: 1, name: 'Back squat' })).toBeVisible();
  await expect(page.getByText('Set 2 of 2')).toBeVisible();
  const { active } = await saved(page);
  expect(active!.exercises[0].superset).toBeTruthy(); expect(active!.exercises[1].superset).toBe(active!.exercises[0].superset);
});

test('two fast taps on Done save one set', async ({ page }) => {
  await seed(page); await press(page, /^Synthetic leg day/); await press(page, 'Start workout');
  await page.getByRole('button', { name: 'Done', exact: true }).evaluate((button: HTMLElement) => { button.click(); button.click(); });
  await expect(page.getByRole('timer')).toBeVisible();
  expect((await saved(page)).active!.exercises[0].sets).toHaveLength(1);
});
