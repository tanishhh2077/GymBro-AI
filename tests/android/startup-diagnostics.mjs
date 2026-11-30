import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';

// Match D-070's three guest files only. Other libraries and exports are not
// exercised by this synthetic startup and must keep failing the smoke test.
const key = createHash('sha256').update('gymbro-workouts').digest('hex').slice(0, 32);
const missingMessages = new Set(['/data/user/0/', '/data/data/'].flatMap(parent =>
  ['a', 'b', 'hold'].map(slot => `'readFile' failed because file at '${parent}com.gymbroai.app/files/gymbro-safety/${key}-${slot}.json' does not exist.`)));

export function isMissingGuestSafetyCopy(error) {
  return error !== null && typeof error === 'object' && error.code === 'OS-PLUG-FILE-0008' && missingMessages.has(error.message);
}

export function assertStartupDiagnostics(log, expected, unexpected) {
  assert.deepEqual(unexpected, [], 'Unexpected WebView console errors');
  assert(expected.every(isMissingGuestSafetyCopy), 'Unverified startup diagnostic');
  const lines = log.split(/\r?\n/).filter(line => /\bE Capacitor\/Console:/.test(line));
  // Native logcat flattens these payloads to [object Object]. Require a matching
  // structured DevTools payload for every line; never whitelist that text alone.
  assert.equal(lines.length, expected.length, log);
  assert(lines.every(line => /\bE Capacitor\/Console: File:  - Line \d+ - Msg: \[object Object\]$/.test(line)), log);
}
