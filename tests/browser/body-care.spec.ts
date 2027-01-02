import { fileURLToPath } from 'node:url';
import type { Page } from '@playwright/test';
import { test, expect, expectNoPose, goTo, needsH264, openAnalysis } from './app';

const noPerson = fileURLToPath(new URL('../fixtures/no-person.mp4', import.meta.url));
const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: true });
/** Nothing runs off the side, and every control is big enough for a finger. */
async function fits(page: Page, where: string, scope = 'main, [role="dialog"]') {
  const problems = await page.evaluate(selector => {
    const found: string[] = document.documentElement.scrollWidth > innerWidth ? ['the page scrolls sideways'] : [];
    for (const item of [...document.querySelectorAll(selector)].flatMap(part => [...part.querySelectorAll<HTMLElement>('button, input, select, summary, h1, h2, p')])) {
      const box = item.getBoundingClientRect(), name = item.getAttribute('aria-label') ?? item.textContent;
      if (box.width < 2 || item.closest('.sr-only')) continue;
      if (box.left < -1 || box.right > innerWidth + 1) found.push(`${name} is cut off`);
      if (item.matches('button, input, select, summary') && (box.width < 43.5 || box.height < 43.5)) found.push(`${name} is ${box.width}x${box.height}`);
    }
    return found;
  }, scope);
  expect(problems, where).toEqual([]);
}
/** Puts a made-up set of three squats in the open video's place, this deep and this many seconds a squat. */
async function squats(page: Page, deep: number, seconds: number) {
  await page.evaluate(async ([depth, each]) => {
    const path = '/src/store/useSessionStore.ts', { useSessionStore } = await import(path) as typeof import('../../src/store/useSessionStore');
    const both = (i: number, x: number, y: number) => ({ [i]: [x, y], [i + 1]: [x, y] });
    const frames = Array.from({ length: Math.round((2 + 3 * each) * 30) }, (_, index) => {
      const time = index / 30, at = time - 1, down = at < 0 || at > 3 * each ? 0 : depth * (1 - Math.cos(at * 2 * Math.PI / each)) / 2;
      const lean = 30 * down * Math.PI / 180, hip = [.5 + .05 * down, .5 + .22 * down], shoulder = [hip[0] - .25 * Math.sin(lean), hip[1] - .25 * Math.cos(lean)];
      const joints: Record<number, number[]> = { ...both(11, shoulder[0], shoulder[1]), ...both(13, shoulder[0] + .015, shoulder[1] + .02), ...both(15, shoulder[0] + .03, shoulder[1] + .04),
        ...both(23, hip[0], hip[1]), ...both(25, .5 - .17 * down, .7), ...both(27, .5, .9) };
      return { index, time, worldLandmarks: null, landmarks: Array.from({ length: 33 }, (_, i) => joints[i] ? { x: joints[i][0], y: joints[i][1], z: 0, visibility: .95 } : { x: .5, y: .5, z: 0, visibility: .2 }) };
    });
    const pose = { frames, width: 1000, height: 1000, fps: 30, duration: 2 + 3 * each, delegate: 'CPU' as const, coverage: { totalFrames: frames.length, framesWithPose: frames.length, detectionRate: 1, meanVisibility: .9 } };
    useSessionStore.setState(state => ({ clips: state.clips.map(clip => ({ ...clip, status: 'ready' as const, pose })) }));
  }, [deep, seconds] as const);
}

for (const [width, height, size] of [[390, 844, 'default'], [320, 568, 'larger'], [844, 390, 'default']] as const) {
  test(`sore spots, life and the desk fit ${width} by ${height} with ${size} text`, async ({ page, context }) => {
    await context.addInitScript(text => window.localStorage.setItem('gymbro-ai:text-size-v1', text), size);
    await page.setViewportSize({ width, height });
    await page.goto('/');
    const ask = async () => { await button(page, /Full Body$/).click(); await button(page, 'Ask Mitra').click(); };
    await ask(); await fits(page, 'Ask Mitra', '[role="dialog"]');
    await button(page, 'Sore spot').click(); await fits(page, 'the places');
    await button(page, 'Left knee').click(); await fits(page, 'how bad');
    await button(page, /^Medium/).click(); await expect(page.getByRole('status').filter({ hasText: 'knee' })).toBeVisible(); await fits(page, 'the answer');
    await button(page, 'Done').click();

    await ask(); await button(page, 'Sore spot').click(); await button(page, 'History').click();
    await expect(page.getByRole('dialog')).toContainText('Still sore'); await fits(page, 'the history', '[role="dialog"]');
    await button(page, 'Close').click(); await button(page, 'Back to Home').click();

    await ask(); await button(page, 'Life happens').click(); await button(page, 'Travel').click(); await fits(page, 'life', '[role="dialog"]');
    await button(page, 'Adjust the plan').click(); await expect(page.getByRole('dialog')).toContainText('Travel until'); await fits(page, 'the new plan', '[role="dialog"]');
    await button(page, 'Close').click(); await expect(button(page, /Anywhere workout is next$/)).toBeVisible();

    await button(page, /Anywhere workout is next$/).click(); await button(page, 'Ask Mitra').click(); await button(page, 'Sat all day').click();
    await fits(page, 'the desk'); await button(page, 'Start').click(); await expect(page.getByText('1 of 4')).toBeVisible(); await fits(page, 'a stretch');
    await button(page, 'Next').click(); await expect(page.getByText('2 of 4')).toBeVisible();
  });
}

test('keeps a squat on a tap and plays it beside a later one', needsH264, async ({ page }) => {
  test.slow();
  await page.setViewportSize({ width: 390, height: 844 });
  await openAnalysis(page);
  await page.getByRole('combobox', { name: 'Exercise for this analysis' }).selectOption('back-squat');
  await page.locator('input[type=file]').setInputFiles(noPerson); await expectNoPose(page);
  const past = page.getByRole('region', { name: 'Beside your past self' });
  await squats(page, .55, 2);
  await past.getByLabel('Filmed on').fill('2026-06-01'); await fits(page, 'the first squat', '.past');
  await past.getByRole('button', { name: 'Keep this squat' }).click(); await expect(past.getByText('Kept on this device.')).toBeVisible();

  await squats(page, 1, 3);
  await expect(past.getByRole('button', { name: 'Keep this squat' })).toBeVisible();
  await expect(past.getByRole('status').first()).toContainText(/^Deeper.* than on Jun 1/);
  await past.getByRole('img').scrollIntoViewIfNeeded(); await fits(page, 'two squats', '.past');
  // Only the day and the depth are stored.
  const kept = await page.evaluate(() => JSON.parse(localStorage.getItem('gymbro-ai:squats:guest')!) as { squats: object[] });
  expect(kept.squats.map(squat => Object.keys(squat).sort())).toEqual([['depth', 'id', 'on', 'seconds']]);

  // Without a video the kept one is still there, and can be deleted.
  await page.getByRole('button', { name: 'Remove clip' }).click();
  await goTo(page, 'Home'); await goTo(page, 'Analyze');
  await past.getByText('Kept squats').click(); await past.getByRole('button', { name: /^Delete the squat from/ }).click();
  await expect(past).toHaveCount(0);
});
