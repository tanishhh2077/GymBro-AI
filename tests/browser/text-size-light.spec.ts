import type { Page } from '@playwright/test';
import type { WorkoutData } from '../../src/types/workout';
import { test, expect, openSettings } from './app';

// Synthetic records only: two finished workouts give Progress a table and a chart.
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

/**
 * Layout and contrast problems on the current screen: page side-scroll, tab labels
 * wider than their tab, text under 4.5:1 (3:1 when large) and field outlines under 3:1.
 */
async function problems(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const found: string[] = [];
    const parse = (value: string) => value.match(/[\d.]+/g)!.map(Number);
    const over = (color: number[], under: number[]) => color.slice(0, 3).map((c, i) => c * (color[3] ?? 1) + under[i] * (1 - (color[3] ?? 1)));
    const luminance = (color: number[]) => {
      const [r, g, b] = color.map(c => { const v = c / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const ratio = (a: number[], b: number[]) => {
      const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
      return (light + 0.05) / (dark + 0.05);
    };
    const backdrop = (element: Element) => {
      const chain: number[][] = [];
      for (let node: Element | null = element; node; node = node.parentElement) chain.push(parse(getComputedStyle(node).backgroundColor));
      return chain.reverse().reduce((under, color) => over(color, under), [255, 255, 255]);
    };
    const name = (element: Element) => `${element.tagName.toLowerCase()} "${(element.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 40)}"`;
    const html = document.documentElement;
    if (html.scrollWidth > html.clientWidth) found.push(`page scrolls sideways by ${html.scrollWidth - html.clientWidth} px`);
    for (const tab of document.querySelectorAll('nav[aria-label="Main navigation"] button')) {
      if (tab.scrollWidth > tab.clientWidth) found.push(`tab ${name(tab)} needs ${tab.scrollWidth} px of ${tab.clientWidth}`);
    }
    for (const element of document.querySelectorAll<HTMLElement>('main *, header *, nav *, [role="dialog"] *')) {
      if (!element.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) || element.closest('.sr-only, :disabled')) continue;
      const style = getComputedStyle(element);
      if (element.matches('input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=file]), select, textarea')) {
        const outline = ratio(over(parse(style.borderTopColor), backdrop(element.parentElement!)), backdrop(element.parentElement!));
        const label = (element as HTMLInputElement).labels?.[0];
        if (outline < 3) found.push(`field outline ${outline.toFixed(2)}:1 ${name(label ?? element)}`);
      }
      const ownText = [...element.childNodes].some(node => node.nodeType === Node.TEXT_NODE && node.textContent!.trim());
      if (!ownText || style.backgroundClip === 'text') continue;
      const under = backdrop(element);
      const text = ratio(over(parse(style.color), under), under);
      const size = parseFloat(style.fontSize);
      const needed = size >= 24 || (size >= 18.66 && Number(style.fontWeight) >= 700) ? 3 : 4.5;
      if (text < needed) found.push(`text ${text.toFixed(2)}:1 ${name(element)}`);
    }
    return found;
  });
}

for (const theme of ['light', 'dark'] as const) {
  test.describe(`Larger text in ${theme} appearance on a 360 px phone`, () => {
    test.use({ viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: true });

    test('main screens fit the width and keep text and field outlines readable', async ({ page, context }) => {
      await context.addInitScript(choice => {
        window.localStorage.setItem('gymbro-ai:text-size-v1', 'larger');
        window.localStorage.setItem('gymbro-ai:appearance', choice);
      }, theme);
      await seed(page);
      await expect(page.locator('html')).toHaveAttribute('data-text-size', 'larger');
      await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
      const nav = (name: string) => page.getByRole('navigation', { name: 'Main navigation' }).getByRole('button', { name, exact: true }).click();
      const found: Record<string, string[]> = {};
      found.Home = await problems(page);
      const settings = await openSettings(page);
      found.Settings = await problems(page);
      await page.keyboard.press('Escape');
      await expect(settings).toHaveCount(0);
      await page.getByRole('button', { name: 'Progress', exact: true }).click();
      await expect(page.getByRole('combobox', { name: 'Exercise and unit' })).toBeVisible();
      found.Progress = await problems(page);
      await nav('Workout');
      await page.getByRole('button', { name: 'Manage routines', exact: true }).click();
      await expect(page.getByRole('heading', { name: 'Synthetic plan', exact: true })).toBeVisible();
      found.Routines = await problems(page);
      await nav('Workout');
      await page.getByRole('button', { name: 'Start workout', exact: true }).click();
      await page.getByRole('main').getByRole('button', { name: 'Start workout', exact: true }).click();
      await page.getByLabel('Exercise name', { exact: true }).fill('Bench press');
      await page.getByRole('button', { name: 'Add exercise', exact: true }).click();
      await expect(page.getByRole('button', { name: 'Log set', exact: true })).toBeVisible();
      found.Workout = await problems(page);
      await page.getByRole('region', { name: 'Bench press', exact: true }).getByText('Exercise settings', { exact: true }).click();
      found.ExerciseSettings = await problems(page);
      expect(found).toEqual({ Home: [], Settings: [], Progress: [], Routines: [], Workout: [], ExerciseSettings: [] });
    });
  });
}
