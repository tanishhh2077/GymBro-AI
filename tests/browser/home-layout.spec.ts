import { test, expect } from './app';

test('Home leads with logging on a phone and pairs it with video analysis on a laptop', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  const start = page.getByRole('button', { name: 'Start workout', exact: true });
  await expect(start).toBeEnabled();
  await page.evaluate(async () => {
    const path = '/src/store/useWorkoutStore.ts';
    const { workoutStore } = await import(path) as typeof import('../../src/store/useWorkoutStore');
    const action = () => workoutStore.getState();
    await action().startWorkout('Upper body', 'kg');
    await action().addExercise('Bench press');
    await action().addSet(action().data.active!.exercises[0].id, 8, 60);
    await action().finishWorkout();
  });
  const analyze = page.getByRole('button', { name: 'Analyze video', exact: true });
  const week = page.getByRole('region', { name: 'Last seven days', exact: true });
  await expect(page.getByRole('region', { name: 'Last workout', exact: true })).toBeVisible();
  await expect(analyze).toBeHidden();
  await expect(week).toBeHidden();
  expect((await start.boundingBox())!.width).toBeGreaterThan(350);

  // Just below and at the breakpoint.
  await page.setViewportSize({ width: 1023, height: 800 });
  await expect(analyze).toBeHidden();
  await page.setViewportSize({ width: 1024, height: 800 });
  await expect(analyze).toBeVisible();
  await expect(week).toBeVisible();
  const [left, right] = [(await start.boundingBox())!, (await analyze.boundingBox())!];
  expect(right.y).toBeCloseTo(left.y, 0);
  expect(right.width).toBeCloseTo(left.width, 0);
  expect(right.height).toBeCloseTo(left.height, 0);
  await analyze.click();
  await expect(page.getByRole('navigation', { name: 'Main navigation' }).getByRole('button', { name: 'Analyze', exact: true })).toHaveAttribute('aria-current', 'page');
});
