import test from 'node:test';
import assert from 'node:assert/strict';
import { isMissingGuestSafetyCopy, assertStartupDiagnostics } from './startup-diagnostics.mjs';

const directory = '/data/user/0/com.gymbroai.app/files/gymbro-safety/';
const key = 'f45d9250fdf719f27d8acb4a12f71f2e';
const missing = suffix => ({ code: 'OS-PLUG-FILE-0008',
  message: `'readFile' failed because file at '${directory}${key}-${suffix}.json' does not exist.` });
const bridgeLine = '11-30 01:20:59.347  3724  3724 E Capacitor/Console: File:  - Line 330 - Msg: [object Object]';

test('recognizes only the guest safety-copy slots and hold file missing on a clean install', () => {
  for (const suffix of ['a', 'b', 'hold']) assert.equal(isMissingGuestSafetyCopy(missing(suffix)), true);
});

test('keeps unrelated paths, operations, libraries and storage failures unexpected', () => {
  const error = missing('a');
  for (const other of [null, error.message, { ...error, code: 'OS-PLUG-FILE-0005' },
    { message: error.message }, missing('c'),
    { ...error, message: error.message.replace('readFile', 'writeFile') },
    { ...error, message: error.message.replace('gymbro-safety/', 'gymbro-exports/') },
    { ...error, message: error.message.replace(key, 'a'.repeat(32)) },
    { ...error, message: error.message.replace('does not exist.', 'could not be read.') }]) {
    assert.equal(isMissingGuestSafetyCopy(other), false);
  }
});

test('reconciles native object logs with individually verified missing-file payloads', () => {
  assert.doesNotThrow(() => assertStartupDiagnostics(bridgeLine, [missing('a')], []));
  assert.doesNotThrow(() => assertStartupDiagnostics('--------- beginning of main', [], []));
});

test('fails on unexpected JavaScript errors, unmatched native errors and invalid classifications', () => {
  for (const args of [
    [bridgeLine, [], []], ['', [missing('a')], []],
    [`${bridgeLine}\n${bridgeLine}`, [missing('a')], []],
    [bridgeLine.replace('[object Object]', 'Unexpected failure'), [missing('a')], []],
    [bridgeLine, [{ ...missing('a'), code: 'other' }], []],
    ['', [], ['Uncaught application error']],
  ]) assert.throws(() => assertStartupDiagnostics(...args));
});
