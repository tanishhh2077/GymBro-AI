import test from 'node:test';
import assert from 'node:assert/strict';
import { tapWhenReady } from './native-ui.mjs';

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
