import test from 'node:test';
import assert from 'node:assert/strict';
import { attemptVerified, hasFocusedSystemUiAnr, infoWhenReady, stableInfo, tapWhenReady, waitForQuietSystem } from './native-ui.mjs';

test('reads a native control once it is drawn and returns its info', async () => {
  let calls = 0;
  const device = { info: async () => {
    calls++;
    if (calls === 1) throw new Error('Timed out waiting for selector');
    return { text: 'Sharing 2 files' };
  } };
  assert.deepEqual(await infoWhenReady(device, { text: /^Sharing/ }, { timeout: 1000, interval: 1 }), { text: 'Sharing 2 files' });
  assert.equal(calls, 2);
});

test('only recovers a focused System UI error dialog, not retained hidden windows', () => {
  const retained = 'Window #3 Window{68baffe u0 Application Not Responding: com.android.systemui}:\n';
  assert.equal(hasFocusedSystemUiAnr(retained + 'mCurrentFocus=Window{abc u0 com.android.launcher3/.Launcher}'), false);
  assert.equal(hasFocusedSystemUiAnr(retained + 'mCurrentFocus=null'), false);
  assert.equal(hasFocusedSystemUiAnr('mCurrentFocus=Window{68baffe u0 Application Not Responding: com.android.systemui}'), true);
  assert.equal(hasFocusedSystemUiAnr('mCurrentFocus=Window{abc u0 Application Not Responding: com.gymbroai.app}'), false);
});

test('also recovers a focused ANR dialog from the Android system process', () => {
  assert.equal(hasFocusedSystemUiAnr('mCurrentFocus=Window{1a2b u0 Application Not Responding: system}'), true);
  assert.equal(hasFocusedSystemUiAnr('mCurrentFocus=Window{1a2b u0 Application Not Responding: systemfoo}'), false);
});

test('waits until the system has been free of ANR dialogs for several reads in a row', async () => {
  const dumps = ['anr', 'ok', 'anr', 'ok', 'ok', 'ok', 'ok'];
  let reads = 0, recovered = 0;
  const used = await waitForQuietSystem(async () => dumps[reads++] === 'anr', async () => { recovered++; },
    { quietReads: 3, interval: 1, timeout: 1000 });
  assert.equal(used, 6);
  assert.equal(recovered, 2);
});

test('names the unsettled system when ANR dialogs keep returning', async () => {
  await assert.rejects(
    waitForQuietSystem(async () => true, async () => {}, { quietReads: 2, interval: 1, timeout: 20 }),
    /Android system did not settle/,
  );
});

test('waits for a native selector to appear and reacquires stale references', async () => {
  let calls = 0;
  const device = { tap: async () => {
    calls++;
    if (calls === 1) throw new Error('java.lang.RuntimeException: Timed out waiting for selector');
    if (calls === 2) throw new Error('androidx.test.uiautomator.StaleObjectException');
  } };
  await tapWhenReady(device, { text: 'Downloads' }, { timeout: 1000, interval: 1 });
  assert.equal(calls, 3);
});

test('does not retry unrelated driver failures', async () => {
  let calls = 0;
  const error = new Error('Device is closed');
  await assert.rejects(tapWhenReady({ tap: async () => { calls++; throw error; } }, {}, { interval: 1 }), error);
  assert.equal(calls, 1);
});

test('absent controls fail within a finite retry budget', async () => {
  const error = new Error('Timed out waiting for selector');
  await assert.rejects(tapWhenReady({ tap: async () => { throw error; } }, {}, { timeout: 10, interval: 1 }), error);
});

test('waits until a control stops moving before returning its bounds', async () => {
  const xs = [0, 40, 80, 80];
  let calls = 0;
  const device = { info: async () => ({ bounds: { x: xs[Math.min(calls++, xs.length - 1)], y: 10, width: 50, height: 20 } }) };
  assert.deepEqual(await stableInfo(device, { text: 'Downloads' }, { timeout: 1000, interval: 1 }), { bounds: { x: 80, y: 10, width: 50, height: 20 } });
  assert.equal(calls, 4);
});

test('a control that never settles fails within its budget', async () => {
  let x = 0;
  const device = { info: async () => ({ bounds: { x: x++, y: 0, width: 1, height: 1 } }) };
  await assert.rejects(stableInfo(device, {}, { timeout: 20, interval: 1 }), /did not stop moving/);
});

test('retries a navigation once when its result is not shown, then explains', async () => {
  let attempts = 0;
  assert.equal(await attemptVerified(async () => { attempts++; }, async () => attempts === 2, { what: 'Downloads' }), 2);
  attempts = 0;
  await assert.rejects(attemptVerified(async () => { attempts++; }, async () => false, { what: 'Downloads' }), /Downloads was not shown after 2 attempts/);
  assert.equal(attempts, 2);
});

test('does not treat a control resting off screen as ready', async () => {
  const xs = [-300, -300, -120, 0, 0];
  let calls = 0;
  const device = { info: async () => ({ bounds: { x: xs[Math.min(calls++, xs.length - 1)], y: 10, width: 50, height: 20 } }) };
  assert.equal((await stableInfo(device, { text: 'Downloads' }, { timeout: 1000, interval: 1 })).bounds.x, 0);
  assert.equal(calls, 5);
});
