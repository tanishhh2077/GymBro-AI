import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from './ui-sheet';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('Sheet Close button focus ring', () => {
  let root: Root;
  let container: HTMLDivElement;
  beforeEach(() => {
    container = document.createElement('div');
    document.body.append(container);
    root = createRoot(container);
  });
  afterEach(async () => {
    await act(async () => root.unmount());
    document.body.replaceChildren();
  });

  // A focus: utility draws its ring after a tap or click as well, where every other control shows one only for
  // keyboard focus. Its focus:outline-none also outranked index.css's button:focus-visible rule, so keyboard focus
  // got a 2 px box-shadow ring instead of the 2 px accent outline every other button draws. The button is drawn at
  // 70% opacity, which dims an outline too, so keyboard focus brings it to full opacity as hover does.
  it('leaves keyboard focus to the shared 2 px accent outline and draws nothing on a tap', async () => {
    await act(async () => root.render(<Sheet open><SheetContent>
      <SheetTitle>Settings</SheetTitle><SheetDescription>Synthetic sheet</SheetDescription>
    </SheetContent></Sheet>));
    const close = [...document.querySelectorAll('button')].find(button => button.textContent === 'Close')!;
    expect(close.tagName).toBe('BUTTON');
    const tokens = close.className.split(/\s+/);
    expect(tokens.filter(token => /^focus:/.test(token) || /^focus-visible:(outline|ring)/.test(token))).toEqual([]);
    expect(tokens).toContain('focus-visible:opacity-100');
  });
});
