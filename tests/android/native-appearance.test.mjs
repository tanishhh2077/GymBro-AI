import test from 'node:test';
import assert from 'node:assert/strict';
import { readNativeBarAppearance, readNativeBarBackgrounds, readNativeBarForegrounds } from './native-appearance.mjs';

const windowDump = value => `Window #0 Window{aaa NavigationBar0}:\n appearance=LIGHT_STATUS_BARS LIGHT_NAVIGATION_BARS\n  Window #1 Window{bbb u0 com.gymbroai.app/com.gymbroai.app.MainActivity}:\n insetsFlags: appearance=${value}\n`;

test('reads only the app window, not another window with light appearance flags', () => {
  assert.deepEqual(readNativeBarAppearance(windowDump('0')), { appearance: '0', statusDark: false, navigationDark: false });
});
test('reads numeric appearance without including following fields', () => {
  assert.deepEqual(readNativeBarAppearance(windowDump('0x18 behavior=DEFAULT')), { appearance: '0x18', statusDark: true, navigationDark: true });
});
test('accepts symbolic flags and the explicit empty flags representation', () => {
  assert.equal(readNativeBarAppearance(windowDump('LIGHT_STATUS_BARS LIGHT_NAVIGATION_BARS')).statusDark, true);
  assert.equal(readNativeBarAppearance(windowDump(' behavior=DEFAULT')).statusDark, false);
});

test('reads Android 16 LayoutParams apr and its documented omitted-zero representation', () => {
  const attrs = value => windowDump('0').replace('insetsFlags: appearance=0', `mAttrs={(0,0)(fillxfill) sim={adjust=resize} ty=BASE_APPLICATION\n fl=DRAWS_SYSTEM_BAR_BACKGROUNDS\n${value}}\n Requested w=1080 h=2400`);
  assert.equal(readNativeBarAppearance(attrs(' apr=LIGHT_STATUS_BARS LIGHT_NAVIGATION_BARS\n')).statusDark, true);
  assert.deepEqual(readNativeBarAppearance(attrs('')), { appearance: '0', statusDark: false, navigationDark: false });
  assert.throws(() => readNativeBarAppearance(attrs('').replace('BACKGROUNDS\n}', 'BACKGROUNDS\n')));
});
test('rejects missing app windows, missing appearance and unknown values', () => {
  for (const dump of ['Window #0 Window{aaa StatusBar}: appearance=0', windowDump('0').replace('appearance=0', 'other=0'), windowDump('UNKNOWN')]) {
    assert.throws(() => readNativeBarAppearance(dump));
  }
});

test('samples native bar backgrounds from Android raw RGBA captures', () => {
  for (const header of [12, 16]) {
    const raw = Buffer.alloc(header + 32 * 32 * 4);
    raw.writeUInt32LE(32, 0); raw.writeUInt32LE(32, 4); raw.writeUInt32LE(1, 8);
    for (let offset = header; offset < raw.length; offset += 4) raw.set([245, 247, 251, 255], offset);
    assert.deepEqual(readNativeBarBackgrounds(raw), { status: [245, 247, 251], navigation: [245, 247, 251] });
  }
});

test('rejects unsupported or truncated native captures', () => {
  assert.throws(() => readNativeBarBackgrounds(Buffer.alloc(10)));
  const raw = Buffer.alloc(16 + 32 * 32 * 4);
  raw.writeUInt32LE(32, 0); raw.writeUInt32LE(32, 4); raw.writeUInt32LE(4, 8);
  assert.throws(() => readNativeBarBackgrounds(raw));
});

test('requires visible foreground contrast rather than accepting requested icon flags alone', () => {
  for (const background of [5, 245]) {
    const raw = Buffer.alloc(16 + 1080 * 2400 * 4, background);
    raw.writeUInt32LE(1080, 0); raw.writeUInt32LE(2400, 4); raw.writeUInt32LE(1, 8);
    assert.deepEqual(readNativeBarForegrounds(raw), { status: 0, navigation: 0 });
    const foreground = background < 128 ? 255 : 0;
    for (const [left, top] of [[80, 40], [480, 2360]]) {
      for (let y = top; y < top + 10; y++) for (let x = left; x < left + 10; x++) {
        raw.fill(foreground, 16 + (y * 1080 + x) * 4, 16 + (y * 1080 + x) * 4 + 3);
      }
    }
    assert.deepEqual(readNativeBarForegrounds(raw), { status: 100, navigation: 100 });
  }
});
