import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { DROPPED_COMMA, keys, RETYPED, type Keystroke } from '@/testDropped';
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

// Text dragged from elsewhere on the page and dropped into the field. Chromium 156 and WebKit 27.2 (Playwright, en-US)
// both carry the dragged text in beforeinput's data and keep only what the field can read; the replay sends WebKit's
// input data, which repeats that text (Chromium's carries what was kept, which the check does not read).
const drop = (strokes: readonly Keystroke[]) => keys(input(), strokes, 'insertFromDrop');

it.each([
  ['an empty field', '22,5', '225', []],
  ['the end of 5', '2,5', '525', [['5', '5']]],
] as const)('refuses a drop into %s that loses part of the dropped text: %j leaves %j', async (_start, text, kept, typed) => {
  await keys(input(), typed);
  await drop([[text, kept]]);
  expect(await blocked()).toBe(true);
});

it.each([
  ['an empty field', '22.5', '22.5', []],
  ['the end of 5', '2.5', '52.5', [['5', '5']]],
] as const)('allows a drop into %s that lands intact: %j leaves %j', async (_start, text, kept, typed) => {
  await keys(input(), typed);
  await drop([[text, kept]]);
  expect(await blocked()).toBe(false);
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

// Chromium 156 and WebKit 27.2 (Playwright, en-US): "-" typed over a selected value raises beforeinput and input with
// data "-", and the field then reports an empty value, as it does for any lone "-"; "5" next gives -5.
it('withdraws the flag once a negative number is retyped over the whole value', async () => {
  await keys(input(), DROPPED_COMMA);
  expect(await blocked()).toBe(true);
  // A lone "-" is not yet a number, so nothing shows the old value has gone.
  await keys(input(), [['-', '']]);
  expect(await blocked()).toBe(true);
  await keys(input(), [['5', '-5']]);
  expect(await blocked()).toBe(false);
});

it.each([
  ['"-5"', [['-', ''], ['5', '-5']]],
  ['"-22.5"', [['-', ''], ['2', '-2'], ['2', '-22'], ['.', '-22'], ['5', '-22.5']]],
  ['"-.5"', [['-', ''], ['.', ''], ['5', '-.5']]],
  ['".5"', [['.', ''], ['5', '.5']]],
] as const)('withdraws the flag when %s is retyped over the whole value', async (_label, strokes) => {
  await keys(input(), DROPPED_COMMA);
  await keys(input(), strokes);
  expect(await blocked()).toBe(false);
});

it('keeps the flag when a "-" typed into the flagged value leaves a number', async () => {
  // Home, then "-": the field holds -225, which still carries the lost comma.
  await keys(input(), DROPPED_COMMA);
  await keys(input(), [['-', '-225']]);
  expect(await blocked()).toBe(true);
});

it('keeps the flag when a "-" follows a character dropped from an empty field', async () => {
  // Nothing was there to retype, so ",-5" still lost its comma.
  await keys(input(), [[',', null], ['-', ''], ['5', '-5']]);
  expect(await blocked()).toBe(true);
});

it('keeps the flag when a character drops during a negative retype', async () => {
  // "-2,5" over the selection: Chromium raises no input event for the comma and keeps -25.
  await keys(input(), DROPPED_COMMA);
  await keys(input(), [['-', ''], ['2', '-2'], [',', null], ['5', '-25']]);
  expect(await blocked()).toBe(true);
});

// Chromium reports a "-" typed after or inside the flagged 225 exactly as it reports "-" over the selected 225, and
// no event shows a caret move or selection. Rows replay Chromium 156 from the flagged 225: the later keystroke lands
// beside digits that still carry the lost comma, so the field never holds only what was typed since the "-".
it.each([
  ['"-" at the end, Shift+ArrowLeft, "0"', [['-', ''], ['0', '2250']]],
  ['"-" at the end, Shift+ArrowLeft, "."', [['-', ''], ['.', '225']]],
  ['ArrowLeft, "-", Shift+ArrowLeft, "5"', [['-', ''], ['5', '2255']]],
  ['ArrowLeft, "-", ArrowLeft, "e"', [['-', ''], ['e', '22e-5']]],
  ['"-" at the end, ArrowLeft, "e", End, "2"', [['-', ''], ['e', ''], ['2', '225e-2']]],
  ['"-" at the end alone', [['-', '']]],
] as const)('keeps the flag after %s', async (_label, strokes) => {
  await keys(input(), DROPPED_COMMA);
  await keys(input(), strokes);
  expect(await blocked()).toBe(true);
});

/** One keystroke over a selection, whose input event can carry other data than its beforeinput, as Chromium's does. */
async function typeOver(data: string, kept: string, inserted: string) {
  await act(async () => {
    input().dispatchEvent(new InputEvent('beforeinput', { bubbles: true, cancelable: true, inputType: 'insertText', data }));
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input(), kept);
    input().dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: inserted }));
    for (let turn = 0; turn < 3; turn++) await new Promise(resolve => setTimeout(resolve, 0));
  });
}

