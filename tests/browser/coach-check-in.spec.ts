import type { Page } from '@playwright/test';
import { test, expect } from './app';

// The development-only demo uses its own synthetic records and a scripted fake model; nothing is seeded here.
test.use({ viewport: { width: 390, height: 844 } });

async function openCoachCheckIn(page: Page) {
  await page.goto('/');
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await page.getByRole('button', { name: 'Coach check-in (demo)', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Coach check-in', exact: true })).toBeVisible();
}

const scenario = (page: Page, name: 'Accepted answer' | 'Bad citation') => page.getByRole('radio', { name, exact: true });
const interpretation = (page: Page) => page.getByRole('region', { name: "The model's interpretation", exact: true });
const fallback = (page: Page) => page.getByRole('region', { name: 'No interpretation shown', exact: true });
const gaps = (page: Page) => page.getByRole('region', { name: 'Missing data', exact: true });

test('the coach demo shows the accepted answer, the bad-citation fallback and discards the other result', async ({ page }) => {
  await openCoachCheckIn(page);
  await expect(page.getByRole('main')).toContainText('Synthetic records and a fake model');
  await expect(page.getByRole('region', { name: 'Planned session', exact: true }).getByRole('listitem')).toHaveCount(1);
  await expect(scenario(page, 'Accepted answer')).toBeChecked();

  // Accepted: model text is labelled as AI-written and kept under its own heading, apart from the copied values.
  const answer = interpretation(page);
  await expect(answer.getByRole('heading', { level: 2, name: "The model's interpretation" })).toBeVisible();
  await expect(answer.getByText('Written by AI · not checked for accuracy', { exact: true })).toBeVisible();
  const shows = answer.locator('div').filter({ has: page.getByRole('heading', { level: 3, name: 'What the records show', exact: true }) });
  const infers = answer.locator('div').filter({ has: page.getByRole('heading', { level: 3, name: 'What the model infers', exact: true }) });
  await expect(shows.getByRole('list')).toHaveCount(1);
  expect(await shows.getByRole('list').getByRole('listitem').count()).toBeGreaterThan(0);
  const inferenceText = (await infers.locator('p.break-words').first().textContent())!.trim();
  expect(inferenceText.length).toBeGreaterThan(0);
  await expect(shows).not.toContainText(inferenceText);
  await expect(infers.getByText('Records cited', { exact: false }).first()).toBeVisible();
  await expect(answer.getByRole('heading', { level: 3, name: 'Provisional suggestion', exact: true })).toBeVisible();

  // Gaps are their own list, and the ones the model mentioned say so.
  const missing = gaps(page);
  await expect(missing.getByRole('list')).toHaveCount(1);
  await expect(missing.getByRole('listitem')).toHaveCount(2);
  await expect(missing).toContainText('Check-in: Not connected');
  await expect(missing).toContainText('Nutrition: Nothing was recorded');
  await expect(missing.getByText('Mentioned in the interpretation.', { exact: true }).first()).toBeVisible();

  // Bad citation: the earlier answer is gone and only the sent records and gaps remain.
  await scenario(page, 'Bad citation').check();
  const refused = fallback(page);
  await expect(refused.getByRole('alert')).toHaveText(
    "GymBro did not show the model's answer. The answer cited a record GymBro never sent.");
  await expect(refused).toContainText('These are the records GymBro sent, without any model text.');
  expect(await refused.getByRole('list').getByRole('listitem').count()).toBeGreaterThan(0);
  await expect(interpretation(page)).toHaveCount(0);
  await expect(page.getByText('Written by AI', { exact: false })).toHaveCount(0);
  await expect(page.getByRole('main')).not.toContainText(inferenceText);
  await expect(missing.getByRole('listitem')).toHaveCount(2);
  await expect(missing.getByText('Mentioned in the interpretation.', { exact: true })).toHaveCount(0);

  // Choosing the accepted answer again discards the fallback.
  await scenario(page, 'Accepted answer').check();
  await expect(interpretation(page)).toBeVisible();
  await expect(fallback(page)).toHaveCount(0);
  await expect(page.getByRole('alert')).toHaveCount(0);
});

/** How far the page scrolls sideways once every cited-records list is open. */
async function sidewaysScroll(page: Page) {
  return page.evaluate(() => {
    document.querySelectorAll<HTMLDetailsElement>('main details').forEach(details => { details.open = true; });
    const html = document.documentElement;
    return html.scrollWidth - html.clientWidth;
  });
}

/** Clock times such as "6:00 AM" whose characters land on more than one line. */
async function splitClockTimes(page: Page) {
  return page.evaluate(() => {
    const split: string[] = [];
    const walker = document.createTreeWalker(document.querySelector('main')!, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      for (const match of node.textContent!.matchAll(/\d{1,2}:\d{2}\s*[AP]M/g)) {
        const range = document.createRange();
        range.setStart(node, match.index);
        range.setEnd(node, match.index + match[0].length);
        const lines = new Set([...range.getClientRects()].filter(rect => rect.width > 0).map(rect => Math.round(rect.top)));
        if (lines.size > 1) split.push(`${match[0]} in "${node.textContent!.trim()}"`);
      }
    }
    return split;
  });
}

for (const theme of ['dark', 'light'] as const) {
  for (const size of ['standard', 'larger'] as const) {
    test(`the coach demo fits a 390 px phone and keeps each time on one line in ${theme} appearance at ${size} text`, async ({ page, context }) => {
      await context.addInitScript(([theme, size]) => {
        window.localStorage.setItem('gymbro-ai:appearance', theme);
        window.localStorage.setItem('gymbro-ai:text-size-v1', size);
      }, [theme, size]);
      await openCoachCheckIn(page);
      await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
      if (size === 'larger') await expect(page.locator('html')).toHaveAttribute('data-text-size', 'larger');
      await expect(interpretation(page)).toBeVisible();
      expect(await sidewaysScroll(page), 'accepted answer scrolls sideways').toBe(0);
      expect(await splitClockTimes(page), 'accepted answer splits a time across lines').toEqual([]);
      await scenario(page, 'Bad citation').check();
      await expect(fallback(page)).toBeVisible();
      expect(await sidewaysScroll(page), 'fallback scrolls sideways').toBe(0);
      expect(await splitClockTimes(page), 'fallback splits a time across lines').toEqual([]);
    });
  }
}
