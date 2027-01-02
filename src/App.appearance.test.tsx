import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { Capacitor, SystemBars } from '@capacitor/core';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { isAppearancePreference } from '@/store/useAppearance';
import { createWorkoutRepository } from '@/store/workoutRepository';
import { createWorkoutStore, type WorkoutStore } from '@/store/useWorkoutStore';
import App from './App';

vi.mock('@capacitor/core', async importOriginal => ({
  ...await importOriginal<typeof import('@capacitor/core')>(),
  SystemBars: { setStyle: vi.fn() },
}));
vi.mock('@capacitor/app', () => ({
  App: { addListener: vi.fn(async () => ({ remove: vi.fn(async () => {}) })) },
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root;
let container: HTMLDivElement;
let store: WorkoutStore;
let systemDark: boolean;
let meta: HTMLMetaElement;
const listeners = new Set<() => void>();
beforeEach(() => {
  vi.spyOn(Capacitor, 'isNativePlatform').mockReturnValue(false);
  vi.mocked(SystemBars.setStyle).mockReset().mockResolvedValue();
  localStorage.clear(); systemDark = false; listeners.clear();
  // Only the color question is under test; the window is a phone's.
  vi.stubGlobal('matchMedia', (query: string) => !query.includes('prefers-color-scheme') ? { matches: false, addEventListener() {}, removeEventListener() {} } : ({
    get matches() { return systemDark; }, media: '(prefers-color-scheme: dark)', onchange: null,
    addEventListener: (_name: string, listener: () => void) => listeners.add(listener),
    removeEventListener: (_name: string, listener: () => void) => listeners.delete(listener),
    addListener: () => {}, removeListener: () => {}, dispatchEvent: () => true,
  }));
  store = createWorkoutStore(createWorkoutRepository(new IDBFactory()));
  container = document.createElement('div'); document.body.append(container); root = createRoot(container);
  meta = document.createElement('meta'); meta.name = 'theme-color'; meta.content = '#123456'; document.head.append(meta);
});
afterEach(async () => {
  await act(async () => root.unmount());
  document.body.replaceChildren(); meta.remove(); localStorage.clear();
  vi.unstubAllGlobals(); vi.restoreAllMocks();
});
async function render() {
  await act(async () => root.render(<App workouts={store} />));
  await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="Settings"]')!.click());
  if (store.getState().busy) await act(async () => new Promise<void>(resolve => {
    const off = store.subscribe(state => { if (!state.busy) { off(); resolve(); } });
  }));
}
function selection() {
  const label = [...document.querySelectorAll('label')].find(element => element.textContent === 'Appearance');
  expect(label, 'Settings must offer an appearance choice').toBeDefined();
  return document.getElementById(label!.htmlFor) as HTMLSelectElement;
}
async function choose(value: string) {
  const select = selection();
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')!.set!.call(select, value);
    select.dispatchEvent(new Event('change', { bubbles: true }));
  });
}
async function system(dark: boolean) {
  await act(async () => { systemDark = dark; for (const listener of listeners) listener(); });
}

it('defaults to the device appearance and applies it to the root and browser chrome', async () => {
  await render();
  expect(selection().value).toBe('system');
  expect(document.documentElement.dataset.theme).toBe('light');
  expect(meta.content).toBe('#f5f7fb');
  await system(true);
  expect(document.documentElement.dataset.theme).toBe('dark');
  expect(meta.content).toBe('#05070d');
});

it('keeps native status and navigation content in contrast with resolved app appearance', async () => {
  vi.mocked(Capacitor.isNativePlatform).mockReturnValue(true);
  await render();
  // Home is black in both appearances, so the phone's own text over it stays light.
  expect(SystemBars.setStyle).toHaveBeenLastCalledWith({ style: 'DARK' });
  await act(async () => [...container.querySelectorAll<HTMLButtonElement>('nav button')].find(el => el.textContent === 'History')!.click());
  expect(container.querySelector('.app-page')).not.toBeNull();
  // So are History, Progress and Analyze.
  expect(SystemBars.setStyle).toHaveBeenLastCalledWith({ style: 'DARK' });
  // The pages behind Settings still follow the appearance. Opening one closes Settings.
  await act(async () => [...document.querySelectorAll<HTMLButtonElement>('[role="dialog"] button')].find(el => el.textContent === 'Help')!.click());
  expect(SystemBars.setStyle).toHaveBeenLastCalledWith({ style: 'LIGHT' });
  await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="Settings"]')!.click());
  await system(true);
  expect(SystemBars.setStyle).toHaveBeenLastCalledWith({ style: 'DARK' });
  await choose('light');
  expect(SystemBars.setStyle).toHaveBeenLastCalledWith({ style: 'LIGHT' });
  const calls = vi.mocked(SystemBars.setStyle).mock.calls.length;
  await system(false); await system(true);
  expect(SystemBars.setStyle).toHaveBeenCalledTimes(calls);
  await choose('system');
  expect(SystemBars.setStyle).toHaveBeenLastCalledWith({ style: 'DARK' });
});

it('keeps browser appearance independent of native system bar APIs', async () => {
  await render(); await choose('dark'); await choose('light');
  expect(SystemBars.setStyle).not.toHaveBeenCalled();
});

it('keeps a manual override through system changes and resumes following System when selected', async () => {
  await render(); await choose('dark'); await system(false);
  expect(document.documentElement.dataset.theme).toBe('dark');
  await choose('system');
  expect(document.documentElement.dataset.theme).toBe('light');
  await system(true);
  expect(document.documentElement.dataset.theme).toBe('dark');
});