// Chromium 156 (Playwright, en-US): "," or "a" typed over a selected value raises beforeinput with that character and
// then, unlike typing without a selection, an input event with data "" while the field empties. ",5" so gave 5.
it.each([',', 'a'])('flags a %j that Chromium drops while it replaces a selection', async character => {
  await keys(input(), [['5', '5']]);
  await typeOver(character, '', '');
  await keys(input(), [['5', '5']]);
  expect(await blocked()).toBe(true);
});

it('allows a "-" Chromium keeps while it replaces a selection', async () => {
  await keys(input(), [['5', '5']]);
  await typeOver('-', '', '-');
  await keys(input(), [['5', '-5']]);
  expect(await blocked()).toBe(false);
});

/**
 * One step by ArrowUp/ArrowDown or a spin button. Chromium 156 raises beforeinput as insertText with the whole stepped
 * value as data (from an empty field the value reads "0" at that moment), WebKit 27.2 with inputType "" and no data;
 * both then raise input as a plain Event, not an InputEvent. Neither engine raised anything for PageUp or PageDown.
 */
async function step(engine: 'Chromium' | 'WebKit', before: string, after: string) {
  await act(async () => {
    const set = (value: string) => Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input(), value);
    if (engine === 'Chromium' && before === '') set('0');
    input().dispatchEvent(new InputEvent('beforeinput', { bubbles: true, cancelable: true,
      ...(engine === 'Chromium' ? { inputType: 'insertText', data: after } : { inputType: '' }) }));
    set(after);
    input().dispatchEvent(new Event('input', { bubbles: true }));
    for (let turn = 0; turn < 3; turn++) await new Promise(resolve => setTimeout(resolve, 0));
  });
}

it.each(['Chromium', 'WebKit'] as const)('keeps the flag when %s steps the flagged value away and back', async engine => {
  await keys(input(), DROPPED_COMMA);
  await step(engine, '225', '226');
  expect(await blocked()).toBe(true);
  await step(engine, '226', '225');
  expect(input().value).toBe('225');
  expect(await blocked()).toBe(true);
});

it.each(['Chromium', 'WebKit'] as const)('keeps the flag when %s steps an empty field that dropped a character', async engine => {
  await keys(input(), [[',', null]]);
  await step(engine, '', '1');
  expect(await blocked()).toBe(true);
});

it.each(['Chromium', 'WebKit'] as const)('raises no flag when %s steps a value', async engine => {
  await keys(input(), TYPED_22_5);
  await step(engine, '22.5', '23.5');
  expect(await blocked()).toBe(false);
  await step(engine, '23.5', '22.5');
  await keys(input(), [['', '']], 'deleteContentBackward');
  await step(engine, '', '1');
  expect(await blocked()).toBe(false);
});

it('still withdraws the flag for a retype after a step', async () => {
  await keys(input(), DROPPED_COMMA);
  await step('Chromium', '225', '226');
  await keys(input(), RETYPED);
  expect(await blocked()).toBe(false);
});

it('keeps the flag when a paste over the whole weight loses part of the pasted number', async () => {
  await keys(input(), DROPPED_COMMA);
  await paste([['22,5', '225']]);
  expect(await blocked()).toBe(true);
});

