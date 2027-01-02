import type { Page } from '@playwright/test';
import { test, expect } from './app';

const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: true });
/** Three workouts in a plan, so there is something to move and a lift to talk about. */
async function seed(page: Page) {
  await page.goto('/');
  await expect(button(page, 'Lift')).toBeEnabled();
  await page.evaluate(async () => {
    const path = '/src/store/workoutRepository.ts', core = '/src/core/workouts.ts';
    const { createWorkoutRepository } = await import(path) as typeof import('../../src/store/workoutRepository');
    const { emptyWorkoutData } = await import(core) as typeof import('../../src/core/workouts');
    const day = (id: string, name: string, ago: number, exercise: string, weight: number) => {
      const finishedAt = Date.now() - ago * 86_400_000;
      return { id, name, unit: 'kg' as const, startedAt: finishedAt - 1000, finishedAt, exercises: [{ id: `${id}-e`, name: exercise, targetSets: 3, targetReps: 5, sets: [{ id: `${id}-s`, reps: 5, weight }] }] };
    };
    const repository = createWorkoutRepository(indexedDB), current = await repository.load();
    await repository.save(current.revision, { ...emptyWorkoutData(), revision: current.revision, training: { goal: 'strength', daysPerWeek: 3, plan: { name: 'Push, pull, legs', days: [{ muscles: ['chest', 'shoulders', 'arms'] }, { muscles: ['back', 'arms'] }, { muscles: ['legs'] }] } },
      history: [day('pull', 'Pull Day', 2, 'Deadlift', 120), day('push', 'Push Day', 4, 'Bench press', 72.5), day('legs', 'Leg Day', 6, 'Back squat', 100), day('legs-before', 'Leg Day', 20, 'Back squat', 90)] });
  });
  await page.reload();
  await expect(button(page, 'Lift')).toBeEnabled();
}
async function fits(page: Page, where: string) {
  const problems = await page.evaluate(() => {
    const found: string[] = [];
    if (document.documentElement.scrollWidth > innerWidth) found.push('the page scrolls sideways');
    for (const item of document.querySelectorAll<HTMLElement>('[role="dialog"] :is(button, input, a, h2, p)')) {
      const box = item.getBoundingClientRect(), name = item.getAttribute('aria-label') ?? item.textContent;
      if (box.width < 2 || item.closest('.sr-only')) continue;
      if (box.left < -1 || box.right > innerWidth + 1) found.push(`${name} is cut off`);
      if (item.matches('button, input, a') && (box.width < 43.5 || box.height < 43.5)) found.push(`${name} is ${box.width}x${box.height}`);
    }
    return found;
  });
  expect(problems, where).toEqual([]);
}

for (const [width, height, size] of [[390, 844, 'default'], [320, 568, 'larger'], [844, 390, 'default']] as const) {
  test(`asking Mitra fits ${width} by ${height} with ${size} text`, async ({ page, context }) => {
    await context.addInitScript(text => window.localStorage.setItem('gymbro-ai:text-size-v1', text), size);
    await page.setViewportSize({ width, height });
    await seed(page);
    await button(page, /is next$/).click(); await fits(page, 'the next workout');
    await button(page, 'Ask Mitra').click();
    const sheet = page.getByRole('dialog'), field = sheet.getByRole('textbox', { name: 'Ask or tell Mitra anything' });
    await expect(sheet.getByRole('heading', { name: 'Ask Mitra' })).toBeVisible(); await fits(page, 'the questions');
    await button(page, /^Goals that change with your body/).click(); await expect(sheet.getByRole('heading', { name: 'Goals that change with your body' })).toBeFocused(); await fits(page, 'what someone trains for');
    await button(page, /^Running/).click(); await fits(page, 'how far someone runs'); await button(page, '5K').click();
    await expect(sheet.getByText('Run a half marathon')).toBeAttached(); await fits(page, 'the goals'); await button(page, 'More questions').click();
    await button(page, 'Is my back squat improving?').click();
    await expect(sheet.getByRole('status')).toContainText('from 90 kg to 100 kg in 2 weeks'); await fits(page, 'an answer');
    await field.fill('Move leg day to tomorrow'); await field.press('Enter');
    await expect(sheet.getByRole('status')).toContainText('Leg Day is tomorrow now'); await fits(page, 'a change');
    await expect(field).toBeInViewport({ ratio: 1 });
    await button(page, 'Close').click();
    await expect(button(page, 'Leg Day is tomorrow Push Day is next')).toBeVisible();

    // What was said survives a reload, and can be taken out again.
    await page.reload(); await expect(button(page, 'Leg Day is tomorrow Push Day is next')).toBeVisible();
    await button(page, 'Settings').click(); await button(page, 'You and your plan').click();
    await button(page, /^What Mitra remembers/).click(); await fits(page, 'what it remembers');
    await button(page, 'Forget: Leg Day is tomorrow').click(); await button(page, 'Forget: Goals follow: Running').click(); await expect(sheet).toContainText('Nothing yet'); await button(page, 'Close').click();
    await button(page, /^Mitra’s AI/).click(); await sheet.getByText('What a connected account gets').click(); await fits(page, 'the AI');
  });
}

test('closing a sheet leaves a scrolled screen where it was, also where a tap does not focus the button', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.addInitScript(() => window.localStorage.setItem('gymbro-ai:text-size-v1', 'larger'));
  // Safari on an iPhone doesn't focus a tapped button.
  await page.addInitScript(() => document.addEventListener('mousedown', event => event.preventDefault(), true));
  await seed(page);
  await button(page, 'Settings').click();
  await button(page, 'You and your plan').click();
  const opener = page.getByRole('button', { name: /^What Mitra remembers/ });
  const scrolled = () => page.evaluate(() => Math.round([...document.querySelectorAll('*')].reduce((sum, item) => sum + item.scrollTop, 0)));
  await opener.evaluate(item => item.scrollIntoView({ block: 'start' }));
  const before = await scrolled();
  expect(before).toBeGreaterThan(0);
  await opener.click();
  await page.getByRole('dialog').getByRole('button', { name: 'Close', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
  expect(await scrolled()).toBe(before);
});
