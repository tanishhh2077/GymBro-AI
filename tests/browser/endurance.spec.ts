import { randomUUID } from 'node:crypto';
import { test, expect } from './app';

// The same Vega service the dev proxy forwards to (vite.config.ts).
const vegaApi = process.env.VEGA_API_TARGET ?? 'http://127.0.0.1:8000';

test.use({ localVegaAuth: process.env.GYMBRO_VEGA_TEST === '1' });

function syntheticRun(name: string) {
  const start = Date.UTC(2026, 8, 17, 12);
  // An invented track out at sea, with enough movement for Vega's demo facts.
  const points = Array.from({ length: 21 }, (_, index) => {
    const latitude = (-34 + index * 0.00008).toFixed(5);
    const time = new Date(start + index * 3000).toISOString();
    return '<trkpt lat="' + latitude + '" lon="-160"><time>' + time + '</time></trkpt>';
  });
  return {
    name,
    mimeType: 'application/gpx+xml',
    buffer: Buffer.from(
      '<gpx version="1.1" creator="GymBro AI test" xmlns="http://www.topografix.com/GPX/1/1">'
      + '<trk><name>Synthetic easy run</name><type>running</type><trkseg>'
      + points.join('') + '</trkseg></trk></gpx>',
    ),
  };
}

test('local Endurance sign-in survives reload and leaves guest workouts available', async ({ page, request }) => {
  test.skip(process.env.GYMBRO_VEGA_TEST !== '1', 'Requires the local Vega development server');
  const email = `gymbro-${randomUUID()}@example.test`;
  const password = randomUUID();
  const registration = await request.post(vegaApi + '/auth/register', { data: { email, password } });
  expect(registration.status()).toBe(201);

  await page.goto('/');
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await page.getByRole('button', { name: 'Endurance', exact: true }).click();
  await page.getByLabel('Vega email').fill(email);
  await page.getByLabel('Vega password').fill('incorrect password');
  await page.getByRole('button', { name: 'Sign in to Vega' }).click();
  await expect(page.getByRole('alert')).toContainText('Email or password is incorrect.');
  await page.getByLabel('Vega password').fill(password);
  await page.getByRole('button', { name: 'Sign in to Vega' }).click();
  await expect(page.getByText(email, { exact: true })).toBeVisible();

  const cookie = (await page.context().cookies()).find(value => value.name === 'vega_session');
  expect(cookie?.httpOnly).toBe(true);
  await page.reload();
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await page.getByRole('button', { name: 'Endurance', exact: true }).click();
  await expect(page.getByText(email, { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Sign out of Vega' }).click();
  await expect(page.getByLabel('Vega email')).toBeVisible();
  await page.reload();
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await page.getByRole('button', { name: 'Endurance', exact: true }).click();
  await expect(page.getByLabel('Vega email')).toBeVisible();
  await page.getByRole('button', { name: 'Workout', exact: true }).click();
  await page.getByRole('button', { name: 'Start workout', exact: true }).click();
  await expect(page.getByLabel('Workout name')).toBeVisible();
});

test.describe('local Vega watch import', () => {
  test.use({ localVegaImport: process.env.GYMBRO_VEGA_TEST === '1' });

  test('saves a confirmed watch file once and isolates the signed-in athlete', async ({ page, request }) => {
    test.skip(process.env.GYMBRO_VEGA_TEST !== '1', 'Requires the local Vega development server');
    const email = 'gymbro-' + randomUUID() + '@example.test';
    const password = randomUUID();
    const registration = await request.post(vegaApi + '/auth/register', { data: { email, password } });
    expect(registration.status()).toBe(201);
    const filename = '2026-09-17_run_easy.gpx';
    const fixture = syntheticRun(filename);
    let importCount = 0;
    page.on('request', outgoing => {
      if (outgoing.method() === 'POST' && new URL(outgoing.url()).pathname === '/vega-api/activities/import') importCount++;
    });

    await page.goto('/');
    await page.getByRole('button', { name: 'Settings', exact: true }).click();
    await page.getByRole('button', { name: 'Endurance', exact: true }).click();
    await page.getByLabel('Vega email').fill(email);
    await page.getByLabel('Vega password').fill(password);
    await page.getByRole('button', { name: 'Sign in to Vega' }).click();
    const watchFile = page.getByLabel('Watch activity file');
    const importButton = page.getByRole('button', { name: 'Import to Vega' });
    const saved = page.getByRole('region', { name: 'Saved endurance activities' });
    const rows = saved.getByRole('listitem');

    await watchFile.setInputFiles(fixture);
    await expect(importButton).toBeEnabled();
    await expect(rows).toHaveCount(0);
    expect(importCount).toBe(0);

    await importButton.click();
    await expect(rows).toHaveCount(1);
    await expect(rows.first()).toContainText(filename);
    expect(importCount).toBe(1);
    await page.reload();
    await page.getByRole('button', { name: 'Settings', exact: true }).click();
    await page.getByRole('button', { name: 'Endurance', exact: true }).click();
    await expect(rows.first()).toContainText(filename);

    await page.getByRole('button', { name: `View training and insight for ${filename}`, exact: true }).click();
    const log = page.getByRole('region', { name: 'Endurance training log' });
    const activityWeek = log.getByRole('row', { name: /2026-09-14/ });
    await expect(activityWeek.getByRole('cell', { name: '1', exact: true })).toBeVisible();

    const insightResponse = page.waitForResponse(response => response.request().method() === 'POST'
      && /^\/vega-api\/activities\/[1-9]\d*\/insight$/.test(new URL(response.url()).pathname));
    await page.getByRole('button', { name: 'Get insight', exact: true }).click();
    const generated = await insightResponse;
    expect(generated.status()).toBe(201);
    const insightPayload = await generated.json() as { data_used?: { facts: Record<string, string | number> }[] };
    const facts = Object.values(insightPayload.data_used?.[0]?.facts ?? {});
    expect(facts.length).toBeGreaterThan(0);
    const insight = page.getByRole('region', { name: 'Coach insight' });
    await expect(insight.getByText('Demo coach', { exact: true })).toBeVisible();
    await expect(insight.getByText('Session summary', { exact: true })).toBeVisible();
    await insight.getByText('Data the coach used', { exact: true }).click();
    await expect(insight.getByText(String(facts[0]), { exact: true }).first()).toBeVisible();

    await page.reload();
    await page.getByRole('button', { name: 'Settings', exact: true }).click();
    await page.getByRole('button', { name: 'Endurance', exact: true }).click();
    await page.getByRole('button', { name: `View training and insight for ${filename}`, exact: true }).click();
    await expect(insight.getByText('Session summary', { exact: true })).toBeVisible();

    await watchFile.setInputFiles(fixture);
    await importButton.click();
    await expect(page.getByText(/Already imported/i)).toBeVisible();
    await expect(rows).toHaveCount(1);

    await watchFile.setInputFiles({ name: 'invalid.gpx', mimeType: 'application/gpx+xml', buffer: Buffer.from('<invalid') });
    const rejected = page.waitForResponse(response => response.request().method() === 'POST'
      && new URL(response.url()).pathname === '/vega-api/activities/import');
    await importButton.click();
    const rejectedBody = await (await rejected).json() as { results: Array<{ status: string; message: string }> };
    expect(rejectedBody.results[0]?.status).toBe('failed');
    await expect(page.getByRole('alert')).toContainText(rejectedBody.results[0]!.message);
    await expect(rows).toHaveCount(1);

    await page.getByRole('button', { name: 'Sign out of Vega' }).click();
    await expect(page.getByLabel('Vega email')).toBeVisible();
    await expect(saved).toHaveCount(0);
    await expect(log).toHaveCount(0);
    await expect(insight).toHaveCount(0);

    await page.getByLabel('Vega email').fill(email);
    await page.getByLabel('Vega password').fill(password);
    await page.getByRole('button', { name: 'Sign in to Vega' }).click();
    await expect(rows.first()).toContainText(filename);
    await watchFile.setInputFiles(fixture);
    const otherEmail = 'gymbro-' + randomUUID() + '@example.test';
    const otherPassword = randomUUID();
    const otherAthlete = { email: otherEmail, password: otherPassword };
    const otherRegistration = await request.post(vegaApi + '/auth/register', { data: otherAthlete });
    expect(otherRegistration.status()).toBe(201);

    // Replacing the shared cookie simulates another tab signing in while the file picker stays open.
    const replacement = await page.request.post('/vega-api/auth/login', { data: otherAthlete });
    expect(replacement.status()).toBe(200);
    const blocked = page.waitForResponse(response => response.request().method() === 'POST'
      && new URL(response.url()).pathname === '/vega-api/activities/import');
    await importButton.click();
    expect((await blocked).status()).toBe(401);
    await expect(page.getByLabel('Vega email')).toBeVisible();
    await expect(saved).toHaveCount(0);
    const otherActivities = await page.request.get(vegaApi + '/activities');
    expect(otherActivities.status()).toBe(200);
    expect(await otherActivities.json()).toEqual([]);
    const insightPath = new URL(generated.url()).pathname.slice('/vega-api'.length);
    const otherInsight = await page.request.get(vegaApi + insightPath);
    expect(otherInsight.status()).toBe(404);
  });
});
