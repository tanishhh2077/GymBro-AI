import { act, StrictMode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { EnduranceScreen } from './EnduranceScreen';

// React's development StrictMode runs the screen's sign-in check twice on first mount: setup, cleanup, setup. The
// cleanup's abort must end only the replaced check, and the screen must accept actions once the second check ends.
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const athlete = { id: 1, email: 'synthetic@example.test' };
const activity = {
  id: 11, name: 'Synthetic easy run', sport: 'run', started_at: '2026-09-17T12:00:00Z',
  source_filename: 'synthetic.gpx', distance_m: 1000,
};
const imported = { ...activity, id: 12, name: 'Imported synthetic run', source_filename: 'synthetic-import.gpx' };

function json(value: unknown, status = 200) {
  return new Response(JSON.stringify(value), { status, headers: { 'Content-Type': 'application/json' } });
}

let root: Root;
let container: HTMLDivElement;
const checks: Array<{ signal: AbortSignal; reply: (response: Response) => void }> = [];
const paths: string[] = [];

beforeEach(() => {
  checks.length = 0;
  paths.length = 0;
  // Only the external network is replaced; the sign-in checks wait until the test answers them.
  vi.stubGlobal('fetch', vi.fn((input: string, options?: RequestInit) => {
    paths.push(input);
    if (input === '/vega-api/auth/me') {
      return new Promise<Response>((resolve, reject) => {
        const signal = options!.signal!;
        signal.addEventListener('abort', () => reject(signal.reason));
        checks.push({ signal, reply: resolve });
      });
    }
    if (input === '/vega-api/auth/login') return Promise.resolve(json(athlete));
    if (input === '/vega-api/activities') return Promise.resolve(json([activity]));
    if (input === '/vega-api/activities/import') {
      return Promise.resolve(json({ results: [{ file: imported.source_filename, status: 'imported', message: null, warnings: [], activity: imported }] }));
    }
    return Promise.reject(new Error(`Unexpected request: ${input}`));
  }));
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

function button(name: string): HTMLButtonElement {
  const found = [...container.querySelectorAll('button')].find(element => element.textContent?.trim() === name);
  if (!found) throw new Error(`Missing button: ${name}`);
  return found;
}
// The pending message; an import result is a status region too.
const status = () => container.querySelector('p[role="status"]')?.textContent ?? '';

function submitSignIn() {
  const form = container.querySelector('form')!;
  (form.elements.namedItem('email') as HTMLInputElement).value = athlete.email;
  (form.elements.namedItem('password') as HTMLInputElement).value = 'synthetic password';
  form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
}

it('ends the replayed sign-in check and then signs in, imports and refreshes', async () => {
  await act(async () => root.render(<StrictMode><EnduranceScreen /></StrictMode>));
  expect(checks).toHaveLength(2);
  expect(checks[0].signal.aborted).toBe(true);
  expect(checks[1].signal.aborted).toBe(false);
  expect(status()).toBe('Checking Vega sign-in…');
  expect(button('Sign in to Vega').disabled).toBe(true);
  // A submit that reaches the form while the check runs starts nothing.
  await act(async () => submitSignIn());
  expect(paths.filter(path => path === '/vega-api/auth/login')).toHaveLength(0);

  await act(async () => checks[1].reply(new Response(null, { status: 401 })));
  expect(status()).toBe('');
  expect(container.querySelector('[role="alert"]')).toBeNull();
  expect(button('Sign in to Vega').disabled).toBe(false);

  await act(async () => submitSignIn());
  expect(container.textContent).toContain(athlete.email);
  expect(container.textContent).toContain(activity.name);
  expect(status()).toBe('');

  const picker = container.querySelector<HTMLInputElement>('#vega-watch-file')!;
  Object.defineProperty(picker, 'files', { configurable: true, value: [new File(['<gpx/>'], imported.source_filename)] });
  await act(async () => picker.dispatchEvent(new Event('change', { bubbles: true })));
  await act(async () => button('Import to Vega').click());
  expect(container.textContent).toContain('Imported: ' + imported.source_filename);
  expect(container.textContent).toContain(imported.name);

  await act(async () => button('Refresh activities').click());
  expect(status()).toBe('');
  expect(button('Refresh activities').disabled).toBe(false);
  expect(paths.filter(path => path === '/vega-api/activities')).toHaveLength(3);
  expect(container.querySelector('[role="alert"]')).toBeNull();
});

// A screen reader announces a status region when its content changes, not when the region is inserted with it.
it('says progress and an import result in regions that were already on the screen', async () => {
  await act(async () => root.render(<EnduranceScreen />));
  const progress = container.querySelector('p[role="status"]')!;
  expect(progress.textContent).toBe('Checking Vega sign-in…');
  await act(async () => checks[0].reply(new Response(null, { status: 401 })));
  expect(container.querySelector('p[role="status"]')).toBe(progress);
  expect(progress.textContent).toBe('');
  expect(progress.className).toBe('sr-only');
  await act(async () => submitSignIn());
  expect(container.querySelector('p[role="status"]')).toBe(progress);
  const result = container.querySelector('div[role="status"]')!;
  expect(result.textContent).toBe('');
  expect(result.className).toBe('sr-only');
  const picker = container.querySelector<HTMLInputElement>('#vega-watch-file')!;
  Object.defineProperty(picker, 'files', { configurable: true, value: [new File(['<gpx/>'], imported.source_filename)] });
  await act(async () => picker.dispatchEvent(new Event('change', { bubbles: true })));
  await act(async () => button('Import to Vega').click());
  expect(container.querySelector('div[role="status"]')).toBe(result);
  expect(result.textContent).toBe('Imported: ' + imported.source_filename);
  expect(result.className).toBe('break-words text-sm text-slate-300');
  expect(container.querySelector('p[role="status"]')).toBe(progress);
});
