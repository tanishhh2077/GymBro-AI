import { test, expect } from './app';

test('exercise detail navigation honors unsaved goal drafts at phone width', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Start workout', exact: true })).toBeEnabled();
  await page.evaluate(async () => {
    const path = '/src/store/useWorkoutStore.ts';
    const { workoutStore } = await import(path) as typeof import('../../src/store/useWorkoutStore');
    const state = workoutStore.getState();
    const result = await state.restoreBackup({ format: 'gymbro-ai-workout-backup', version: 1,
      exportedAt: Date.now(), data: { version: 6, revision: 0, active: null, history: [
        { id: 'synthetic-progress', name: 'Synthetic progress', unit: 'kg', startedAt: 1000, finishedAt: 2000,
          exercises: [{ id: 'synthetic-bench', name: 'Bench press', sets: [{ id: 'synthetic-set', reps: 5, weight: 60 }] }] },
      ] } }, state.data.revision);
    if (!result.ok) throw new Error(result.message);
  });
  await page.getByRole('button', { name: 'View progress', exact: true }).click();
  await page.getByRole('button', { name: 'Add goal', exact: true }).click();
  const form = page.getByRole('form', { name: 'Save goal' });
  await form.getByLabel('Exercise name', { exact: true }).fill('Unsaved general goal');
  await form.getByLabel('Goal reps', { exact: true }).fill('7');
  const detail = page.getByRole('button', { name: 'Open details for Bench press (kg)', exact: true });
  page.once('dialog', dialog => {
    expect(dialog.message()).toBe('Discard unsaved changes?');
    return dialog.dismiss();
  });
  await detail.click();
  await expect(page.getByRole('heading', { name: 'Progress', exact: true })).toBeVisible();
  await expect(form.getByLabel('Exercise name', { exact: true })).toHaveValue('Unsaved general goal');
  await expect(form.getByLabel('Goal reps', { exact: true })).toHaveValue('7');
  page.once('dialog', dialog => dialog.accept());
  await detail.click();
  await expect(page.getByRole('heading', { name: 'Bench press (kg)', exact: true })).toBeVisible();
  await expect(form).toHaveCount(0);

  await page.getByRole('button', { name: 'Add goal', exact: true }).click();
  await form.getByLabel('Goal weight (kg)', { exact: true }).fill('80');
  await form.getByLabel('Goal reps', { exact: true }).fill('8');
  page.once('dialog', dialog => dialog.dismiss());
  await page.getByRole('button', { name: 'Back to Progress', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Bench press (kg)', exact: true })).toBeVisible();
  await expect(form.getByLabel('Goal weight (kg)', { exact: true })).toHaveValue('80');
  await expect(form.getByLabel('Goal reps', { exact: true })).toHaveValue('8');
  await form.getByRole('button', { name: 'Save goal', exact: true }).click();
  await expect(form).toHaveCount(0);
  await page.getByRole('button', { name: 'Back to Progress', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Progress', exact: true })).toBeVisible();
  await expect(detail).toBeFocused();
  await page.reload();
  await page.getByRole('button', { name: 'View progress', exact: true }).click();
  await expect(page.getByRole('article', { name: 'Goal for Bench press (kg)', exact: true })).toContainText('80 kg');
  await expect(page.getByRole('article')).toHaveCount(1);
});

test('goal Cancel preserves declined drafts and discards only after confirmation at phone width', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.getByRole('button', { name: 'View progress', exact: true }).click();
  await page.getByRole('button', { name: 'Add goal', exact: true }).click();
  const form = page.getByRole('form', { name: 'Save goal' });
  await form.getByLabel('Exercise name', { exact: true }).fill('Bench press');
  await form.getByLabel('Goal weight (lb)', { exact: true }).fill('225');
  await form.getByLabel('Goal reps', { exact: true }).fill('5');
  page.once('dialog', dialog => {
    expect(dialog.message()).toBe('Discard unsaved changes?');
    return dialog.dismiss();
  });
  await form.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(form).toBeVisible();
  await expect(form.getByLabel('Exercise name', { exact: true })).toHaveValue('Bench press');
  await expect(form.getByLabel('Goal weight (lb)', { exact: true })).toHaveValue('225');
  await expect(form.getByLabel('Goal reps', { exact: true })).toHaveValue('5');
  await form.getByRole('button', { name: 'Save goal', exact: true }).click();
  const card = page.getByRole('article', { name: 'Goal for Bench press (lb)', exact: true });
  await expect(card).toContainText('225 lb');

  await page.getByRole('button', { name: 'Edit goal for Bench press (lb)', exact: true }).click();
  await form.getByLabel('Goal weight (lb)', { exact: true }).fill('250');
  page.once('dialog', dialog => dialog.dismiss());
  await form.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(form.getByLabel('Goal weight (lb)', { exact: true })).toHaveValue('250');
  await expect(card).toContainText('225 lb');
  page.once('dialog', dialog => dialog.accept());
  await form.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(form).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Add goal', exact: true })).toBeFocused();

  await page.getByRole('button', { name: 'Edit goal for Bench press (lb)', exact: true }).click();
  await form.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(form).toHaveCount(0);
  await page.reload();
  await page.getByRole('button', { name: 'View progress', exact: true }).click();
  await expect(card).toContainText('225 lb');
  await expect(card).not.toContainText('250 lb');
});

// Requires App to pass its workout store to WorkoutProgress (store={workouts}); synthetic logs only.
test('adds, edits and deletes a goal derived from a logged regular set', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Start workout', exact: true }).click();
  await page.getByLabel('Workout name', { exact: true }).fill('Synthetic goal day');
  await page.getByLabel('Weight unit', { exact: true }).selectOption('lb');
  await page.getByRole('button', { name: 'Start workout', exact: true }).click();
  await page.getByLabel('Exercise name', { exact: true }).fill('Bench press');
  await page.getByRole('button', { name: 'Add exercise', exact: true }).click();
  const exercise = page.getByRole('region', { name: 'Bench press', exact: true });
  await exercise.getByLabel('Reps', { exact: true }).fill('5');
  await exercise.getByLabel('Weight (lb)', { exact: true }).fill('205');
  await exercise.getByRole('button', { name: 'Log set', exact: true }).click();
  await page.getByRole('button', { name: 'Finish workout', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Workout saved.' })).toBeVisible();
  await page.getByRole('button', { name: 'Back to Home', exact: true }).click();
  await page.getByRole('button', { name: 'View progress', exact: true }).click();

  await expect(page.getByText('Goal progress comes only from regular sets you logged in completed workouts.')).toBeVisible();
  await page.getByRole('button', { name: 'Add goal', exact: true }).click();
  const form = page.getByRole('form', { name: 'Save goal' });
  await form.getByLabel('Exercise name', { exact: true }).fill('Bench press');
  await form.getByLabel('Weight unit', { exact: true }).selectOption('lb');
  await form.getByLabel('Goal weight (lb)', { exact: true }).fill('225');
  await form.getByLabel('Goal reps', { exact: true }).fill('5');
  await form.getByRole('button', { name: 'Save goal', exact: true }).click();
  const card = page.getByRole('article', { name: 'Goal for Bench press (lb)', exact: true });
  await expect(card).toContainText('Best so far: 5 reps × 205 lb');
  await expect(card).toContainText('20 lb to go');

  await page.reload();
  await page.getByRole('button', { name: 'View progress', exact: true }).click();
  await page.getByRole('button', { name: 'Edit goal for Bench press (lb)', exact: true }).click();
  await page.getByRole('form', { name: 'Save goal' }).getByLabel('Goal weight (lb)', { exact: true }).fill('200');
  await page.getByRole('button', { name: 'Save goal', exact: true }).click();
  await expect(card).toContainText('Achieved: 5 reps × 205 lb');

  page.once('dialog', dialog => dialog.accept());
  await page.getByRole('button', { name: 'Delete goal for Bench press (lb)', exact: true }).click();
  await expect(page.getByText('No goals yet.', { exact: true })).toBeVisible();
});
