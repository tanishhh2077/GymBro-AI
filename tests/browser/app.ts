import { test as base, expect, type Page } from '@playwright/test';
import process from 'node:process';

// Config-loader environment changes need not propagate to test workers.
// Set the pinned runner's error-snapshot switch in this worker as well.
process.env.PLAYWRIGHT_NO_COPY_PROMPT = '1';

export const test = base.extend<{ opening: boolean }>({
  // Specs start on Home, as after a page reload, without the opening and first-time setup.
  // welcome.spec.ts opts in with test.use({ opening: true }).
  opening: [false, { option: true }],
  page: async ({ page, context, baseURL, opening }, run, testInfo) => {
    if (!opening) await context.addInitScript(() => {
      // Setup is remembered for each library, so every library reads as done.
      const read = Storage.prototype.getItem;
      Storage.prototype.getItem = function (key) { return /^gymbro-(opened$|setup-v1:)/.test(key) ? 'done' : read.call(this, key); };
    });
    const origin = new URL(baseURL!).origin;
    const outgoing: string[] = [];
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    context.on('page', other => other.on('pageerror', error => errors.push(error.message)));
    await context.route('**/*', (route) => {
      const request = route.request();
      const url = new URL(request.url());
      if ((['http:', 'https:'].includes(url.protocol) && url.origin !== origin) ||
          !['GET', 'HEAD'].includes(request.method())) {
        outgoing.push(`${request.method()} ${url.origin}${url.pathname}`);
        return route.abort();
      }
      return route.continue();
    });
    await run(page);
    if (testInfo.status !== testInfo.expectedStatus) {
      const state = await sessionSnapshot(page);
      console.info('Synthetic test failure state:', {
        processingState: state.processingState,
        clips: state.clips.map(({ status, errorKind }) => ({ status, errorKind })),
      });
    }
    expect(outgoing, 'only requests allowed by the local test are permitted').toEqual([]);
    expect(errors, 'no uncaught browser errors').toEqual([]);
  },
});
export { expect };

/** Tags a test that needs a decoded H.264 frame, which Playwright's Windows WebKit build cannot produce. */
export const needsH264 = { tag: '@h264' };

export async function setRestControlsOpen(page: Page, open: boolean) {
  const timer = page.getByRole('region', { name: 'Rest timer', exact: true });
  // Only the docked Workout timer folds its controls; undocked they are always
  // open. Reading them before the Workout view docks the timer can see that
  // open state and then click them shut.
  await expect(timer).toContainClass('rest-panel--docked');
  const summary = timer.locator('summary').filter({ hasText: /^Timer controls$/ });
  if (await summary.evaluate(element => (element.parentElement as HTMLDetailsElement).open) !== open) {
    await summary.click();
  }
}

/**
 * Goes from wherever the app is (Home, or the lifting screens it reopens on during a workout) to the full form: one page
 * with the start form or every set of the active workout. Most specs here test that page.
 */
export async function openFullForm(page: Page) {
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  // A tab behind another one draws no frames, so its buttons never count as still.
  await page.bringToFront();
  await expect(async () => {
    for (const name of ['Resume workout', 'Lift', 'Back to all exercises']) {
      if (await button(name).isVisible()) await button(name).click({ timeout: 1_000 });
    }
    // On a busy computer a press can land after its own time is up, so the next round may find the form already open.
    if (await page.locator('main').locator('.workout-session, form[aria-label="Start a workout"]').isVisible()) return;
    await button('Full form').click({ timeout: 1_000 });
  }).toPass({ timeout: 20_000 });
}

/**
 * Goes to a screen the way a person does. Home and the lifting screens show no tab bar: from Home the days trained open
 * History and Check form opens Analyze, and the other screens keep their tabs. Routines is a row in Settings.
 */
export async function goTo(page: Page, screen: 'Home' | 'History' | 'Progress' | 'Analyze' | 'Routines') {
  const button = (name: string | RegExp) => page.getByRole('button', { name, exact: true });
  const tabs = page.getByRole('navigation', { name: 'Main navigation' }), home = page.locator('.home-screen');
  // Starting the pose model holds the page for seconds, so one press gets time to land. Short presses that are tried
  // again can land after their time is up, and then look for a button that has gone.
  const press = (target: ReturnType<typeof button>) => target.click({ timeout: 70_000 });
  await page.bringToFront();
  await expect(tabs.or(home).or(page.locator('[data-app-back]')).filter({ visible: true }).first()).toBeVisible({ timeout: 70_000 });
  // The lifting screens have neither: step back to Home.
  for (let step = 0; step < 4 && !await tabs.isVisible() && !await home.isVisible(); step++) await press(page.locator('[data-app-back]'));
  if (screen === 'Routines') return press((await openSettings(page)).getByRole('button', { name: 'Routines', exact: true }));
  if (await tabs.isVisible()) return press(tabs.getByRole('button', { name: screen, exact: true }));
  if (screen === 'Home') return;
  if (screen === 'Analyze') return press(button('Check form'));
  await press(button(/Trained this week$/));
  if (screen === 'Progress') await press(tabs.getByRole('button', { name: 'Progress', exact: true }));
}

/** Opens Settings and waits until its sheet has finished sliding in. */
export async function openSettings(page: Page) {
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  const settings = page.getByRole('dialog', { name: 'Settings', exact: true });
  await expect(settings).toHaveAttribute('data-state', 'open');
  // WebKit ignored an Escape pressed while the sheet was still animating in.
  await settings.evaluate(element => Promise.all(element.getAnimations().map(animation => animation.finished)));
  return settings;
}

export async function openAnalysis(page: Page) {
  await page.goto('/');
  await goTo(page, 'Analyze');
}

export async function expectNoPose(page: Page) {
  // Fail promptly on terminal error/false-positive output instead of waiting
  // five minutes for a notice that those states will never render.
  await expect.poll(async () => (await sessionSnapshot(page)).clips[0]?.status,
    { timeout: 310_000 }).toMatch(/^(no-pose|ready|error)$/);
  expect((await sessionSnapshot(page)).clips[0].status).toBe('no-pose');
  await expect(page.getByRole('status').filter({ hasText: 'No pose detected' }))
    .toContainText('No pose detected');
}

/** Inspect the existing development module, never a production debug global. */
export async function sessionSnapshot(page: Page) {
  return page.evaluate(async () => {
    const path = '/src/store/useSessionStore.ts';
    const { useSessionStore } = await import(path) as typeof import('../../src/store/useSessionStore');
    const state = useSessionStore.getState();
    return {
      processingState: state.processingState,
      delegate: state.engineDelegate,
      clips: state.clips.map(({ id, url, status, errorKind, pose }) => ({ id, url, status, errorKind, pose })),
    };
  });
}
