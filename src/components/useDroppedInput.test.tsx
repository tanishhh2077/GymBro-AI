import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { DROPPED_COMMA, keys, type Keystroke } from '@/testDropped';
import { useDroppedInput } from './useDroppedInput';

// Unless a row is marked synthetic, pastes replay what real Chromium and WebKit (Playwright, en-US) did with each
// text in an empty number field: beforeinput carries the clipboard text, then the field's value is what the
// browser kept. Where the engines differ, both are listed. Synthetic rows guard cases no browser was seen to produce.
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
let root: Root; let container: HTMLDivElement; let checks: boolean[];
const input = () => container.querySelector('input')!;
function Field() {
  const dropped = useDroppedInput();
  return <form aria-label="Field" onSubmit={event => { event.preventDefault(); checks.push(dropped.blocked('field')); }}>
    <input type="number" step="any" ref={dropped.watch('field')} />
  </form>;
}
/** Whether a save would be refused now, asked the way the app's save handlers ask. */
async function blocked() {
  await act(async () => { input().form!.requestSubmit(); });
  return checks.at(-1);
}
const paste = (strokes: readonly Keystroke[]) => keys(input(), strokes, 'insertFromPaste');
beforeEach(async () => {
  checks = [];
  container = document.createElement('div'); document.body.append(container); root = createRoot(container);
  await act(async () => root.render(<Field />));
});
afterEach(async () => { await act(async () => root.unmount()); container.remove(); });

it.each([
  ['22.5', '22.5'],
  ['+5', '5'],
  ['5.', '5'],
  [' 5 ', '5'],
  ['1.000', '1.000'],
  ['5e2', '5e2'],
  ['-5', '-5'],
  ['\u22125 in WebKit', '-5'],
  ['', ''],
] as const)('allows a paste of %j the field kept as the number it means', async (label, kept) => {
  await paste([[label.replace(' in WebKit', ''), kept]]);
  expect(input().value).toBe(kept);
  expect(await blocked()).toBe(false);
});

it.each([
  ['22.5 kg', '22.5'],
  ['50 lb', '50'],
  ['22,5', '225'],
  ['1,000', '1000'],
  ['\u22125 in Chromium', '5'],
  ['abc', ''],
  ['+0 (synthetic: the field keeps nothing)', ''],
  ['5. (synthetic: the field keeps nothing)', ''],
] as const)('refuses a paste of %j the field did not keep as the number it means', async (label, kept) => {
  await paste([[label.replace(/ (in Chromium|\(synthetic: .*\))$/, ''), kept]]);
  expect(await blocked()).toBe(true);
});

it('refuses a number pasted after an existing value that no longer reads as the pasted number', async () => {
  await keys(input(), [['2', '2']]);
  await paste([['5.', '25']]);
  expect(await blocked()).toBe(true);
});

it('withdraws the flag when a paste over the whole weight keeps the number it means', async () => {
  await keys(input(), DROPPED_COMMA);
  expect(await blocked()).toBe(true);
  // Select all, then paste "+22.5": the field holds 22.5, the number the pasted text means.
  await paste([['+22.5', '22.5']]);
  expect(await blocked()).toBe(false);
});

it('keeps the flag when a paste over the whole weight loses part of the pasted number', async () => {
  await keys(input(), DROPPED_COMMA);
  await paste([['22,5', '225']]);
  expect(await blocked()).toBe(true);
});