// A number field reports no caret, and Chromium and WebKit drop a pasted point when the value already has one, so
// digits already in the field could make a lossy paste look kept. Rows replay both engines (they agree here) with
// the caret at the end, start or middle, or over the selected "2." of 22.5 or 12.5.
const TYPED_22_5: readonly Keystroke[] = [['2', '2'], ['2', '22'], ['.', '22'], ['5', '22.5']];
const TYPED_12_5: readonly Keystroke[] = [['1', '1'], ['2', '12'], ['.', '12'], ['5', '12.5']];
const TYPED = { '22.5': TYPED_22_5, '12.5': TYPED_12_5 };

it.each([
  ['22.5', 'end', '2,5', '22.525'],
  ['22.5', 'end', '2.5', '22.525'],
  ['22.5', 'start', '2,5', '2522.5'],
  ['22.5', 'start', '2.5', '2522.5'],
  ['12.5', 'end', '2,5', '12.525'],
  ['12.5', 'end', '2.5', '12.525'],
  ['12.5', 'start', '2,5', '2512.5'],
  ['12.5', 'start', '2.5', '2512.5'],
  ['22.5', 'middle', '2,5', '2225.5'],
  ['22.5', 'selected "2."', '2,5', '2255'],
  ['22.5', 'end', '5.', '22.55'],
  ['22.5', 'start', '+5', '522.5'],
] as const)('refuses a paste into %s at its %s: %j leaves %j', async (start, _place, text, kept) => {
  await keys(input(), TYPED[start]);
  await paste([[text, kept]]);
  expect(await blocked()).toBe(true);
});

it.each([
  ['22.5', 'end', ' 5 ', '22.55'],
  ['22.5', 'start', ' 5 ', '522.5'],
  ['22.5', 'middle', ' 5 ', '225.5'],
  ['22.5', 'selected "2."', '2.5', '22.55'],
  ['12.5', 'selected "2."', '5. in Chromium', '15.5'],
  ['12.5', 'selected "2."', ' 5 ', '155'],
] as const)('allows a paste into %s at its %s: %j lands intact as %j', async (start, _place, text, kept) => {
  await keys(input(), TYPED[start]);
  await paste([[text.replace(' in Chromium', ''), kept]]);
  expect(await blocked()).toBe(false);
});

it.each([
  ['5.', [['5', '5'], ['.', '5']], '25', '5.25'],
  ['-', [['-', '']], '5', '-5'],
  ['.', [['.', '']], '5', '.5'],
  ['-5.', [['-', ''], ['5', '-5'], ['.', '-5']], '2', '-5.2'],
] as const)('allows a paste after a typed %j, which the field shows but its value lacks', async (_typed, typed, text, kept) => {
  await keys(input(), typed);
  await paste([[text, kept]]);
  expect(await blocked()).toBe(false);
});

it('cannot tell "5." pasted before the point of 22.5 from "5." pasted over the selected point', async () => {
  // Both give 225.5. With no caret to read, the paste is allowed, as it was before splice checks.
  await keys(input(), TYPED_22_5);
  await paste([['5.', '225.5']]);
  expect(await blocked()).toBe(false);
});

// DevTools Input.insertText, and Gboard's clipboard chip in text fields, commit several characters as one
// insertText. Rows replay Chromium (Playwright, en-US), whose beforeinput carries the whole text even when the field
// then drops part of it and still raises input, into an empty field, after the caret at the end of 22.5, after its
// "22" (Home, then two right arrows), or over the whole selected 22.5.
const STARTS = { empty: [], 'the end of 22.5': TYPED_22_5, 'the middle of 22.5': TYPED_22_5, 'all of 22.5': TYPED_22_5 } as const;

it.each([
  ['empty', '22,5', '225'],
  ['empty', '2,5', '25'],
  ['empty', '1,000', '1000'],
  ['empty', '\u22125', '5'],
  ['the end of 22.5', '22,5', '22.5225'],
  ['the end of 22.5', '22.5', '22.5225'],
  ['the end of 22.5', '2,5', '22.525'],
  ['the end of 22.5', '+5', ''],
  ['the end of 22.5', '5.', '22.55'],
  ['the end of 22.5', '1,000', '22.51000'],
  ['the middle of 22.5', '2,5', '2225.5'],
  ['all of 22.5', '22,5', '225'],
  ['all of 22.5', '2,5', '25'],
  ['all of 22.5', 'abc', ''],
  ['all of 22.5', '1,000', '1000'],
] as const)('refuses several characters inserted at once into %s: %j leaves %j', async (start, text, kept) => {
  await keys(input(), STARTS[start]);
  await keys(input(), [[text, kept]]);
  expect(await blocked()).toBe(true);
});

