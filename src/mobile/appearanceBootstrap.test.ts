import { readFileSync } from 'node:fs';
import { afterEach, expect, it, vi } from 'vitest';

const html = readFileSync('index.html', 'utf8');
function bootstrap() {
  const parsed = new DOMParser().parseFromString(html, 'text/html');
  document.head.replaceChildren(parsed.querySelector('meta[name="theme-color"]')!);
  const script = html.match(/<script id="appearance-bootstrap">([\s\S]*?)<\/script>/)?.[1];
  expect(script, 'appearance must be resolved before the module and stylesheet load').toBeDefined();
  new Function(script!)();
}
afterEach(() => {
  localStorage.clear();
  document.documentElement.removeAttribute('data-theme');
  document.head.replaceChildren();
  vi.unstubAllGlobals();
});
it('sets the document theme from native storage before React or styles load', () => {
  localStorage.setItem('gymbro-ai:appearance', 'light');
  vi.stubGlobal('GymBroAppearance', { getPreference: () => 'dark' });
  bootstrap();
  expect(document.documentElement.dataset.theme).toBe('dark');
  expect(document.documentElement.classList.contains('dark')).toBe(true);
});
it('uses the local mirror when native startup reading fails', () => {
  localStorage.setItem('gymbro-ai:appearance', 'light');
  vi.stubGlobal('GymBroAppearance', { getPreference: () => { throw new Error('unavailable'); } });
  bootstrap();
  expect(document.documentElement.dataset.theme).toBe('light');
});
it('resolves System from the live media query and rejects invalid stored values', () => {
  localStorage.setItem('gymbro-ai:appearance', 'invalid');
  vi.stubGlobal('GymBroAppearance', { getPreference: () => 'invalid' });
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
  bootstrap();
  expect(document.documentElement.dataset.theme).toBe('light');
});
