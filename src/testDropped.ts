import { act } from 'react';

// A number field silently drops a character its locale cannot read. In Chromium with a point locale a typed ","
// raises beforeinput and then no input event, so "22,5" becomes 225; WebKit reports the dropped text as empty.
// jsdom cannot drop characters, so these helpers replay those event sequences on a real component.

/** A keystroke's text and what the field holds after it, or null when the field drops it (no input event). */
export type Keystroke = readonly [data: string, kept: string | null];

function press(input: HTMLInputElement, data: string, kept: string | null, inputType: string) {
  input.dispatchEvent(new InputEvent('beforeinput', { bubbles: true, cancelable: true, inputType, data }));
  if (kept === null) return;
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, kept);
  input.dispatchEvent(new InputEvent('input', { bubbles: true, inputType, data }));
}

/** Replays keystrokes one at a time, letting the hook settle and re-render after each. */
export async function keys(input: HTMLInputElement, strokes: readonly Keystroke[], inputType = 'insertText') {
  for (const [data, kept] of strokes) {
    await act(async () => {
      press(input, data, kept, inputType);
      // The hook settles a keystroke in one timer and reports it in the next; each wait is queued behind both.
      for (let turn = 0; turn < 3; turn++) await new Promise(resolve => setTimeout(resolve, 0));
    });
  }
}

/** Replays keystrokes and submits in one task, as Chromium does when queued keys and Enter run ahead of timers. */
export async function keysThenSubmit(input: HTMLInputElement, strokes: readonly Keystroke[]) {
  await act(async () => {
    for (const [data, kept] of strokes) press(input, data, kept, 'insertText');
    input.form!.requestSubmit();
  });
}

/** "22,5" typed into an empty field whose browser drops the comma: it ends up holding 225. */
export const DROPPED_COMMA: readonly Keystroke[] = [['2', '2'], ['2', '22'], [',', null], ['5', '225']];
/** "22.5" typed after selecting the whole value, which a number field shows only as the new value. */
export const RETYPED: readonly Keystroke[] = [['2', '2'], ['2', '22'], ['.', '22'], ['5', '22.5']];
