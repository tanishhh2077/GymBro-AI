import { fileURLToPath } from 'node:url';
import type { Page } from '@playwright/test';
import type { WorkoutData } from '../../src/types/workout';
import { test, expect, expectNoPose, openSettings, needsH264 } from './app';

const noPerson = fileURLToPath(new URL('../fixtures/no-person.mp4', import.meta.url));
const MIN = 44;

function data(): WorkoutData {
  return { version: 2, revision: 0, active: null,
    history: [1, 2].map(n => ({ id: `w${n}`, name: `Synthetic ${n}`, unit: 'kg' as const, startedAt: n * 86_400_000, finishedAt: n * 86_400_000 + 3_600_000,
      exercises: [{ id: `w${n}e`, name: 'Bench press', sets: [{ id: `w${n}s`, reps: 5, weight: 40 + n }] }] })),
    routines: [{ id: 'r', name: 'Synthetic plan', unit: 'kg', exercises: [{ id: 're', name: 'Back squat', targetSets: 3 }] }] };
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

/** Visible controls whose tappable box is under 44x44 CSS px. Links inside running text are exempt (WCAG 2.5.8 inline). */
async function undersized(page: Page): Promise<string[]> {
  return page.evaluate((min) => {
    const out: string[] = [];
    for (const e of document.querySelectorAll<HTMLElement>('button, a[href], input:not([type=hidden]):not([type=file]), select, textarea, summary')) {
      if (!e.checkVisibility()) continue;
      if (e.tagName === 'A' && e.closest('p')) continue;
      const input = e as HTMLInputElement;
      const label = (input.type === 'checkbox' || input.type === 'radio') ? e.closest('label') : null;
      // Layout size, not the on-screen box: an entrance animation can briefly scale a card.
      const box = label ?? e;
      const width = box.offsetWidth, height = box.offsetHeight;
      if (height < min || width < min) {
        const name = (e.getAttribute('aria-label') ?? input.labels?.[0]?.textContent ?? e.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 50);
        out.push(`${e.tagName.toLowerCase()} "${name}" ${width}x${height}`);
      }
    }
    return out;
  }, MIN);
}

test.describe('touch targets on the narrowest common phone screen', () => {
  test.use({ viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: true });

  test('every control on the main screens is at least 44 px in both directions', needsH264, async ({ page }) => {
    await seed(page);
    const nav = (name: string) => page.getByRole('navigation', { name: 'Main navigation' }).getByRole('button', { name, exact: true }).click();
    const found: Record<string, string[]> = {};
    found.Home = await undersized(page);
    const settings = await openSettings(page);
    found.Settings = await undersized(page);
    await page.keyboard.press('Escape');
    await expect(settings).toHaveCount(0);
    await page.getByRole('button', { name: 'Progress', exact: true }).click();
    await expect(page.getByRole('combobox', { name: 'Exercise and unit' })).toBeVisible();
    found.Progress = await undersized(page);
    await nav('Workout');
    await page.getByRole('button', { name: 'Manage routines', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Synthetic plan', exact: true })).toBeVisible();
    found.Routines = await undersized(page);
    await nav('Workout');
    await page.getByRole('button', { name: 'Start workout', exact: true }).click();
    await page.getByRole('main').getByRole('button', { name: 'Start workout', exact: true }).click();
    await page.getByLabel('Exercise name', { exact: true }).fill('Bench press');
    await page.getByRole('button', { name: 'Add exercise', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Log set', exact: true })).toBeVisible();
    found.Workout = await undersized(page);
    await page.getByRole('region', { name: 'Bench press', exact: true }).getByText('Exercise settings', { exact: true }).click();
    found.ExerciseSettings = await undersized(page);
    await nav('Analyze');
    await page.getByRole('combobox', { name: 'Exercise for this analysis' }).selectOption('back-squat');
    await page.locator('input[type=file]').setInputFiles(noPerson);
    await expectNoPose(page);
    found.Analyze = await undersized(page);
    await page.getByRole('button', { name: 'Label reps', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Label reps for the accuracy study' })).toBeVisible();
    found.Labeling = await undersized(page);
    expect(found).toEqual({ Home: [], Settings: [], Progress: [], Routines: [], Workout: [], ExerciseSettings: [], Analyze: [], Labeling: [] });
  });
});