it.each([
  ['empty', '22.5', '22.5'],
  ['empty', '+5', '5'],
  ['empty', '5.', '5'],
  ['empty', ' 5 ', '5'],
  ['the end of 22.5', ' 5 ', '22.55'],
  ['the middle of 22.5', '12', '2212.5'],
  ['all of 22.5', '22.5', '22.5'],
  ['all of 22.5', '+5', '5'],
  ['all of 22.5', '5.', '5'],
  ['all of 22.5', ' 5 ', '5'],
] as const)('allows several characters inserted at once into %s: %j lands intact as %j', async (start, text, kept) => {
  await keys(input(), STARTS[start]);
  await keys(input(), [[text, kept]]);
  expect(await blocked()).toBe(false);
});

it('withdraws the flag when several characters inserted over the whole weight keep the number they mean', async () => {
  await keys(input(), DROPPED_COMMA);
  await keys(input(), [['+22.5', '22.5']]);
  expect(await blocked()).toBe(false);
});

it('cannot see a comma WebKit strips from several characters inserted at once', async () => {
  // WebKit's beforeinput already carries "225" for an inserted "22,5", so nothing shows the comma was there.
  await keys(input(), [['225', '225']]);
  expect(await blocked()).toBe(false);
});

type Composed = readonly [text: string, value: string];
/** A composition's last step: the committed text, the commit's input data and the value, or a cancel ("", null). */
type Commit = readonly [text: string, data: string | null, value: string];

function set(value: string) { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input(), value); }
function inserting(type: 'beforeinput' | 'input', inputType: string, data: string | null) {
  input().dispatchEvent(new InputEvent(type, { bubbles: true, cancelable: type === 'beforeinput', inputType, data, isComposing: true }));
}
function composing(updates: readonly Composed[], [text, data, value]: Commit, selected: string) {
  input().dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true, data: selected }));
  for (const [update, shown] of updates) {
    input().dispatchEvent(new CompositionEvent('compositionupdate', { bubbles: true, data: update }));
    inserting('beforeinput', 'insertCompositionText', update);
    set(shown);
    inserting('input', 'insertCompositionText', update);
  }
  input().dispatchEvent(new CompositionEvent('compositionupdate', { bubbles: true, data: text }));
  inserting('beforeinput', 'insertCompositionText', text);
  set(value);
  inserting('input', 'insertCompositionText', data);
  input().dispatchEvent(new CompositionEvent('compositionend', { bubbles: true, data: text }));
}

/**
 * One composition as Chromium 156 raised it for CDP Input.imeSetComposition with each text, then Input.insertText to
 * commit (Playwright, en-US). Each update inserts its text, so the value reads "" while it is no number ("22,"). The
 * commit repeats the last text, and its input event carries only what the field kept: "225" for "22,5", "" for ",".
 * compositionend follows with the composed text. `selected` is the selected text the composition replaces.
 */
async function compose(updates: readonly Composed[], commit: Commit, selected = '') {
  await act(async () => {
    composing(updates, commit, selected);
    for (let turn = 0; turn < 3; turn++) await new Promise(resolve => setTimeout(resolve, 0));
  });
}

/**
 * Composes each character separately, as an IME that commits every keystroke does: [character, kept data, value].
 * While a character the field drops is composed, the value reads "".
 */
async function composeEach(characters: readonly Commit[]) {
  for (const [character, data, value] of characters) await compose([[character, data === '' ? '' : value]], [character, data, value]);
}

const COMPOSED_22_COMMA_5: readonly Commit[] = [['2', '2', '2'], ['2', '2', '22'], [',', '', '22'], ['5', '5', '225']];

