import { test, expect, setRestControlsOpen } from './app';

test('a long session keeps next-set entry, finish and the rest clock within reach', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Start workout', exact: true })).toBeEnabled();
  await page.evaluate(async () => {
    const path = '/src/store/useWorkoutStore.ts';
    const { workoutStore } = await import(path) as typeof import('../../src/store/useWorkoutStore');
    const action = () => workoutStore.getState();
    await action().startWorkout('Previous upper', 'kg');
    await action().addExercise('Bench press');
    const previous = action().data.active!.exercises[0].id;
    for (let i = 0; i < 5; i++) await action().addSet(previous, 8, 60);
    await action().finishWorkout();
    await action().startWorkout('Upper body', 'kg');
    for (const name of ['Bench press', 'Row', 'Squat', 'Curl', 'Calf raise', 'Shoulder press']) {
      await action().addExercise(name);
      const exercise = action().data.active!.exercises.at(-1)!.id;
      for (let i = 0; i < 5; i++) await action().addSet(exercise, 8, 60);
    }
  });
  await page.getByRole('button', { name: 'Resume workout', exact: true }).click();
  await page.evaluate(() => window.scrollTo(0, 0));
  const entry = page.getByRole('form', { name: 'Log a set for Bench press', exact: true });
  const timer = page.getByLabel('Rest time remaining', { exact: true });
  const finish = page.getByRole('button', { name: 'Finish workout', exact: true });
  console.info('Synthetic long-session reach', {
    entryY: (await entry.boundingBox())?.y,
    timerY: (await timer.boundingBox())?.y,
    finishY: (await finish.boundingBox())?.y,
    pageHeight: await page.evaluate(() => document.documentElement.scrollHeight),
  });
  await expect(entry.getByLabel('Reps', { exact: true })).toBeInViewport({ ratio: 1 });
  await expect(finish).toBeInViewport({ ratio: 1 });
  await expect(timer).toBeInViewport({ ratio: 1 });
  await entry.getByLabel('Reps', { exact: true }).fill('9');
  await entry.getByLabel('Weight (kg)', { exact: true }).fill('65');
  await entry.getByRole('button', { name: 'Log set', exact: true }).click();
  await expect(entry.getByRole('status')).toContainText('9 reps');
  await expect(entry.getByRole('status')).toContainText('65 kg');
  await expect(entry.getByLabel('Reps', { exact: true })).not.toBeFocused();
});

test('large text on a narrow phone keeps logging and expanded timer controls usable', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto('/');
  await page.evaluate(() => { document.documentElement.dataset.textSize = 'larger'; });
  await page.getByRole('button', { name: 'Start workout', exact: true }).click();
  await page.getByRole('button', { name: 'Start workout', exact: true }).click();
  await page.getByLabel('Exercise name', { exact: true }).fill('Dumbbell shoulder press');
  await page.getByRole('button', { name: 'Add exercise', exact: true }).click();
  await page.getByLabel('Exercise name', { exact: true }).fill('Seated cable row');
  await page.getByRole('button', { name: 'Add exercise', exact: true }).click();
  const entry = page.getByRole('form', { name: 'Log a set for Dumbbell shoulder press', exact: true });
  await entry.getByLabel('Reps', { exact: true }).fill('8');
  await entry.getByLabel('Weight (lb)', { exact: true }).fill('25');
  await entry.getByRole('button', { name: 'Log set', exact: true }).click();
  for (let i = 0; i < 4; i++) await entry.getByRole('button', { name: 'Repeat last set for Dumbbell shoulder press', exact: true }).click();
  await expect(entry.getByRole('status')).toContainText('8 reps at 25 lb');
  await expect(entry.getByLabel('Reps', { exact: true })).not.toBeFocused();
  await setRestControlsOpen(page, true);
  await page.getByLabel('Rest duration', { exact: true }).selectOption('30');
  await setRestControlsOpen(page, false);
  await page.getByRole('button', { name: 'Start rest timer', exact: true }).click();
  await page.getByRole('button', { name: 'History', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Pause timer', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Workout', exact: true }).click();
  await page.getByRole('button', { name: 'Resume workout', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Pause timer', exact: true })).toBeInViewport({ ratio: 1 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