it('restores the selected appearance after the app is remounted', async () => {
  await render(); await choose('dark');
  expect(localStorage.getItem('gymbro-ai:appearance')).toBe('dark');
  await act(async () => root.unmount()); root = createRoot(container);
  await render();
  expect(selection().value).toBe('dark');
  expect(document.documentElement.dataset.theme).toBe('dark');
});

it('treats an unknown saved preference as System without rewriting it during a read', async () => {
  localStorage.setItem('gymbro-ai:appearance', 'old-value');
  await render();
  expect(selection().value).toBe('system');
  expect(document.documentElement.dataset.theme).toBe('light');
  expect(localStorage.getItem('gymbro-ai:appearance')).toBe('old-value');
});

it('applies a session choice and reports a failed preference write without blocking workouts', async () => {
  await render();
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('Blocked'); });
  await choose('dark');
  expect(document.documentElement.dataset.theme).toBe('dark');
  expect(document.body.textContent).toContain('this session');
  expect(store.getState().needsReload).toBe(false);
});

it('uses System and keeps the app usable when preference storage cannot be read', async () => {
  vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('Blocked'); });
  await render();
  expect(selection().value).toBe('system');
  expect(document.documentElement.dataset.theme).toBe('light');
  expect(document.body.textContent).toContain('this session');
  expect(store.getState().loaded).toBe(true);
});

it('releases the system-change listener and restores owned document changes on unmount', async () => {
  const previous = document.documentElement.dataset.theme;
  await render(); expect(listeners.size).toBe(1);
  await act(async () => root.render(null));
  expect(listeners.size).toBe(0);
  expect(document.documentElement.dataset.theme).toBe(previous);
  expect(meta.content).toBe('#123456');
});

it('validates appearance preferences strictly in isAppearancePreference', () => {
  expect(isAppearancePreference('system')).toBe(true);
  expect(isAppearancePreference('light')).toBe(true);
  expect(isAppearancePreference('dark')).toBe(true);

  const invalid = [
    null, undefined, 0, 1, true, false, NaN, Infinity,
    {}, [], () => {}, Symbol('dark'),
    '', '   ', 'system ', ' system', ' light', 'light ', ' dark', 'dark ',
    'SYSTEM', 'System', 'LIGHT', 'Light', 'DARK', 'Dark',
    'auto', 'sepia', 'normal', 'dark\0',
    'dark'.repeat(10_000), JSON.stringify({ preference: 'dark' }),
  ];
  for (const value of invalid) {
    expect(isAppearancePreference(value), `expected ${String(value).slice(0, 20)} to be invalid`).toBe(false);
  }
});

it('treats corrupt, oversized or JSON stored values as System without rewriting them', async () => {
  const corruptValues = [
    '',
    '{"preference":"dark"}',
    '["dark"]',
    'DARK',
    'Dark',
    ' dark ',
    'auto',
    'dark\0',
    'dark'.repeat(20_000),
  ];
  for (const corrupt of corruptValues) {
    localStorage.setItem('gymbro-ai:appearance', corrupt);
    await render();
    expect(selection().value).toBe('system');
    expect(document.documentElement.dataset.theme).toBe('light');
    expect(localStorage.getItem('gymbro-ai:appearance')).toBe(corrupt);
    await act(async () => root.unmount());
    root = createRoot(container);
  }
});

it('handles QuotaExceededError when saving preference, preserves session choice and clears notice on recovery', async () => {
  await render();
  const setItemSpy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
  });
  await choose('dark');
  expect(document.documentElement.dataset.theme).toBe('dark');
  expect(meta.content).toBe('#05070d');
  expect(selection().value).toBe('dark');
  expect(document.body.textContent).toContain('Appearance applies for this session');
  expect(store.getState().needsReload).toBe(false);

  // Storage recovers: next change saves successfully and notice clears
  setItemSpy.mockRestore();
  await choose('light');
  expect(document.documentElement.dataset.theme).toBe('light');
  expect(meta.content).toBe('#f5f7fb');
  expect(selection().value).toBe('light');
  expect(localStorage.getItem('gymbro-ai:appearance')).toBe('light');
  expect(document.body.textContent).not.toContain('Appearance applies for this session');
});

it('handles SecurityError and blocked window.localStorage property access gracefully', async () => {
  const spy = vi.spyOn(window, 'localStorage', 'get').mockImplementation(() => {
    throw new DOMException('localStorage is disabled', 'SecurityError');
  });
  try {
    await render();
    expect(selection().value).toBe('system');
    expect(document.documentElement.dataset.theme).toBe('light');
    expect(document.body.textContent).toContain('Appearance applies for this session');
    expect(store.getState().loaded).toBe(true);
  } finally {
    spy.mockRestore();
  }
});

// A screen reader announces a status region when its text changes, not when the region is inserted with its text.
it('keeps the page copy of the appearance notice in one region, hidden while Settings shows its own copy', async () => {
  await render();
  const main = container.querySelector('main')!;
  const regions = [...main.querySelectorAll(':scope > [role="status"]')];
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new DOMException('full', 'QuotaExceededError'); });
  await choose('dark');
  const notice = 'Appearance applies for this session. Device settings storage is unavailable.';
  const page = [...main.querySelectorAll('[role="status"]')].find(region => region.textContent === notice);
  expect(regions).toContain(page);
  // The sheet's own region says it while the sheet is open; this copy stays out of sight and quiet.
  expect(page!.className).toBe('sr-only');
  expect(page!.getAttribute('aria-live')).toBe('off');
  await act(async () => document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
  expect(document.querySelector('[role="dialog"]')).toBeNull();
  // Closing the sheet only shows the text that was already there, so nothing is announced twice.
  expect(page!.textContent).toBe(notice);
  expect(page!.className).toBe('mb-4 text-sm text-warn');
  expect(page!.getAttribute('aria-live')).toBe('polite');
});