it.each([
  ['each character of "22,5" into an empty field', async () => { await composeEach(COMPOSED_22_COMMA_5); }],
  ['"22,5" committed at once', async () => { await compose([['22,5', '']], ['22,5', '225', '225']); }],
  ['"22,5" grown as 2, 22, 22, and 22,5, then committed', async () => {
    await compose([['2', '2'], ['22', '22'], ['22,', ''], ['22,5', '']], ['22,5', '225', '225']);
  }],
  ['"22,5" over the whole of 225', async () => {
    await keys(input(), [['2', '2'], ['2', '22'], ['5', '225']]);
    await compose([['22,5', '']], ['22,5', '225', '225'], '225');
  }],
  ['"2,5" at the end of 22.5', async () => {
    await keys(input(), TYPED_22_5);
    await compose([['2,5', '']], ['2,5', '25', '22.525']);
  }],
  ['"," and then "5" over the whole of 5', async () => {
    await keys(input(), [['5', '5']]);
    await compose([[',', '']], [',', '', ''], '5');
    await compose([['5', '5']], ['5', '5', '5']);
  }],
])('refuses a composition that loses a character: %s', async (_label, run) => {
  await run();
  expect(await blocked()).toBe(true);
});

it.each([
  ['each character of "22.5" into an empty field', async () => {
    await composeEach([['2', '2', '2'], ['2', '2', '22'], ['.', '.', '22'], ['5', '5', '22.5']]);
  }],
  ['"22.5" committed at once', async () => { await compose([['22.5', '22.5']], ['22.5', '22.5', '22.5']); }],
  ['"22.5" grown as 2, 22, 22. and 22.5, then committed', async () => {
    await compose([['2', '2'], ['22', '22'], ['22.', '22'], ['22.5', '22.5']], ['22.5', '22.5', '22.5']);
  }],
  ['each character of "-5" into an empty field', async () => { await composeEach([['-', '-', ''], ['5', '5', '-5']]); }],
  ['"22,5" composed but "22.5" committed', async () => { await compose([['22,5', '']], ['22.5', '22.5', '22.5']); }],
  ['"5" at the end of 22.5', async () => {
    await keys(input(), TYPED_22_5);
    await compose([['5', '22.55']], ['5', '5', '22.55']);
  }],
  ['"5" composed and cancelled', async () => { await compose([['5', '5']], ['', null, '']); }],
  ['"2,5" composed and cancelled', async () => { await compose([['2,5', '']], ['', null, '']); }],
  ['"5" composed and cancelled at the end of 22.5', async () => {
    await keys(input(), TYPED_22_5);
    await compose([['5', '22.55']], ['', null, '22.5']);
  }],
])('allows a composition that lands intact: %s', async (_label, run) => {
  await run();
  expect(await blocked()).toBe(false);
});

it('withdraws the flag when a composition over the whole weight keeps the number it means', async () => {
  await keys(input(), DROPPED_COMMA);
  await compose([['22.5', '22.5']], ['22.5', '22.5', '22.5'], '225');
  expect(await blocked()).toBe(false);
});

it('keeps the flag when a composition adds to the flagged value', async () => {
  await keys(input(), DROPPED_COMMA);
  await compose([['5', '2255']], ['5', '5', '2255']);
  expect(await blocked()).toBe(true);
});

// Chromium 156: "-" composed over the whole of 225 reads as empty, then "5" gives -5. As with "-" typed beside the
// digits, nothing shows that the old digits went, and a composition is not followed keystroke by keystroke.
it('keeps the flag after "-" and "5" are composed over the flagged value', async () => {
  await keys(input(), DROPPED_COMMA);
  await compose([['-', '']], ['-', '-', ''], '225');
  await compose([['5', '-5']], ['5', '5', '-5']);
  expect(await blocked()).toBe(true);
});

it('cannot tell digits composed after an exponent from digits after a lost character', async () => {
  // Chromium 156: "5", "e", "2" composed one at a time give 5e2, but after "e" the field reads as empty, so the "2"
  // seems to have landed beside nothing. Asking for a retype is the safe side.
  await composeEach([['5', '5', '5'], ['e', 'e', ''], ['2', '2', '5e2']]);
  expect(await blocked()).toBe(true);
});

it('refuses a save made straight after a composition ends', async () => {
  await act(async () => {
    composing([['22,5', '']], ['22,5', '225', '225'], '');
    input().form!.requestSubmit();
  });
  expect(checks.at(-1)).toBe(true);
});

