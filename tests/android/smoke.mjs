import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile, open } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { _android } from 'playwright';
import { expect } from '@playwright/test';
import { AVD, SERIAL, startAdbFilter } from './adb-filter.mjs';
import { attemptVerified, hasFocusedSystemUiAnr, infoWhenReady, stableInfo, tapWhenReady, waitForQuietSystem } from './native-ui.mjs';
import { countChooserStarts, sharedFileCount } from './share-evidence.mjs';
import { readNativeBarAppearance, readNativeBarBackgrounds, readNativeBarForegrounds } from './native-appearance.mjs';
import { assertStartupDiagnostics, isMissingGuestSafetyCopy } from './startup-diagnostics.mjs';

// This runner owns only the named test AVD. Discovery is filtered BEFORE
// Playwright can probe devices; filtering devices() afterwards is unsafe.
const root = fileURLToPath(new URL('../../', import.meta.url));
process.chdir(root);
const pkg = 'com.gymbroai.app';
const args = new Set(process.argv.slice(2));
assert([...args].every(arg => ['--attach', '--skip-build', '--only-appearance', '--only-input'].includes(arg)), 'Unknown argument');
assert(!(args.has('--only-appearance') && args.has('--only-input')), 'Choose one --only option');
// A focused run selects these cases and marks the rest not-run.
const only = args.has('--only-appearance') ? [1, 6] : args.has('--only-input') ? [1, 7] : null;
assert(Number(process.versions.node.split('.')[0]) >= 22, 'Use Node 22 or newer per process');
console.log(`Node ${process.version}; target ${SERIAL}, AVD ${AVD}`);
const sdk = process.env.ANDROID_HOME;
assert(sdk && process.env.ANDROID_AVD_HOME && process.env.JAVA_HOME,
  'Set ANDROID_HOME, ANDROID_AVD_HOME and JAVA_HOME for this process');
