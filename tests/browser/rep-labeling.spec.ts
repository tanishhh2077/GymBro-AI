import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import type { Download, Locator, Page } from '@playwright/test';
import { test, expect, expectNoPose, openAnalysis, sessionSnapshot, needsH264 } from './app';

const noPerson = fileURLToPath(new URL('../fixtures/no-person.mp4', import.meta.url));

// Reads a download's text in memory and deletes the file, so no test output is retained.
async function take(page: Page, click: () => Promise<void>): Promise<{ name: string; text: string }> {
  const [download] = await Promise.all([page.waitForEvent('download'), click()]) as [Download, void];
  const text = await readFile(await download.path(), 'utf8');
  const name = download.suggestedFilename();
  await download.delete();
  return { name, text };
}

// Blind labeling also hides the model's no-pose notice, so wait on the session instead.
async function expectBlindNoPose(page: Page) {
  await expect.poll(async () => (await sessionSnapshot(page)).clips[0]?.status,
    { timeout: 310_000 }).toMatch(/^(no-pose|ready|error)$/);
  expect((await sessionSnapshot(page)).clips[0].status).toBe('no-pose');
  // The step buttons appear only once the finished clip is drawn, so the absence below is not just an early render.
  await expect(page.getByRole('button', { name: 'Forward 1 second' })).toBeVisible();
  await expect(page.getByText('No pose detected')).toHaveCount(0);
}