/**
 * Synthetic: WebKit could not be driven through an IME here. Its Editor::setComposition commits a composition in one
 * call: deleteCompositionText removes the composed text, insertFromComposition inserts the committed text, whose
 * data may already lack what the field dropped (as WebKit's insertText data does) or repeat it (as its paste data
 * does), and only then compositionend fires. A cancel inserts nothing and leaves the composed text in the field.
 * While the composed text is no number, the value is taken to read "", as in Chromium.
 */
async function composeLikeWebKit(earlier: string, text: string, during: string,
  commit: readonly [data: string, value: string] | 'cancel', selected = '') {
  await act(async () => {
    input().dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true, data: selected }));
    input().dispatchEvent(new CompositionEvent('compositionupdate', { bubbles: true, data: text }));
    inserting('beforeinput', 'insertCompositionText', text);
    set(during);
    inserting('input', 'insertCompositionText', text);
    if (commit !== 'cancel') {
      const [data, value] = commit;
      for (const [inputType, inserted, after] of [['deleteCompositionText', null, earlier], ['insertFromComposition', data, value]] as const) {
        input().dispatchEvent(new InputEvent('beforeinput', { bubbles: true, cancelable: true, inputType, data: inserted }));
        set(after);
        input().dispatchEvent(new InputEvent('input', { bubbles: true, inputType, data: inserted }));
      }
    }
    input().dispatchEvent(new CompositionEvent('compositionend', { bubbles: true, data: text }));
    for (let turn = 0; turn < 3; turn++) await new Promise(resolve => setTimeout(resolve, 0));
  });
}

it.each([
  ['the inserted data lacks the comma', '225'],
  ['the inserted data repeats the composed text', '22,5'],
])('refuses "22,5" composed the way WebKit commits it when %s (synthetic)', async (_label, data) => {
  await composeLikeWebKit('', '22,5', '', [data, '225']);
  expect(await blocked()).toBe(true);
});

it('refuses "," composed the way WebKit commits it after 22, then a typed "5" (synthetic)', async () => {
  await keys(input(), [['2', '2'], ['2', '22']]);
  await composeLikeWebKit('22', ',', '', ['', '22']);
  await keys(input(), [['5', '225']]);
  expect(await blocked()).toBe(true);
});

it('allows "22.5" composed the way WebKit commits it (synthetic)', async () => {
  await composeLikeWebKit('', '22.5', '22.5', ['22.5', '22.5']);
  expect(await blocked()).toBe(false);
});

it('withdraws the flag when "22.5" is composed the way WebKit commits it over the flagged 225 (synthetic)', async () => {
  await keys(input(), DROPPED_COMMA);
  await composeLikeWebKit('', '22.5', '22.5', ['22.5', '22.5'], '225');
  expect(await blocked()).toBe(false);
});

it('keeps the flag when a composition WebKit commits adds to the flagged value (synthetic)', async () => {
  await keys(input(), DROPPED_COMMA);
  await composeLikeWebKit('225', '5', '2255', ['5', '2255']);
  expect(await blocked()).toBe(true);
});

it('flags "." composed the way WebKit commits it after 22, as its inserted data is not trusted (synthetic)', async () => {
  // The field still reads 22 and nothing trusted shows the point was kept; asking for a retype is the safe side.
  await keys(input(), [['2', '2'], ['2', '22']]);
  await composeLikeWebKit('22', '.', '22', ['.', '22']);
  expect(await blocked()).toBe(true);
});

it.each([
  ['allows "5", which the field reads', '5', '5', false],
  ['flags "2,5", which the field cannot read', '2,5', '', true],
] as const)('checks a composition WebKit cancels with the text left in place: %s (synthetic)', async (_label, text, during, flagged) => {
  await composeLikeWebKit('', text, during, 'cancel');
  expect(input().value).toBe(during);
  expect(await blocked()).toBe(flagged);
});

it('flags a lost comma whose composition WebKit cancels with the text left in place (synthetic)', async () => {
  // Even if WebKit's update data repeated the comma, a comma is never taken as a kept partial number.
  await keys(input(), [['2', '2'], ['2', '22']]);
  await composeLikeWebKit('22', ',', '22', 'cancel');
  expect(await blocked()).toBe(true);
});