const adbPath = path.join(sdk, 'platform-tools', 'adb.exe');
const env = { ...process.env, ANDROID_SERIAL: SERIAL, VITE_SUPABASE_URL: '', VITE_SUPABASE_PUBLISHABLE_KEY: '' };
const output = path.join(root, 'test-results', 'android-smoke', new Date().toISOString().replace(/[:.]/g, '-'));
await mkdir(output, { recursive: true });
const report = { target: SERIAL, avd: AVD, node: process.version, scenarios: [], errors: [], requests: [], resources: [], warnings: [] };
report.expectedMissingSafetyCopies = [];
const consoleInspections = [];
let device, filter, page, emulator, owned = false, cleanupPromise;
const adb = (...command) => {
  const result = spawnSync(adbPath, ['-s', SERIAL, ...command], { env, encoding: 'utf8', timeout: command[0] === 'install' ? 120000 : 30000, windowsHide: true });
  if (result.error || result.status !== 0 || /Error while accessing provider|Exception:/.test(result.stderr)) throw result.error ?? new Error(result.stderr || `adb ${command[0]} failed`);
  return result.stdout.trim();
};
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
function cleanup() {
  return cleanupPromise ??= (async () => {
    try { await device?.close(); } catch (error) { report.warnings.push(error.message); }
    await filter?.close();
    if (!owned) return;
    try {
      assert.match(adb('emu', 'avd', 'name'), /^GymBro_Codex\r+\nOK$/);
      adb('emu', 'kill'); report.emulatorStopped = true;
    } catch (error) {
      await pause(100); // Allow an already-exited owned child to deliver its exit event.
      if (emulator && (emulator.exitCode !== null || emulator.signalCode !== null)) {
        report.emulatorStopped = true;
        report.warnings.push('Owned emulator exited before cleanup');
        return;
      }
      if (emulator?.pid && emulator.exitCode === null && emulator.signalCode === null) {
        // Only a live child started by THIS invocation, never a discovered PID.
        const killed = spawnSync('taskkill.exe', ['/PID', String(emulator.pid), '/T', '/F'], { windowsHide: true, encoding: 'utf8' });
        if (killed.status === 0) report.emulatorStopped = true;
        else report.cleanupError = killed.stderr || error.message;
      } else report.cleanupError = error.message;
    }
  })();
}
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => {
  void cleanup().then(async () => {
    report.interrupted = signal;
    await writeFile(path.join(output, 'report.json'), JSON.stringify(report, null, 2));
    process.exit(130);
  });
});
async function poll(fn, timeout = 30000) {
  const end = Date.now() + timeout;
  let error;
  do { try { const value = await fn(); if (value) return value; } catch (e) { error = e; } await pause(500); } while (Date.now() < end);
  throw error ?? new Error('Condition did not become true before timeout');
}
async function command(executable, commandArgs, cwd = root, input) {
  await new Promise((resolve, reject) => {
    const child = spawn(executable, commandArgs, { cwd, env, stdio: input === undefined ? 'inherit' : ['pipe', 'inherit', 'inherit'], windowsHide: true });
    if (input !== undefined) child.stdin.end(input);
    child.once('error', reject);
    child.once('exit', code => code === 0 ? resolve() : reject(new Error(`${path.basename(executable)} exited ${code}`)));
  });
}
async function attachPage() {
  const view = await device.webView({ pkg }, { timeout: 60000 });
  page = await view.page();
  page.setDefaultTimeout(30000);
  page.on('console', message => {
    if (message.type() !== 'error') return;
    const args = message.args();
    consoleInspections.push((async () => {
      try {
        const values = await Promise.all(args.map(arg => arg.jsonValue()));
        if (values.length === 1 && isMissingGuestSafetyCopy(values[0])) report.expectedMissingSafetyCopies.push(values[0]);
        else report.errors.push(message.text());
      } catch { report.errors.push(message.text()); }
      finally { await Promise.all(args.map(arg => arg.dispose().catch(() => {}))); }
    })());
  });
  page.on('pageerror', error => report.errors.push(error.message));
  await page.context().route('**/*', async route => {
    const request = route.request(), url = request.url();
    if (/^https?:/.test(url) && (new URL(url).origin !== 'https://localhost' || !['GET', 'HEAD'].includes(request.method()))) {
      report.requests.push({ url, method: request.method() });
      await route.abort();
    } else await route.continue();
  });
  page.on('response', response => {
    report.resources.push({ url: response.url(), status: response.status() });
  });
  // Android's local asset interception does not consistently emit DevTools
  // network events. Observe the genuine fetch/XHR responses as well, without
  // replacing media/model responses or injecting any analysis output.
  await page.evaluate(() => {
    const records = [];
    window.__androidSmokeNetwork = records;
    const observe = (url, method) => {
      const entry = { url: new URL(url, location.href).href, method: String(method).toUpperCase() };
      records.push(entry);
      entry.blocked = /^https?:/.test(entry.url) && (new URL(entry.url).origin !== location.origin || !['GET', 'HEAD'].includes(entry.method));
      if (entry.blocked) throw new Error('Android smoke blocked a remote or write request');
      return entry;
    };
    const fetchOriginal = window.fetch;
    window.fetch = function (input, init) {
      let entry;
      try { entry = observe(input instanceof Request ? input.url : String(input), init?.method ?? (input instanceof Request ? input.method : 'GET')); }
      catch (error) { return Promise.reject(error); }
      return fetchOriginal.call(this, input, init).then(response => { entry.status = response.status; return response; });
    };
    const openOriginal = XMLHttpRequest.prototype.open;
    XMLHttpRequest.prototype.open = function (method, url, ...rest) {
      const entry = observe(String(url), method);
      this.addEventListener('loadend', () => { entry.status = this.status; }, { once: true });
      return openOriginal.call(this, method, url, ...rest);
    };
  });
  return page;
}
async function collectNetwork() {
  if (!page || page.isClosed()) return;
  const entries = await page.evaluate(() => {
    const records = window.__androidSmokeNetwork?.splice(0) ?? [];
    for (const resource of performance.getEntriesByType('resource')) records.push({ url: resource.name, method: 'GET', status: resource.responseStatus });
    return records;
  });
  for (const entry of entries) {
    if (entry.blocked || (/^https?:/.test(entry.url) && new URL(entry.url).origin !== 'https://localhost')) report.requests.push(entry);
    else report.resources.push(entry);
  }
}
async function launch() {
  await device.shell(`am start -W -n ${pkg}/.MainActivity`);
  await attachPage();
  const skip = page.getByRole('button', { name: 'Skip intro', exact: true });
  if (await skip.count()) await skip.click();
  await expect(page.getByRole('button', { name: 'Workout', exact: true })).toBeVisible();
  await recoverSystemUi();
}
async function recoverSystemUi() {
  const windows = (await device.shell('dumpsys window')).toString();
  if (!hasFocusedSystemUiAnr(windows)) return false;
  report.warnings.push('Focused Android System UI ANR detected; emulator environment unstable');
  await device.screenshot({ path: path.join(output, `system-ui-anr-${report.warnings.length}.png`) });
  await tapWhenReady(device, { text: 'Wait', pkg: 'android' }, { timeout: 15000 });
  report.warnings.push('Android System UI ANR dismissed with native Wait');
  return true;
}
async function nativeTap(selector) {
  await tapWhenReady(device, selector);
}
async function relaunch() {
  await collectNetwork();
  await device.shell(`am force-stop ${pkg}`);
  await launch();
}
async function home() {
  if (await page.getByRole('dialog', { name: 'Settings', exact: true }).count()) await page.getByRole('button', { name: 'Close', exact: true }).click();
  await page.getByRole('button', { name: 'Workout', exact: true }).click();
}
async function settings() {
  if (!await page.getByRole('dialog', { name: 'Settings', exact: true }).count()) await page.getByRole('button', { name: 'Settings', exact: true }).click();
}
async function appearanceControl() {
  await settings();
  return page.getByRole('combobox', { name: 'Appearance', exact: true });
}
async function scenario(number, name, run) {
  if (only && !only.includes(number)) {
    report.scenarios.push({ number, name, status: 'not-run' });
    return;
  }
  const result = { number, name, status: 'passed' };
  try { const detail = await run(); if (detail) Object.assign(result, detail); }
  catch (error) { result.status = 'failed'; result.error = error.stack ?? String(error); }
  try { await collectNetwork(); } catch (error) { report.warnings.push(`Network evidence unavailable: ${error.message}`); }
  try { await device.screenshot({ path: path.join(output, `${number}.png`) }); }
  catch (error) { result.screenshotError = error.message; result.status = 'failed'; }
  report.scenarios.push(result);
  console.log(`${number}: ${result.status} — ${name}${result.error ? `\n${result.error}` : ''}`);
  await writeFile(path.join(output, 'report.json'), JSON.stringify(report, null, 2));
}
async function assertNativeBackdrop(theme) {
  const url = page.url();
  try {
    // Remove the page's opaque CSS so the actual WebView backing color is visible.
    await page.setContent('<!doctype html><html><head></head><body style="margin:0;background:transparent"></body></html>');
    await expect(page.locator('body')).toBeEmpty();
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve(null)))));
    const capture = await device.shell('screencap');
    readNativeBarBackgrounds(capture); // Validate the native capture format first.
    const width = capture.readUInt32LE(0), height = capture.readUInt32LE(4);
    const header = capture.length - width * height * 4;
    const offset = header + (Math.floor(height / 2) * width + Math.floor(width / 2)) * 4;
    const rgb = [...capture.subarray(offset, offset + 3)];
    await device.screenshot({ path: path.join(output, `6-${theme}-backdrop.png`) });
    assert.deepEqual(rgb, theme === 'light' ? [245, 247, 251] : [5, 7, 13],
      `Native empty WebView backdrop must match ${theme}`);
    return rgb;
  } finally {
    await page.goto(url);
    await expect(page.getByRole('button', { name: 'Workout', exact: true })).toBeVisible();
  }
}
async function assertNativeBarContrast(theme) {
  return await poll(async () => {
    const dump = (await device.shell('dumpsys window windows')).toString();
    await writeFile(path.join(output, `6-${theme}-window.txt`), dump);
    const { appearance, statusDark, navigationDark } = readNativeBarAppearance(dump);
    assert.equal(statusDark, theme === 'light', `Native status bar contrast for ${theme}; appearance=${appearance}`);
    assert.equal(navigationDark, theme === 'light', `Native navigation bar contrast for ${theme}; appearance=${appearance}`);
    const color = await page.locator('meta[name=theme-color]').getAttribute('content');
    assert(/^#[0-9a-f]{6}$/i.test(color), 'Expected the app theme color');
    const expected = [1, 3, 5].map(offset => Number.parseInt(color.slice(offset, offset + 2), 16));
    await recoverSystemUi();
    const capture = await device.shell('screencap');
    const backgrounds = readNativeBarBackgrounds(capture);
    for (const [bar, rgb] of Object.entries(backgrounds)) {
      assert(rgb.every((channel, index) => Math.abs(channel - expected[index]) <= 2), `Native ${bar} background must match ${theme}: ${rgb} versus ${expected}`);
    }
    const foregrounds = readNativeBarForegrounds(capture);
    assert(foregrounds.status >= 20, `Native status text/icons must visibly contrast with ${theme}: ${foregrounds.status} pixels`);
    assert(foregrounds.navigation >= 20, `Native gesture pill must visibly contrast with ${theme}: ${foregrounds.navigation} pixels`);
    return { appearance, statusDark, navigationDark, backgrounds, foregrounds };
  }, 30000);
}
async function share(button, stem) {
  const before = (await device.shell(`run-as ${pkg} ls cache/gymbro-exports`)).toString();
  await button.click();
  const files = await poll(async () => {
    const listing = (await device.shell(`run-as ${pkg} ls cache/gymbro-exports`)).toString();
    const added = listing.split(/\s+/).filter(file => file && !before.split(/\s+/).includes(file));
    return added.length ? added : null;
  });
  const intents = await poll(async () => {
    await recoverSystemUi();
    const dump = (await device.shell('dumpsys activity activities')).toString();
    return /android.intent.action.(SEND|CHOOSER)/.test(dump) && /mFocusedWindow=Window\{[^\n]*(?:intentresolver|ChooserActivity|ResolverActivity)/.test(dump) ? dump : null;
  });
  await writeFile(path.join(output, `${stem}-intent.txt`), intents);
  assert.match(intents, /android.intent.action.(SEND|CHOOSER)/, 'Native share intent must be visible');
  assert(files.every(file => /^[\w.-]+$/.test(file)), 'Unexpected cache filename');
  const content = (await device.shell(`run-as ${pkg} cat cache/gymbro-exports/${files[0]}`)).toString();
  assert(content.length > 0, 'Export file is empty');
  await device.screenshot({ path: path.join(output, `${stem}-share.png`) });
  await device.input.press('Back');
  return { files, bytes: Buffer.byteLength(content), shareIntent: true };
}
async function shareAll(button, stem, interrupt = false) {
  const list = async () => (await device.shell(`run-as ${pkg} ls cache/gymbro-exports`)).toString().split(/\s+/).filter(Boolean);
  const before = await list();
  adb('logcat', '-c');
  await button.click();
  await poll(async () => ((await list()).filter(file => !before.includes(file)).length >= 2 ? true : null));
  const dump = await poll(async () => {
    await recoverSystemUi();
    const text = (await device.shell('dumpsys activity activities')).toString();
    return /mFocusedWindow=Window\{[^\n]*(?:intentresolver|ChooserActivity|ResolverActivity)/.test(text) ? text : null;
  });
  // dumpsys hides the chooser's inner intent and URIs, so the chooser's own
  // heading shows how many files it received.
  const heading = (await infoWhenReady(device, { text: /^Sharing \d+ files?$/, pkg: 'com.android.intentresolver' })).text;
  // Every file of one share is written before the sheet opens; nothing more may follow.
  const files = (await list()).filter(file => !before.includes(file));
  const starts = adb('logcat', '-d', '-s', 'ActivityTaskManager', '*:S');
  await writeFile(path.join(output, `${stem}-intent.txt`), dump);
  await writeFile(path.join(output, `${stem}-starts.txt`), starts);
  await device.screenshot({ path: path.join(output, `${stem}-share.png`) });
  const sizes = {};
  for (const file of files) {
    assert.match(file, /^[\w.-]+$/, 'Unexpected cache filename');
    sizes[file] = Buffer.byteLength((await device.shell(`run-as ${pkg} cat cache/gymbro-exports/${file}`)).toString());
    assert(sizes[file] > 0, `Export file ${file} is empty`);
  }
  if (interrupt) {
    // Home dismisses the chooser before the app stops on this AVD. Cover it
    // with Settings instead, keeping it open while MainActivity reaches STOPPED.
    await device.shell('am start -W -a android.settings.SETTINGS');
    const stopped = await poll(async () => {
      await recoverSystemUi();
      const text = (await device.shell('dumpsys activity activities')).toString();
      const main = text.split(/\n\s*\* Hist\s+#\d+:/)
        .find(block => block.includes(`mActivityComponent=${pkg}/.MainActivity`));
      return main && /\bstate=STOPPED\b/.test(main) ? text : null;
    });
    await writeFile(path.join(output, `${stem}-stopped.txt`), stopped);
    await device.screenshot({ path: path.join(output, `${stem}-stopped.png`) });
    await device.shell(`am start -W -n ${pkg}/.MainActivity`);
  } else await device.input.press('Back');
  return { files, sizes, heading, fileCount: sharedFileCount(heading), chooserStarts: countChooserStarts(starts) };
}

async function assertMarksRemainUnsaved() {
  // Answer "no" in-page to stay on the panel while checking the leave guard.
  const asked = await page.evaluate(() => {
    const original = window.confirm;
    const messages = [];
    window.confirm = message => { messages.push(message); return false; };
    try { [...document.querySelectorAll('button')].find(button => button.textContent?.trim() === 'Workout')?.click(); }
    finally { window.confirm = original; }
    return messages;
  });
  assert.deepEqual(asked, ['Discard unsaved changes?'], 'An unconfirmed Save all must leave the marks unsaved');
  await expect(page.getByRole('button', { name: 'Save all files', exact: true })).toBeVisible();
}

try {
  const fixture = await readFile('tests/fixtures/no-person.mp4');
  assert.equal(createHash('sha256').update(fixture).digest('hex'), '1c2088bb6706fd6e4594d3951f8187a2c7cedacedf321628fce539193773b802');
  if (!args.has('--skip-build')) {
    assert(process.env.npm_execpath, 'Run using npm run test:android');
    await command(process.execPath, [process.env.npm_execpath, 'run', 'mobile:sync']);
    await command('cmd.exe', ['/d', '/c', '.\\gradlew.bat assembleDebug --console=plain'], path.join(root, 'android'));
  }
  const apk = path.join(root, 'android/app/build/outputs/apk/debug/app-debug.apk');
  report.apkSha256 = createHash('sha256').update(await readFile(apk)).digest('hex');
  let connected = false;
  try { connected = adb('get-state') === 'device'; } catch { /* An unused target port is expected. */ }
  if (args.has('--attach')) {
    assert(connected, '--attach requires a running test AVD');
    assert.match(adb('emu', 'avd', 'name'), /^GymBro_Codex\r+\nOK$/);
    owned = true;
  } else {
    // Refuse offline/occupied targets too; never take over someone else's process.
    const inventory = spawnSync(adbPath, ['devices'], { env, encoding: 'utf8', windowsHide: true });
    assert.equal(inventory.status, 0, 'Cannot read cached ADB inventory');
    assert(!inventory.stdout.includes(SERIAL), `${SERIAL} occupied; use --attach only for ${AVD}`);
    try { await readFile(path.join(process.env.ANDROID_AVD_HOME, `${AVD}.ini`)); }
    catch (error) {
      if (error.code !== 'ENOENT') throw error;
      await command(path.join(process.env.JAVA_HOME, 'bin/java.exe'), ['-classpath', path.join(sdk, 'cmdline-tools/latest/lib/avdmanager-classpath.jar'), 'com.android.sdklib.tool.AvdManagerCli', 'create', 'avd', '--name', AVD, '--device', 'pixel_8', '--package', 'system-images;android-36;google_apis;x86_64'], root, 'no\n');
    }
    const log = await open(path.join(output, 'emulator.log'), 'a');
    report.emulatorGraphics = args.has('--only-appearance') ? 'swiftshader' : 'host';
    emulator = spawn(path.join(sdk, 'emulator/emulator.exe'), ['-avd', AVD, '-port', '5556', '-no-snapshot-save', '-no-snapshot-load', '-no-window', '-no-audio', '-no-boot-anim', '-gpu', report.emulatorGraphics, '-feature', '-Vulkan', '-memory', '3072', '-cores', '4'], { env, windowsHide: true, stdio: ['ignore', log.fd, log.fd] });
    emulator.on('error', error => report.warnings.push(error.message));
    emulator.on('exit', (code, signal) => { report.emulatorExit = { code, signal }; });
    owned = true;
    console.log('Waiting for dedicated emulator cold boot (up to 6 minutes)');
    await poll(() => adb('shell', 'getprop', 'sys.boot_completed') === '1', 360000);
    assert.match(adb('emu', 'avd', 'name'), /^GymBro_Codex\r+\nOK$/);
    await log.close();
  }
  console.log('Waiting for Android package manager');
  await poll(() => adb('shell', 'pm', 'path', 'android').includes('package:'), 90000);
  // Android reports boot complete before cold-start services have settled.
  // This prepares the emulator; it is outside every measured app scenario.
  await pause(15000);
  // Window animations slow System UI on the emulator and are not under test;
  // this changes only the owned GymBro_Codex AVD's own settings.
  for (const scale of ['window_animation_scale', 'transition_animation_scale', 'animator_duration_scale']) {
    adb('shell', 'settings', 'put', 'global', scale, '0');
  }
  console.log('Installing debug APK on emulator-5556');
  adb('install', '-r', apk);
  assert.match(adb('shell', 'pm', 'clear', pkg), /Success/);
  filter = await startAdbFilter();
  const devices = await _android.devices({ port: filter.port });
  assert.equal(devices.length, 1);
  [device] = devices;
  assert.equal(device.serial(), SERIAL);
  device.setDefaultTimeout(30000);
  // Initialize native automation and prepare media before attaching DevTools.
  // Driver/package setup and scanner activity can interrupt a cold WebView's
  // debug connection; neither belongs inside the app/inference scenarios.
  if (!only) {
    await device.input.press('Home');
    await device.push('tests/fixtures/no-person.mp4', '/sdcard/Download/gymbro-smoke-no-person.mp4');
    await device.shell('am broadcast -a android.intent.action.MEDIA_SCANNER_SCAN_FILE -d file:///sdcard/Download/gymbro-smoke-no-person.mp4');
    // Android 10+ may ignore that broadcast, and the picker lists Downloads from the
    // media index, so an unindexed fixture leaves the folder empty. Wait for the index.
    await poll(async () => {
      const rows = String(await device.shell("content query --uri content://media/external/downloads --projection _display_name --where \"_display_name='gymbro-smoke-no-person.mp4'\""));
      if (rows.includes('gymbro-smoke-no-person.mp4')) return true;
      await device.shell('cmd media_provider scan-volume external_primary').catch(() => {});
      return false;
    }, 90000).catch(() => { throw new Error('The synthetic fixture never appeared in the Android media index'); });
  }
  // A system ANR dialog left over from a cold start would cover the app during
  // every measured scenario, so start only once none has shown for 3 reads.
  console.log('Waiting for the Android system to settle');
  await waitForQuietSystem(async () => hasFocusedSystemUiAnr((await device.shell('dumpsys window')).toString()), recoverSystemUi);
  await device.shell(`am force-stop ${pkg}`);
  adb('logcat', '-c');
  report.webview = adb('shell', 'dumpsys', 'webviewupdate');
  await scenario(1, 'launch and Home without console errors', async () => {
    await launch();
    await expect(page.getByRole('button', { name: 'Start workout', exact: true })).toBeEnabled();
    let log;
    try {
      await poll(async () => {
        await Promise.all(consoleInspections);
        log = adb('logcat', '-d', '-s', 'Capacitor/Console:E', '*:S');
        assertStartupDiagnostics(log, report.expectedMissingSafetyCopies, report.errors);
        return true;
      }, 5000);
    } finally {
      if (log !== undefined) await writeFile(path.join(output, 'startup-console.txt'), log);
    }
    report.typeface = await page.evaluate(() => ({
      bodyFamily: getComputedStyle(document.body).fontFamily,
      faces: Array.from(document.fonts, face => ({ family: face.family, status: face.status, weight: face.weight })),
    }));
  });
  let analyzed = false;
  await scenario(2, 'local pose model and WASM initialize', async () => {
    await home();
    await page.getByRole('button', { name: 'Analyze', exact: true }).click();
    await page.getByRole('combobox', { name: 'Exercise for this analysis' }).selectOption('back-squat');
    await page.locator('input[type=file]').evaluate(input => {
      // React clears input.files in its handler. Observe the actual native File
      // in capture phase, before that cleanup; never substitute a synthetic File.
      window.__androidSmokeSelection = null;
      input.addEventListener('change', async () => {
        const file = input.files?.[0];
        if (!file) { window.__androidSmokeSelection = { error: 'No selected File' }; return; }
        try {
          const digest = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
          window.__androidSmokeSelection = { name: file.name, sha256: Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('') };
        } catch (error) { window.__androidSmokeSelection = { error: String(error) }; }
      }, { capture: true, once: true });
    });
    await page.getByRole('button', { name: 'Choose video', exact: true }).click();
    await pause(1500);
    await recoverSystemUi();
    await nativeTap({ desc: /^More(?: options)?$/ });
    await nativeTap({ text: /Browse.*/ });
    // The roots drawer slides in; a tap during the animation can miss Downloads
    // and leave the picker on Recent. Tap only once the item stops moving, then
    // confirm the fixture is listed before choosing it.
    const fixtureRow = { text: 'gymbro-smoke-no-person.mp4', pkg: 'com.google.android.documentsui' };
    await attemptVerified(async () => {
      await nativeTap({ desc: 'Show roots' });
      const downloads = await stableInfo(device, { text: 'Downloads' });
      const { x, y, width, height } = downloads.bounds;
      await device.input.tap({ x: Math.round(x + width / 2), y: Math.round(y + height / 2) });
    }, async () => infoWhenReady(device, fixtureRow, { timeout: 8000 }).then(() => true, () => false), { what: 'The Downloads folder with the synthetic fixture' });
    await device.screenshot({ path: path.join(output, 'native-picker.png') });
    await nativeTap(fixtureRow);
    await page.waitForFunction(() => window.__androidSmokeSelection !== null);
    const selected = await page.evaluate(() => { const result = window.__androidSmokeSelection; delete window.__androidSmokeSelection; return result; });
    assert.deepEqual(selected, { name: 'gymbro-smoke-no-person.mp4', sha256: createHash('sha256').update(fixture).digest('hex') }, 'Real picker must select the approved synthetic fixture');
    await expect(page.getByRole('status').filter({ hasText: 'No pose detected' })).toBeVisible({ timeout: 180000 });
    analyzed = true;
    const runtimeLog = adb('logcat', '-d', '-s', 'chromium', 'Capacitor/Console', 'Capacitor', '*:S');
    await writeFile(path.join(output, 'native-runtime.txt'), runtimeLog);
    if (/GL_INVALID_OPERATION/.test(runtimeLog)) report.warnings.push('WebGL GL_INVALID_OPERATION messages occurred during synthetic inference; positive-pose correctness is not established');
    await collectNetwork();
    for (const pattern of [/\/models\/pose_landmarker_full\.task$/, /\/wasm\/.*\.wasm$/]) {
      assert(report.resources.some(resource => pattern.test(resource.url) && resource.status === 200), `Missing successful local resource ${pattern}`);
    }
    assert.deepEqual(report.requests, [], 'Remote/write requests attempted');
    return { initializationEvidence: 'real synthetic video inference completed; no pose detected' };
  });
  await scenario(3, 'native picker video produces honest no-person outcome', async () => {
    assert(analyzed, 'Blocked by scenario 2; native video processing did not complete');
    await expect(page.getByRole('status').filter({ hasText: 'No pose detected' })).toBeVisible();
    return { fixture: 'first-party solid black, 4 seconds' };
  });
  let shareResults = {};
  // Export labels before navigation discards the deliberately session-only video.
  if (analyzed) {
    try {
      await page.getByRole('button', { name: 'Label reps', exact: true }).click();
      const slider = page.getByRole('slider', { name: 'Video position', exact: true });
      for (const [time, key] of [['1', 's'], ['1.5', 'b'], ['2', 'e']]) { await slider.fill(time); await slider.press(key); }
      await page.getByLabel('Recording ID').fill('syn-android-1');
      await page.getByLabel('Annotator nickname').fill('syn-android');
      await page.getByLabel('Consent reference').fill('synthetic-no-person-fixture');
      await page.getByLabel("I have not seen anyone else's labels for this video.").check();
      await page.getByRole('radio', { name: 'No', exact: true }).check();
      shareResults.labels = await share(page.getByRole('button', { name: 'Save labels (JSON)', exact: true }), 'labels');
      shareResults.marks = await share(page.getByRole('button', { name: 'Save marks (CSV)', exact: true }), 'marks');
      await expect(page.getByRole('button', { name: 'Save pose data (JSON)', exact: true })).toHaveCount(0);
      shareResults.pose = 'not exercised: no pose exists for the approved no-person fixture';
      await expect(page.getByLabel('Include pose data (save it on one phone only)')).toHaveCount(0);
      const all = await shareAll(page.getByRole('button', { name: 'Save all files', exact: true }), 'save-all');
      shareResults.saveAll = all;
      assert.equal(all.chooserStarts, 1, 'Save all must open exactly one chooser');
      assert.equal(all.fileCount, 2, `Chooser must receive labels and marks: ${all.heading}`);
      assert.equal(all.files.length, 2, `Expected two new cache files: ${all.files}`);
      assert(all.files.some(file => /^syn-android-1\.annotation-[0-9a-f]{32}\.json$/.test(file)), 'Labels JSON missing from Save all');
      assert(all.files.some(file => /^syn-android-1\.marks-[0-9a-f]{32}\.csv$/.test(file)), 'Marks CSV missing from Save all');
      await expect(page.getByRole('status').filter({ hasText: 'Share sheet closed; the files may not have been saved.' })).toBeVisible();
      await assertMarksRemainUnsaved();
      shareResults.interruptedSaveAll = await shareAll(page.getByRole('button', { name: 'Save all files', exact: true }), 'save-all-interrupted', true);
      await expect(page.getByRole('status').filter({ hasText: 'Share sheet closed; the files may not have been saved.' })).toBeVisible();
      await assertMarksRemainUnsaved();
    } catch (error) { shareResults.error = error.stack; }
  }
  await scenario(4, 'two manually logged sets survive force-stop', async () => {
    await relaunch();
    await home();
    await page.getByRole('button', { name: 'Start workout', exact: true }).click();
    await page.getByLabel('Workout name', { exact: true }).fill('Synthetic Android smoke');
    await page.getByLabel('Weight unit', { exact: true }).selectOption('kg');
    await page.getByRole('button', { name: 'Start workout', exact: true }).click();
    await page.getByLabel('Exercise name', { exact: true }).fill('Bench press');
    await page.getByRole('button', { name: 'Add exercise', exact: true }).click();
    let entryKeyboard;
    for (const [reps, weight] of [['8', '60.5'], ['6', '62.5']]) {
      await page.getByLabel('Reps', { exact: true }).click();
      await expect(page.getByLabel('Reps', { exact: true })).toBeFocused();
      await expect(page.locator('.app-keyboard-open')).toBeVisible();
      await expect(page.getByRole('navigation', { name: 'Main navigation', exact: true })).not.toBeVisible();
      await expect(page.getByLabel('Reps', { exact: true })).toBeInViewport({ ratio: 1 });
      await expect.poll(() => page.getByLabel('Reps', { exact: true }).evaluate(input => {
        const box = input.getBoundingClientRect();
        return document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2) === input;
      })).toBe(true);
      if (!entryKeyboard) {
        const inputMethod = adb('shell', 'dumpsys', 'input_method');
        await writeFile(path.join(output, '4-entry-input-method.txt'), inputMethod);
        entryKeyboard = await page.evaluate(() => ({
          viewportHeight: window.visualViewport?.height ?? window.innerHeight,
          innerHeight: window.innerHeight,
        }));
        await device.screenshot({ path: path.join(output, '4-entry-keyboard.png') });
      }
      await page.getByLabel('Reps', { exact: true }).fill(reps);
      await page.getByLabel('Weight (kg)', { exact: true }).fill(weight);
      await page.getByRole('button', { name: 'Log set', exact: true }).click();
      await expect(page.getByRole('form', { name: 'Log a set for Bench press', exact: true }).getByRole('status')).toContainText(`${reps} reps at ${weight} kg`);
      await expect(page.getByLabel('Reps', { exact: true })).not.toBeFocused();
      await expect(page.getByRole('navigation', { name: 'Main navigation', exact: true })).toBeVisible();
      await expect(page.getByRole('cell', { name: new RegExp(`^${weight.replace('.', '\\.') } kg`) })).toBeVisible();
    }
    await relaunch();
    await page.getByRole('button', { name: 'Resume workout', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Synthetic Android smoke', exact: true })).toBeVisible();
    for (const weight of ['60.5', '62.5']) await expect(page.getByRole('cell', { name: new RegExp(`^${weight.replace('.', '\\.') } kg`) })).toBeVisible();
    await expect(page.getByRole('row')).toHaveCount(3);
    return { entryKeyboard };
  });
  await scenario(5, 'native backup, labels, marks and pose export coverage', async () => {
    await home();
    await settings();
    await page.getByRole('button', { name: 'Backup and restore', exact: true }).click();
    shareResults.backup = await share(page.getByRole('button', { name: 'Export backup', exact: true }), 'backup');
    assert(analyzed, 'Labels/marks blocked by failed video processing');
    assert(!shareResults.error, shareResults.error);
    assert(shareResults.labels && shareResults.marks, 'Label exports were not exercised');
    return { status: 'partial', ...shareResults };
  });
  await scenario(6, 'native bars follow appearance and Dark survives relaunch', async () => {
    await home();
    await (await appearanceControl()).selectOption('light');
    await expect((await appearanceControl())).toHaveValue('light');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    report.nativeBarContrast = { light: await assertNativeBarContrast('light') };
    await device.screenshot({ path: path.join(output, '6-light.png') });
    report.nativeBackdrop = { light: await assertNativeBackdrop('light') };
    await (await appearanceControl()).selectOption('system');
    await expect((await appearanceControl())).toHaveValue('system');
    const systemTheme = await page.locator('html').getAttribute('data-theme');
    assert(['light', 'dark'].includes(systemTheme));
    report.nativeBarContrast.system = { theme: systemTheme, ...await assertNativeBarContrast(systemTheme) };
    report.nativeBackdrop.system = await assertNativeBackdrop(systemTheme);
    await (await appearanceControl()).selectOption('dark');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await expect((await appearanceControl())).toHaveValue('dark');
    report.appearanceDiagnostic = { beforeStop: await page.evaluate(() => localStorage.getItem('gymbro-ai:appearance')) };
    await relaunch();
    report.appearanceDiagnostic.afterImmediateStop = await page.evaluate(() => localStorage.getItem('gymbro-ai:appearance'));
    // Startup reads the committed native preference asynchronously. Poll only
    // after killing/restarting, never delay the force-stop to let WebView flush.
    try {
      await expect((await appearanceControl())).toHaveValue('dark');
    } catch (error) {
      report.appearanceDiagnostic.restorationError = error.message;
    }
    report.appearanceDiagnostic.restoredPreference = await (await appearanceControl()).inputValue();
    report.appearanceDiagnostic.immediateForceStop = report.appearanceDiagnostic.restoredPreference === 'dark' ? 'passed' : 'failed';
    // Reproduce a lost WebView mirror write while the native commit is intact.
    // Sample each animation frame rather than only the settled React selection.
    await page.evaluate(() => localStorage.setItem('gymbro-ai:appearance', 'light'));
    await page.addInitScript(() => {
      window.__appearanceStartupFrames = [];
      const start = performance.now();
      function sample() {
        window.__appearanceStartupFrames.push({
          ms: performance.now(), theme: document.documentElement.dataset.theme ?? null,
          content: Boolean(document.getElementById('root')?.firstChild),
          background: document.body ? getComputedStyle(document.body).backgroundColor : null,
        });
        if (performance.now() - start < 1500) requestAnimationFrame(sample);
      }
      requestAnimationFrame(sample);
    });
    const startupRecording = spawn(adbPath, ['-s', SERIAL, 'shell', 'screenrecord', '--time-limit', '8', '/sdcard/gymbro-appearance-startup.mp4'],
      { env, windowsHide: true, stdio: 'ignore' });
    const startupRecordingExit = new Promise((resolve, reject) => {
      startupRecording.once('error', reject);
      startupRecording.once('exit', code => code === 0 ? resolve() : reject(new Error(`Startup screenrecord exited ${code}`)));
    });
    // Register rejection handling immediately, even if the page reload fails.
    void startupRecordingExit.catch(() => {});
    await pause(500);
    await page.reload();
    await pause(2000);
    const startupFrames = await page.evaluate(() => window.__appearanceStartupFrames);
    await writeFile(path.join(output, 'appearance-startup-frames.json'), JSON.stringify(startupFrames, null, 2));
    await device.screenshot({ path: path.join(output, '6-native-startup.png') });
    await startupRecordingExit;
    adb('pull', '/sdcard/gymbro-appearance-startup.mp4', path.join(output, 'appearance-startup.mp4'));
    assert(startupFrames.some(frame => frame.content), 'Startup sampling must include rendered app content');
    assert(startupFrames.every(frame => frame.theme === 'dark'), 'The native saved theme must apply before the first page frame');
    assert(startupFrames.filter(frame => frame.content).every(frame => frame.background === 'rgb(5, 7, 13)'),
      'Rendered app content must use the native saved background');
    report.appearanceDiagnostic.staleMirrorFirstPaint = 'passed';
    if (report.appearanceDiagnostic.restoredPreference !== 'dark') {
      // Diagnostics do not change the failing result of the immediate-stop case.
      await (await appearanceControl()).selectOption('dark');
      await page.reload();
      report.appearanceDiagnostic.afterOrdinaryReload = await page.evaluate(() => localStorage.getItem('gymbro-ai:appearance'));
    }
    report.appearanceDiagnostic.otherImmediateChoices = {};
    for (const preference of ['light', 'system']) {
      const control = (await appearanceControl());
      await control.selectOption(preference);
      await expect(control).toHaveValue(preference);
      await relaunch();
      await expect((await appearanceControl())).toHaveValue(preference);
      report.appearanceDiagnostic.otherImmediateChoices[preference] = 'passed';
    }
    await (await appearanceControl()).selectOption('dark');
    await expect((await appearanceControl())).toHaveValue('dark');
    await device.shell('input keyevent KEYCODE_HOME');
    await pause(2000);
    await relaunch();
    report.appearanceDiagnostic.afterBackgroundedStop = await page.evaluate(() => localStorage.getItem('gymbro-ai:appearance'));
    await expect((await appearanceControl())).toHaveValue('dark');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    report.nativeBarContrast.dark = await assertNativeBarContrast('dark');
    await device.screenshot({ path: path.join(output, '6-dark.png') });
    report.nativeBackdrop.dark = await assertNativeBackdrop('dark');
    assert.equal(report.appearanceDiagnostic.immediateForceStop, 'passed', 'A changed appearance must survive immediate force-stop without a background delay');
  });
  await scenario(7, 'native back closes Settings and the intro; a dropped comma is refused, typed or inserted whole', async () => {
    // The real Android back key, not a page Escape: the app's listener must turn it into a close.
    const back = async () => { adb('shell', 'input', 'keyevent', 'KEYCODE_BACK'); await pause(500); };
    await home();
    await settings();
    const sheet = page.getByRole('dialog', { name: 'Settings', exact: true });
    await expect(sheet).toBeVisible();
    await back();
    await expect(sheet).not.toBeVisible();
    await expect(page.getByRole('button', { name: 'Settings', exact: true })).toBeFocused();
    await settings();
    await page.getByRole('button', { name: 'Show intro again', exact: true }).click();
    const intro = page.getByRole('dialog', { name: 'Welcome to GymBro AI', exact: true });
    await expect(intro).toBeVisible();
    // Let the sheet finish closing, so the Settings focus below comes from the intro alone
    // (unit tests cover a back during the sheet's close animation).
    await expect(sheet).toHaveCount(0);
    await back();
    await expect(intro).not.toBeVisible();
    // The sheet that held Show intro again is gone, so focus returns to the button that opened it.
    await expect(page.getByRole('button', { name: 'Settings', exact: true })).toBeFocused();
    // What back does with nothing open is an open product decision: record it, do not assert it.
    await back();
    const resumed = adb('shell', 'dumpsys', 'activity', 'activities').match(/topResumedActivity=.*/)?.[0] ?? null;
    const backWithNothingOpen = { topResumedActivity: resumed, appInFront: Boolean(resumed?.includes(`${pkg}/.MainActivity`)) };
    if (!backWithNothingOpen.appInFront) await relaunch();

    await home();
    const resume = page.getByRole('button', { name: 'Resume workout', exact: true });
    if (await resume.count()) await resume.click();
    else {
      await page.getByRole('button', { name: 'Start workout', exact: true }).click();
      await page.getByLabel('Workout name', { exact: true }).fill('Synthetic Android input');
      await page.getByLabel('Weight unit', { exact: true }).selectOption('kg');
      await page.getByRole('button', { name: 'Start workout', exact: true }).click();
      await page.getByLabel('Exercise name', { exact: true }).fill('Bench press');
      await page.getByRole('button', { name: 'Add exercise', exact: true }).click();
    }
    const form = page.getByRole('form', { name: 'Log a set for Bench press', exact: true });
    const weight = form.getByLabel('Weight (kg)', { exact: true });
    const dropped = form.getByRole('alert').filter({ hasText: 'A typed character was not accepted' });
    await form.getByLabel('Reps', { exact: true }).fill('8');
    await weight.fill('');
    await weight.click();
    await expect(weight).toBeFocused();
    await weight.evaluate(element => {
      const events = window.__androidSmokeInput = [];
      for (const type of ['beforeinput', 'input', 'compositionstart', 'compositionend']) element.addEventListener(type, event => events.push({ type, inputType: event.inputType, data: event.data, value: element.value }));
    });
    // Android injects these as key events; the WebView number field drops the comma with no input event.
    adb('shell', 'input', 'text', '22,5');
    await expect(weight).toHaveValue('225');
    await expect(dropped).toBeVisible();
    await expect(weight).toHaveAttribute('aria-invalid', 'true');
    await form.getByRole('button', { name: 'Log set', exact: true }).click();
    await expect(form.getByRole('alert').filter({ hasText: 'Set not saved. Retype the weight first.' })).toBeVisible();
    await expect(page.getByRole('cell', { name: /^225 kg/ })).toHaveCount(0);
    const commaEvents = await page.evaluate(() => window.__androidSmokeInput.splice(0));
    // Deleting the weight withdraws the flag; a point then saves the intended weight.
    await weight.click();
    adb('shell', 'input', 'keyevent', 'KEYCODE_MOVE_END');
    for (let key = 0; key < 3; key++) adb('shell', 'input', 'keyevent', 'KEYCODE_DEL');
    await expect(weight).toHaveValue('');
    await expect(dropped).toHaveCount(0);
    adb('shell', 'input', 'text', '22.5');
    await expect(weight).toHaveValue('22.5');
    await form.getByRole('button', { name: 'Log set', exact: true }).click();
    await expect(form.getByRole('status')).toContainText('8 reps at 22.5 kg');
    await expect(page.getByRole('cell', { name: /^22\.5 kg/ })).toBeVisible();
    const pointEvents = await page.evaluate(() => window.__androidSmokeInput.splice(0));
    // DevTools Input.insertText commits "22,5" as one insertText event, as Gboard's clipboard chip did in a text
    // field. The WebView keeps 225 and raises input, so only the check on several inserted characters can refuse it.
    const savedPoint = await page.getByRole('cell', { name: /^22\.5 kg/ }).count();
    const cdp = await page.context().newCDPSession(page);
    let insertCommaEvents, insertPointEvents, composeCommaEvents, composePointEvents;
    try {
      await weight.fill('');
      await weight.click();
      await expect(weight).toBeFocused();
      await page.evaluate(() => window.__androidSmokeInput.splice(0));
      await cdp.send('Input.insertText', { text: '22,5' });
      await expect(weight).toHaveValue('225');
      await expect(dropped).toBeVisible();
      await expect(weight).toHaveAttribute('aria-invalid', 'true');
      await form.getByRole('button', { name: 'Log set', exact: true }).click();
      await expect(form.getByRole('alert').filter({ hasText: 'Set not saved. Retype the weight first.' })).toBeVisible();
      await expect(page.getByRole('cell', { name: /^225 kg/ })).toHaveCount(0);
      insertCommaEvents = await page.evaluate(() => window.__androidSmokeInput.splice(0));
      assert.deepEqual(insertCommaEvents.filter(event => event.type === 'beforeinput').map(event => [event.inputType, event.data]),
        [['insertText', '22,5']], 'Input.insertText must reach the field as one whole-text insertion');
      // Inserting the intended weight over the whole selected value is a retype, so it withdraws the flag.
      await weight.selectText();
      await cdp.send('Input.insertText', { text: '22.5' });
      await expect(weight).toHaveValue('22.5');
      await expect(dropped).toHaveCount(0);
      await expect(weight).not.toHaveAttribute('aria-invalid', 'true');
      await form.getByRole('button', { name: 'Log set', exact: true }).click();
      await expect(form.getByRole('status')).toContainText('8 reps at 22.5 kg');
      await expect(page.getByRole('cell', { name: /^22\.5 kg/ })).toHaveCount(savedPoint + 1);
      await expect(page.getByRole('cell', { name: /^225 kg/ })).toHaveCount(0);
      insertPointEvents = await page.evaluate(() => window.__androidSmokeInput.splice(0));
      // An IME composes text and then commits it, and the field drops the comma only at the commit. DevTools
      // Input.imeSetComposition and Input.insertText replay that, so the composed text is checked once committed.
      const compose = async text => {
        await cdp.send('Input.imeSetComposition', { text, selectionStart: text.length, selectionEnd: text.length });
        await cdp.send('Input.insertText', { text });
      };
      await weight.fill('');
      await weight.click();
      await expect(weight).toBeFocused();
      await page.evaluate(() => window.__androidSmokeInput.splice(0));
      await compose('22,5');
      await expect(weight).toHaveValue('225');
      await expect(dropped).toBeVisible();
      await form.getByRole('button', { name: 'Log set', exact: true }).click();
      await expect(form.getByRole('alert').filter({ hasText: 'Set not saved. Retype the weight first.' })).toBeVisible();
      await expect(page.getByRole('cell', { name: /^225 kg/ })).toHaveCount(0);
      composeCommaEvents = await page.evaluate(() => window.__androidSmokeInput.splice(0));
      assert.ok(composeCommaEvents.some(event => event.type === 'compositionend' && event.data === '22,5'),
        'Input.imeSetComposition must reach the field as a composition');
      // Composing the intended weight over the whole selected value is a retype, so it withdraws the flag.
      await weight.selectText();
      await compose('22.5');
      await expect(weight).toHaveValue('22.5');
      await expect(dropped).toHaveCount(0);
      await form.getByRole('button', { name: 'Log set', exact: true }).click();
      await expect(form.getByRole('status')).toContainText('8 reps at 22.5 kg');
      await expect(page.getByRole('cell', { name: /^22\.5 kg/ })).toHaveCount(savedPoint + 2);
      await expect(page.getByRole('cell', { name: /^225 kg/ })).toHaveCount(0);
      composePointEvents = await page.evaluate(() => window.__androidSmokeInput.splice(0));
    } finally { await cdp.detach().catch(() => {}); }
    return { backWithNothingOpen, commaEvents, pointEvents, insertCommaEvents, insertPointEvents, composeCommaEvents,
      composePointEvents };
  });
  assert.deepEqual(report.requests, [], 'Remote/write request attempted during suite');
} catch (error) { report.fatal = error.stack ?? String(error); console.error(report.fatal); }
finally {
  await cleanup();
  report.coverageComplete = report.scenarios.length === 7 && report.scenarios.every(s => s.status === 'passed');
  report.exitCode = report.fatal || report.cleanupError || report.scenarios.some(s => s.status === 'failed') ? 1 : report.coverageComplete ? 0 : 2;
  await writeFile(path.join(output, 'report.json'), JSON.stringify(report, null, 2));
  console.log(`Report: ${path.relative(root, output)}/report.json`);
  // Partial means an explicit coverage gap, never a false all-green result.
  process.exitCode = report.exitCode;
}