test('labels reps blind on a real processed clip and saves study files locally', needsH264, async ({ page, baseURL }) => {
  const requests: string[] = [];
  const origin = new URL(baseURL!).origin;
  page.on('request', (r) => { if (!r.url().startsWith(`${origin}/`) && !r.url().startsWith('blob:')) requests.push(r.url()); });
  await openAnalysis(page);
  await page.getByRole('combobox', { name: 'Exercise for this analysis' }).selectOption('back-squat');
  await page.locator('input[type=file]').setInputFiles(noPerson);
  await expectNoPose(page);

  await page.getByRole('button', { name: 'Label reps', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Label reps for the accuracy study' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Estimated 2D knee angles' })).toHaveCount(0);
  // A no-pose clip has no pose data to save.
  await expect(page.getByRole('button', { name: 'Save pose data (JSON)' })).toHaveCount(0);

  const slider = page.getByRole('slider', { name: 'Video position', exact: true });
  for (const [time, key] of [['1', 's'], ['1.5', 'b'], ['2', 'e']] as const) {
    await slider.fill(time);
    await expect.poll(() => page.locator('video').evaluate((v) => (v as HTMLVideoElement).currentTime)).toBeCloseTo(Number(time), 1);
    await slider.press(key);
  }
  const marks = page.getByRole('list', { name: 'Marks in time order' }).getByRole('listitem');
  await expect(marks).toHaveCount(3);

  await page.getByRole('button', { name: /^Edit time of Bottom at/ }).click();
  const timeEdit = page.getByRole('spinbutton', { name: 'Mark time (seconds)' });
  await expect(timeEdit).toBeFocused();
  await timeEdit.fill('-1');
  await page.getByRole('button', { name: 'Save time', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('Enter a time');
  await expect(page.getByRole('button', { name: 'Save labels (JSON)' })).toBeDisabled();
  await page.getByRole('button', { name: 'Cancel edit' }).click();
  await expect(page.getByRole('button', { name: /^Edit time of Bottom at/ })).toBeFocused();
  await page.getByRole('button', { name: /^Edit time of Bottom at/ }).click();
  await timeEdit.fill('1.65');
  await timeEdit.press('Enter');
  await expect(marks).toHaveCount(3);
  await expect(page.getByRole('button', { name: 'Go to Bottom at 1.65 s' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Estimated 2D knee angles' })).toHaveCount(0);

  await page.getByLabel('Recording ID').fill('syn-browser-1');
  await page.getByLabel('Annotator nickname').fill('syn-browser-annotator');
  await page.getByLabel('Consent reference').fill('synthetic-no-person-fixture');
  await page.getByLabel("I have not seen anyone else's labels for this video.").check();
  await page.getByRole('radio', { name: 'No' }).check();

  const labels = await take(page, () => page.getByRole('button', { name: 'Save labels (JSON)' }).click());
  expect(labels.name).toBe('syn-browser-1.annotation.json');
  const annotation = JSON.parse(labels.text);
  expect(annotation).toMatchObject({ format: 'gymbro.annotation', version: 1, blind: true, modelAssisted: false });
  expect(annotation.repetitions).toHaveLength(1);
  const [rep] = annotation.repetitions;
  expect(rep.start).toBeCloseTo(1, 1);
  expect(rep.bottom).toBe(1.65);
  expect(rep.end).toBeCloseTo(2, 1);

  const csv = await take(page, () => page.getByRole('button', { name: 'Save marks (CSV)' }).click());
  expect(csv.name).toBe('syn-browser-1.marks.csv');
  expect(csv.text).toContain('1.65,bottom,');
  expect(csv.text.split('\n').slice(2, 5)).toEqual(['# blind=true modelAssisted=false', '# exerciseId=back-squat', 'time_s,event,note']);

  // Save all files falls back to one download per file in a browser, with the same contents.
  const all: Array<{ name: string; text: string }> = [];
  page.on('download', async (download) => {
    const entry = { name: download.suggestedFilename(), text: '' };
    all.push(entry);
    entry.text = await readFile(await download.path(), 'utf8');
    await download.delete();
  });
  await page.getByRole('button', { name: 'Save all files' }).click();
  await expect.poll(() => all.filter((d) => d.text).length).toBe(2);
  page.removeAllListeners('download');
  expect(all.map((d) => d.name)).toEqual(['syn-browser-1.annotation.json', 'syn-browser-1.marks.csv']);
  expect(all[0].text).toBe(labels.text);
  expect(all[1].text).toBe(csv.text);

  // Revealing model output during labeling is recorded on the next save.
  await page.getByRole('button', { name: /Show them/ }).click();
  const assisted = await take(page, () => page.getByRole('button', { name: 'Save labels (JSON)' }).click());
  expect(JSON.parse(assisted.text).modelAssisted).toBe(true);

  // An unsaved mark makes removing the clip ask first; dismissing keeps everything.
  await slider.fill('3');
  await slider.press('s');
  const dialogs: string[] = [];
  page.once('dialog', (dialog) => { dialogs.push(dialog.message()); void dialog.dismiss(); });
  await page.getByRole('button', { name: 'Remove clip', exact: true }).click();
  expect(dialogs).toEqual(['Discard unsaved changes?']);
  await expect(marks).toHaveCount(4);
  page.once('dialog', (dialog) => { void dialog.accept(); });
  await page.getByRole('button', { name: 'Remove clip', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Choose video' })).toBeEnabled();

  expect(requests).toEqual([]);
});

test.describe('on a phone-width screen', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test('keeps the video and the mark buttons on screen together with finger-sized controls', needsH264, async ({ page }) => {
    await openAnalysis(page);
    await page.getByRole('combobox', { name: 'Exercise for this analysis' }).selectOption('back-squat');
    await page.locator('input[type=file]').setInputFiles(noPerson);
    await page.getByRole('button', { name: 'Label reps', exact: true }).tap();
    await expectBlindNoPose(page);
    await page.getByRole('button', { name: 'Forward 1 second' }).tap();
    await page.getByRole('button', { name: /^Rep start/ }).tap();

    // An annotator watches the paused frame and taps a mark without scrolling between them.
    const fits = await page.evaluate(() => {
      const video = document.querySelector('video')!;
      video.scrollIntoView({ block: 'start' });
      const header = document.querySelector('header')!.getBoundingClientRect().bottom;
      scrollBy(0, -header);
      const mark = [...document.querySelectorAll('button')].find((b) => b.textContent?.startsWith('Rep start'))!;
      return { videoTop: video.getBoundingClientRect().top, markBottom: mark.getBoundingClientRect().bottom, header, height: innerHeight };
    });
    expect(fits.videoTop).toBeGreaterThanOrEqual(fits.header - 1);
    expect(fits.markBottom).toBeLessThanOrEqual(fits.height);

    for (const name of [/^Go to Rep start/, /^Remove Rep start/, /^Edit time of Rep start/, /^Show them/, '0.25×', '0.5×', '1×', 'Close rep labeling']) {
      const box = (await page.getByRole('button', { name }).boundingBox())!;
      expect.soft(box.height, `${name} height`).toBeGreaterThanOrEqual(44);
      expect.soft(box.width, `${name} width`).toBeGreaterThanOrEqual(44);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await expect(page.getByRole('region', { name: 'Estimated 2D knee angles' })).toHaveCount(0);
  });
});

test.describe('on the narrowest common phone screen', () => {
  test.use({ viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: true });

  test('makes every labeling control finger-sized without wrapping or sideways scrolling', needsH264, async ({ page }) => {
    await openAnalysis(page);
    await page.getByRole('combobox', { name: 'Exercise for this analysis' }).selectOption('back-squat');
    await page.locator('input[type=file]').setInputFiles(noPerson);
    await page.getByRole('button', { name: 'Label reps', exact: true }).tap();
    await expectBlindNoPose(page);
    await page.getByRole('button', { name: 'Forward 1 second' }).tap();
    await page.getByRole('button', { name: /^Rep start/ }).tap();

    const fingerSized = async (name: string, target: Locator) => {
      const box = (await target.boundingBox())!;
      expect.soft(box.height, `${name} height`).toBeGreaterThanOrEqual(44);
      expect.soft(box.width, `${name} width`).toBeGreaterThanOrEqual(44);
    };
    for (const name of [/^Rep start S$/, /^Bottom B$/, /^Bottom not visible N$/, /^Rep end E$/]) {
      await fingerSized(String(name), page.getByRole('button', { name }));
    }
    for (const name of ['Undo last mark', 'Save all files', 'Save labels (JSON)', 'Save marks (CSV)', 'Remove clip']) {
      await fingerSized(name, page.getByRole('button', { name, exact: true }));
    }
    for (const label of ['Recording ID', 'Annotator nickname', 'Rubric version', 'Consent reference']) {
      await fingerSized(label, page.getByRole('textbox', { name: label }));
    }
    await fingerSized('independence checkbox', page.locator('label', { has: page.getByRole('checkbox') }));
    for (const answer of ['Yes', 'No']) {
      await fingerSized(`${answer} answer`, page.locator('label', { has: page.getByRole('radio', { name: answer, exact: true }) }));
    }

    await page.getByRole('button', { name: /^Edit time of Rep start/ }).tap();
    await fingerSized('mark time', page.getByRole('spinbutton', { name: 'Mark time (seconds)' }));
    await fingerSized('Save time', page.getByRole('button', { name: 'Save time', exact: true }));
    await fingerSized('Cancel edit', page.getByRole('button', { name: 'Cancel edit', exact: true }));
    await page.getByRole('button', { name: 'Cancel edit', exact: true }).tap();

    // One line of text: the label must not break inside the button.
    expect((await page.getByRole('button', { name: 'Close rep labeling' }).boundingBox())!.height).toBeLessThanOrEqual(46);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await expect(page.getByRole('region', { name: 'Estimated 2D knee angles' })).toHaveCount(0);
  });
});
