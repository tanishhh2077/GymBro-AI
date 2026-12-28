import type { Page } from '@playwright/test';
import { test, expect, setRestControlsOpen, openFullForm } from './app';

// Phones are also driven with Bluetooth keyboards and switch control, which move focus with Tab. A focused control
// must not end up under the docked tab bar or rest timer (WCAG 2.4.11).

async function seed(page: Page) {
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Lift', exact: true })).toBeEnabled();
  await page.evaluate(async () => {
    const path = '/src/store/useWorkoutStore.ts';
    const { workoutStore } = await import(path) as typeof import('../../src/store/useWorkoutStore');
    const state = workoutStore.getState();
    const sets = (prefix: string) => [1, 2, 3].map(n => ({ id: `${prefix}${n}`, reps: 5, weight: 60 + n }));
    const result = await state.restoreBackup({ format: 'gymbro-ai-workout-backup', version: 1, exportedAt: Date.now(), data: {
      version: 7, revision: 0, active: null, history: [{ id: 'synthetic-keyboard', name: 'Synthetic keyboard', unit: 'kg', startedAt: 1000,
        finishedAt: 2000, exercises: ['Bench press', 'Back squat', 'Row'].map((name, index) => ({ id: `e${index}`, name, sets: sets(`s${index}-`) })) }],
    } }, state.data.revision);
    if (!result.ok) throw new Error(result.message);
  });
}

/** Tab once round the page and name each focused control that something fixed is painted over. */
async function coveredWhileTabbing(page: Page) {
  const covered: string[] = [];
  const seen = new Set<string>();
  for (let step = 0; step < 120; step++) {
    await page.keyboard.press('Tab');
    const found = await page.evaluate(() => {
      const element = document.activeElement as HTMLElement | null;
      if (!element || element === document.body) return { key: 'body', covered: '' };
      element.dataset.keyboardStop ??= String(document.querySelectorAll('[data-keyboard-stop]').length);
      // The tab bar, header and rest timer are what could cover the page; their own controls are not checked.
      if (element.closest('nav, header, .rest-panel--docked')) return { key: element.dataset.keyboardStop, covered: '' };
      const box = element.getBoundingClientRect();
      const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
      const clear = !!hit && (hit === element || element.contains(hit) || !!hit.closest('label')?.contains(element));
      const name = element.getAttribute('aria-label') ?? element.textContent?.trim().slice(0, 40) ?? element.tagName;
      return { key: element.dataset.keyboardStop, covered: clear ? '' : name };
    });
    if (seen.has(found.key)) break;
    seen.add(found.key);
    if (found.covered) covered.push(found.covered);
  }
  expect(seen.size, 'Tab reached the page controls').toBeGreaterThan(5);
  return covered;
}

test('Tab keeps every focused control clear of the tab bar and docked rest timer at phone size', async ({ page, browserName }) => {
  // Measured 2026-12-23: Playwright's Windows WebKit does not scroll a control reached with Tab into view at all,
  // headless or headed, so it cannot show where the page scrolls focus. This says nothing about the iPhone app.
  test.skip(browserName === 'webkit', "Windows WebKit does not scroll Tab focus into view");
  await page.setViewportSize({ width: 390, height: 844 });
  await seed(page);
  await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('button', { name: 'History', exact: true }).click();
  await page.getByRole('button', { name: /^Synthetic keyboard/ }).click();
  await expect(page.getByRole('heading', { name: 'Synthetic keyboard', exact: true })).toBeFocused();
  expect(await coveredWhileTabbing(page), 'History detail').toEqual([]);

  await page.getByRole('button', { name: 'Repeat workout', exact: true }).click();
  await openFullForm(page);
  await expect(page.getByRole('region', { name: 'Rest timer', exact: true })).toContainClass('rest-panel--docked');
  await page.getByRole('heading', { level: 1 }).focus();
  expect(await coveredWhileTabbing(page), 'workout with the docked timer').toEqual([]);

  // Open controls make the docked timer several times taller.
  await setRestControlsOpen(page, true);
  // The timer reports its new height to the page's scroll padding after the next layout.
  await expect.poll(() => page.evaluate(() => parseFloat(document.documentElement.style.getPropertyValue('--docked-rest-height'))))
    .toBeGreaterThan(200);
  await page.getByRole('heading', { level: 1 }).focus();
  expect(await coveredWhileTabbing(page), 'workout with timer controls open').toEqual([]);
});
