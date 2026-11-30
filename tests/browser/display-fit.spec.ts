import type { Page } from '@playwright/test';
import type { WorkoutData } from '../../src/types/workout';
import { test, expect } from './app';

// Synthetic records only. Larger text on a 360 px phone is the tightest layout.
function data(): WorkoutData {
  return { version: 2, revision: 0, active: null,
    history: [1, 2].map(n => ({ id: `w${n}`, name: `Synthetic ${n}`, unit: 'kg' as const, startedAt: n * 86_400_000, finishedAt: n * 86_400_000 + 3_600_000,
      exercises: [{ id: `w${n}e`, name: 'Bench press', sets: [{ id: `w${n}s`, reps: 12, weight: 142.5 + n }] }] })) };
}
async function seed(page: Page) {
  await page.goto('/');
  await page.evaluate(async incoming => {
    const path = '/src/store/workoutRepository.ts';
    const { createWorkoutRepository } = await import(path) as typeof import('../../src/store/workoutRepository');
    const repository = createWorkoutRepository(indexedDB);
    const current = await repository.load();
    await repository.save(current.revision, { ...incoming, revision: current.revision });
  }, data());
  await page.reload();
  await expect(page.getByText('Logged sets are saved on this device')).toBeVisible();
}

test.use({ viewport: { width: 360, height: 740 } });
test.beforeEach(async ({ context }) => {
  await context.addInitScript(() => {
    window.localStorage.setItem('gymbro-ai:text-size-v1', 'larger');
    window.localStorage.setItem('gymbro-ai:appearance', 'light');
  });
});

test('progress tables fit a 360 px phone at Larger text without sideways scrolling', async ({ page }) => {
  await seed(page);
  await page.getByRole('button', { name: 'Progress', exact: true }).click();
  const tables = page.locator('main table');
  await expect(tables.first()).toBeVisible();
  const overflow = await tables.evaluateAll(list => list.map(table => ({
    label: table.getAttribute('aria-label'), extra: table.parentElement!.scrollWidth - table.parentElement!.clientWidth })));
  expect(overflow.length).toBeGreaterThan(1);
  expect(overflow.filter(table => table.extra > 0)).toEqual([]);
});

test('the exercise name example fits its field at Larger text', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Workout', exact: true }).click();
  await page.getByRole('button', { name: 'Start workout', exact: true }).click();
  await page.getByRole('button', { name: 'Start workout' }).last().click();
  const field = page.getByPlaceholder(/^e\.g\./).first();
  await expect(field).toBeVisible();
  const fit = await field.evaluate(input => {
    const element = input as HTMLInputElement, style = getComputedStyle(element);
    const context = document.createElement('canvas').getContext('2d')!;
    context.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
    return { need: context.measureText(element.placeholder).width,
      have: element.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight) };
  });
  expect(fit.need).toBeLessThanOrEqual(fit.have);
});
