import { test, expect } from './app';
import type { Page } from '@playwright/test';

/** Average brightness and redness of what is on the figure's canvas, read from a screenshot decoded in the page. */
async function look(page: Page) {
  const shot = await page.locator('.body-stage').screenshot();
  return page.evaluate(async bytes => {
    const image = await createImageBitmap(new Blob([Uint8Array.from(atob(bytes), c => c.charCodeAt(0))], { type: 'image/png' }));
    const canvas = document.createElement('canvas'); canvas.width = image.width; canvas.height = image.height;
    const c = canvas.getContext('2d')!; c.drawImage(image, 0, 0);
    const { data } = c.getImageData(0, 0, image.width, image.height);
    let bright = 0, red = 0;
    for (let i = 0; i < data.length; i += 4) { if (data[i] + data[i + 1] + data[i + 2] > 210) bright++; if (data[i] > 110 && data[i] > data[i + 1] * 2.2) red++; }
    return { bright: bright / (data.length / 4), red: red / (data.length / 4) };
  }, shot.toString('base64'));
}

test('the 3D body opens from Settings, lights a muscle, squats and changes figure', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await page.getByRole('button', { name: '3D body', exact: true }).click();
  await expect(page.getByRole('heading', { name: '3D body', exact: true })).toBeFocused();
  const ready = page.locator('.body-stage canvas[data-ready="true"]');
  await expect(ready).toBeVisible({ timeout: 60_000 });
  await expect.poll(async () => (await look(page)).bright).toBeGreaterThan(.02);
  expect((await look(page)).red).toBeLessThan(.002);
  for (const group of ['Chest', 'Back', 'Shoulders', 'Arms', 'Core', 'Legs']) {
    await page.getByRole('button', { name: group, exact: true }).click();
    await expect.poll(async () => (await look(page)).red, { message: group }).toBeGreaterThan(.01);
  }
  await page.getByRole('button', { name: 'Squat', exact: true }).click();
  await expect.poll(async () => (await look(page)).red).toBeGreaterThan(.004);
  await page.getByRole('button', { name: 'Woman', exact: true }).click();
  await page.getByRole('button', { name: 'Standing', exact: true }).click();
  await expect(ready).toBeVisible({ timeout: 60_000 });
  await expect.poll(async () => (await look(page)).bright).toBeGreaterThan(.02);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('a press let go outside the figure does not keep turning it', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await page.getByRole('button', { name: '3D body', exact: true }).click();
  await expect(page.locator('.body-stage canvas[data-ready="true"]')).toBeVisible({ timeout: 60_000 });
  const stage = page.locator('.body-stage'), box = (await stage.boundingBox())!;
  await page.mouse.move(box.x + 60, box.y + 3); await page.mouse.down();
  await page.mouse.move(box.x + 60, box.y - 20); await page.mouse.up();
  await page.mouse.move(box.x + 60, box.y + 40);
  await expect.poll(async () => (await look(page)).bright).toBeGreaterThan(.02);
  const before = await look(page);
  await page.mouse.move(box.x + 200, box.y + 40, { steps: 5 });
  await page.waitForTimeout(300);
  expect(await look(page)).toEqual(before);
});

test('a figure file that cannot be read is said plainly and can be tried again', async ({ page }) => {
  await page.goto('/');
  await page.route('**/models/body/*.body', route => route.fulfill({ status: 503 }));
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await page.getByRole('button', { name: '3D body', exact: true }).click();
  await expect(page.getByText('The 3D body didn’t load.', { exact: true })).toBeVisible();
  await page.unroute('**/models/body/*.body');
  await page.getByRole('button', { name: 'Show the 3D body again', exact: true }).click();
  await expect(page.locator('.body-stage canvas[data-ready="true"]')).toBeVisible({ timeout: 60_000 });
});
