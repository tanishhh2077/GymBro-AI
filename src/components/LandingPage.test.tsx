import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { ShowWelcomeAgain } from './LandingPage';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root;
let container: HTMLDivElement;
beforeEach(() => { container = document.createElement('div'); document.body.append(container); root = createRoot(container); });
afterEach(async () => { await act(async () => root.unmount()); container.remove(); });

const intro = { open: false, notice: '', show: () => {}, close: () => {} };
const status = () => container.querySelector('[role="status"]');

// A screen reader announces a status region when its text changes, not when the region is inserted with its text.
it('keeps the intro notice region beside Show welcome page, empty until the notice arrives in the same node', async () => {
  await act(async () => root.render(<ShowWelcomeAgain intro={intro} />));
  const region = status()!;
  expect(region.textContent).toBe('');
  expect(region.className).toBe('sr-only');
  await act(async () => root.render(<ShowWelcomeAgain intro={{ ...intro, notice: 'The welcome page may show again next time you open the app.' }} />));
  expect(status()).toBe(region);
  expect(region.textContent).toBe('The welcome page may show again next time you open the app.');
  expect(region.className).toBe('text-xs text-slate-500');
});
