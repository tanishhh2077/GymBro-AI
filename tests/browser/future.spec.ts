import type { Page } from '@playwright/test';
import { test, expect } from './app';

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
/** Sixteen weeks of squats and bench presses on one or two days a week, with a plan for four. */
async function seed(page: Page) {
  await page.goto('/');
  await expect(button(page, 'Lift')).toBeEnabled();
  await page.evaluate(async () => {
    const path = '/src/store/workoutRepository.ts', core = '/src/core/workouts.ts';
    const { createWorkoutRepository } = await import(path) as typeof import('../../src/store/workoutRepository');
    const { emptyWorkoutData } = await import(core) as typeof import('../../src/core/workouts');
    const bumps = [0, 2.5, -2.5, 2.5, 0, 0, 2.5, -5, 2.5, 0, 2.5, 0, -2.5, 2.5, 0, 2.5];
    const day = (id: string, name: string, ago: number, exercise: string, weight: number, reps: number) => {
      const finishedAt = Date.now() - ago * 86_400_000;
      return { id, name, unit: 'kg' as const, startedAt: finishedAt - 1000, finishedAt, exercises: [{ id: `${id}-e`, name: exercise, sets: [{ id: `${id}-s`, reps, weight }] }] };
    };
    const history = bumps.flatMap((bump, i) => [day(`legs${i}`, 'Leg Day', (15 - i) * 7 + 2, 'Back squat', 90 + Math.round(i / 2) * 2.5 + bump, i % 4 === 3 ? 6 : 5),
      ...(i % 2 ? [day(`push${i}`, 'Push Day', (15 - i) * 7 + 4, 'Bench press', 65 + Math.round(i / 4) * 2.5, 5)] : [])]).reverse();
    const repository = createWorkoutRepository(indexedDB), current = await repository.load();
    await repository.save(current.revision, { ...emptyWorkoutData(), revision: current.revision, history, training: { daysPerWeek: 4 }, about: { birthYear: 1995, figure: 'woman', height: 165, lengthUnit: 'cm' },
      bodyLog: [0, 1, 2, 3].map(i => ({ id: `b${i}`, date: Date.now() - (22 - i * 7) * 86_400_000, weight: 80 - i * .3, unit: 'kg' as const })) });
  });
  await page.reload();
  await expect(button(page, 'Lift')).toBeEnabled();
}

for (const [width, height, size] of [[390, 844, 'default'], [320, 568, 'larger'], [844, 390, 'default']] as const) {
  test(`the future you fits ${width} by ${height} with ${size} text`, async ({ page, context }) => {
    await context.addInitScript(text => window.localStorage.setItem('gymbro-ai:text-size-v1', text), size);
    await page.setViewportSize({ width, height });
    await seed(page);
    await expect(page.locator('.lift-room canvas[data-ready]')).toBeAttached({ timeout: 60_000 });
    await button(page, 'Meet the future you').click();
    await expect(page.getByRole('heading', { name: 'Meet the future you', exact: true })).toBeFocused();
    await expect(page.getByRole('heading', { name: 'If you follow your plan', exact: true })).toBeVisible();
    // The fade behind the text is meant to reach past the sides; nothing a person reads may.
    expect(await page.locator('.future-screen').evaluate(screen => [...screen.querySelectorAll('h1, h2, p, button, li, svg')]
      .filter(item => !item.classList.contains('sr-only') && (item.getBoundingClientRect().right > innerWidth || item.scrollWidth > item.clientWidth + 1)).map(item => item.outerHTML.slice(0, 80)))).toEqual([]);
    await expect(page.getByText(/^Round the thigh, your body is likely up to [\d.]+\scm larger/)).toBeVisible({ timeout: 30_000 });
    const said = page.locator('.future-voice blockquote');
    await expect(said).toContainText('My back squat is probably'); await button(page, 'How sure are you?').click(); await expect(said).toContainText('an estimate, not a promise'); await button(page, 'How sure are you?').click();
    const larger = page.getByRole('switch', { name: /^Draw the difference \d times larger$/ }), note = page.getByText(/^Difference drawn \d times larger than the estimate$/);
    if (height > 480) { await expect(larger).not.toBeChecked(); await expect(note).toBeHidden(); await larger.click(); await expect(note).toBeVisible(); await larger.click(); }
    else await expect(larger).toBeHidden();
    await button(page, 'Three weeks off').click();
    await expect(page.getByText('Your body would look almost the same either way.')).toBeVisible({ timeout: 30_000 });
    await expect(page.getByRole('heading', { name: 'After three weeks off', exact: true })).toBeVisible();
    await expect(page.getByText(/^About the same as if nothing changes\. Stopping for good would probably cost you about [\d.]+ kg by then\.$/)).toBeVisible();
    await expect(page.getByText(/of your last 6 results landed inside the range\.$/)).toBeVisible();
    await button(page, 'Back squat, 5 reps').click();
    await page.getByRole('dialog').getByRole('button', { name: /^Bench press/ }).click();
    await expect(button(page, 'Bench press, 5 reps')).toBeFocused();
    await button(page, 'Back to Home').click();
    await expect(page.getByRole('heading', { name: 'Home', exact: true })).toBeFocused();
    await button(page, 'Meet the future you').click();
    await button(page, 'Use your own shape').click();
    await expect(page.getByRole('heading', { name: /^Build your body/ })).toBeFocused();
  });
}
