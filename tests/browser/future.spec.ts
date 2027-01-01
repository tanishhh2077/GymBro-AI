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
    await repository.save(current.revision, { ...emptyWorkoutData(), revision: current.revision, history, training: { daysPerWeek: 4 },
      bodyLog: [0, 1, 2, 3].map(i => ({ id: `b${i}`, date: Date.now() - (22 - i * 7) * 86_400_000, weight: 80 - i * .3, unit: 'kg' as const })) });
  });
  await page.reload();
  await expect(button(page, 'Lift')).toBeEnabled();
}

for (const [width, height, size] of [[390, 844, 'default'], [320, 568, 'larger'], [844, 390, 'default']] as const) {
  test(`the future you fits ${width} by ${height} with ${size} text`, async ({ page, context }, info) => {
    await context.addInitScript(text => window.localStorage.setItem('gymbro-ai:text-size-v1', text), size);
    await page.setViewportSize({ width, height });
    await seed(page);
    await expect(page.locator('.lift-room canvas[data-ready]')).toBeAttached({ timeout: 60_000 });
    await button(page, 'Meet the future you').click();
    await expect(page.getByRole('heading', { name: 'Meet the future you', exact: true })).toBeFocused();
    await expect(page.getByRole('heading', { name: 'If you follow your plan', exact: true })).toBeVisible();
    if (process.env.SHOTS) { for (const ms of [500, 700, 2500]) { await page.waitForTimeout(ms); await page.screenshot({ path: `${process.env.SHOTS}/${width}-${ms}.png` }); } }
    // The fade behind the text is meant to reach past the sides; nothing a person reads may.
    expect(await page.locator('.future-screen').evaluate(screen => [...screen.querySelectorAll('h1, h2, p, button, li, svg')]
      .filter(item => !item.classList.contains('sr-only') && (item.getBoundingClientRect().right > innerWidth || item.scrollWidth > item.clientWidth + 1)).map(item => item.outerHTML.slice(0, 80)))).toEqual([]);
    await button(page, 'Three weeks off').click();
    await expect(page.getByRole('heading', { name: 'After three weeks off', exact: true })).toBeVisible();
    await expect(page.getByText(/behind by then/)).toBeVisible();
    await expect(page.getByText(/of your last 6 results landed inside the range\.$/)).toBeVisible();
    if (process.env.SHOTS) { await page.locator('.future-screen').evaluate(e => { e.scrollTop = 560; }); await page.waitForTimeout(600); await page.screenshot({ path: `${process.env.SHOTS}/${width}-s1.png` }); await page.locator('.future-screen').evaluate(e => { e.scrollTop = 1250; }); await page.waitForTimeout(600); await page.screenshot({ path: `${process.env.SHOTS}/${width}-s2.png` }); }
    await button(page, 'Back squat, 5 reps').click();
    await page.getByRole('dialog').getByRole('button', { name: /^Bench press/ }).click();
    await expect(button(page, 'Bench press, 5 reps')).toBeVisible();
    await button(page, 'Back to Home').click();
    await expect(page.getByRole('heading', { name: 'Home', exact: true })).toBeFocused();
    if (process.env.SHOTS) { await page.waitForTimeout(1500); await page.screenshot({ path: `${process.env.SHOTS}/${width}-home.png` }); }
    void info;
  });
}
