import { readFileSync } from 'node:fs';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Button, type ButtonProps } from './ui-button';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// jsdom gives import.meta.url an http scheme; Vitest runs from the repository root.
const css = readFileSync('src/index.css', 'utf8');

const variants: NonNullable<ButtonProps['variant']>[] = ['default', 'destructive', 'outline', 'secondary', 'ghost', 'link'];
const sizes: NonNullable<ButtonProps['size']>[] = ['default', 'sm', 'lg', 'icon'];

describe('Button focus ring', () => {
  let root: Root;
  let container: HTMLDivElement;
  beforeEach(() => {
    container = document.createElement('div');
    document.body.append(container);
    root = createRoot(container);
  });
  afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
  });

  // The app draws every button's keyboard focus as a 2 px accent outline (index.css). A Tailwind
  // focus-visible:outline-none is a class plus a pseudo-class, which outranks that element rule, so
  // Manage routines and the Settings rows showed only a 1 px box-shadow ring instead.
  it('leaves every variant and size to the shared 2 px accent outline', async () => {
    const shared = /button:focus-visible[^{]*\{([^}]*)\}/.exec(css)?.[1] ?? '';
    expect(shared).toMatch(/outline:\s*2px solid rgb\(var\(--accent-rgb\)\)/);
    for (const variant of variants) for (const size of sizes) {
      await act(async () => root.render(<Button variant={variant} size={size}>Save</Button>));
      const tokens = container.querySelector('button')!.className.split(/\s+/);
      const overrides = tokens.filter(token => /^(focus|focus-visible):(outline|ring)/.test(token));
      expect(overrides, `${variant} ${size}`).toEqual([]);
    }
  });
});
