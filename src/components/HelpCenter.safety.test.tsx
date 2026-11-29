import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { HelpCenter } from './HelpCenter';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let container: HTMLDivElement;
let root: Root;
beforeEach(() => { container = document.createElement('div'); document.body.append(container); root = createRoot(container); });
afterEach(() => { act(() => root.unmount()); container.remove(); });

it('explains the safety copy, its limit and the rescue file under Backup and restore', () => {
  act(() => root.render(<HelpCenter onClose={() => {}} />));
  const input = container.querySelector('input')!;
  const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
  act(() => { setValue.call(input, 'safety copy'); input.dispatchEvent(new Event('input', { bubbles: true })); });
  expect(container.textContent).toContain('Backup and restore');
  expect(container.textContent).toContain('Deleting the app deletes the copy too');
  expect(container.textContent).toContain('save the unreadable data as a file');
});
