import { act, useLayoutEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { Capacitor } from '@capacitor/core';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { useAppearance, type AppearanceSettings } from './useAppearance';

const bridge = vi.hoisted(() => ({ getPreference: vi.fn(), setPreference: vi.fn() }));
vi.mock('@/mobile/nativeAppearance', () => ({ nativeAppearance: bridge }));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root;
let settings: AppearanceSettings;
function Screen() {
  const appearance = useAppearance();
  useLayoutEffect(() => { settings = appearance; });
  return <span>{appearance.preference}:{appearance.notice}</span>;
}
async function choose(value: 'dark' | 'light' | 'system') { await act(async () => settings.setPreference(value)); }
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}
beforeEach(() => {
  localStorage.clear();
  vi.spyOn(Capacitor, 'getPlatform').mockReturnValue('android');
  bridge.getPreference.mockReset().mockResolvedValue({ preference: null });
  bridge.setPreference.mockReset().mockResolvedValue(undefined);
  root = createRoot(document.createElement('div'));
});
afterEach(async () => { await act(async () => root.unmount()); vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });
async function render() { await act(async () => root.render(<Screen />)); }

it('restores the native committed choice when WebView lost its localStorage write', async () => {
  bridge.getPreference.mockResolvedValue({ preference: 'dark' });
  await render();
  expect(settings.preference).toBe('dark');
  expect(document.documentElement.dataset.theme).toBe('dark');
});
it('uses the native startup preference on the first render before the async bridge answers', async () => {
  localStorage.setItem('gymbro-ai:appearance', 'light');
  vi.stubGlobal('GymBroAppearance', { getPreference: () => 'dark' });
  bridge.getPreference.mockReturnValue(new Promise(() => {}));
  await render();
  expect(settings.preference).toBe('dark');
  expect(document.documentElement.dataset.theme).toBe('dark');
});
it('does not display a changed Android choice as saved before the disk commit completes', async () => {
  const pending = deferred<void>();
  bridge.setPreference.mockReturnValue(pending.promise);
  await render(); await choose('dark');
  expect(settings.preference).toBe('system');
  await act(async () => pending.resolve());
  expect(settings.preference).toBe('dark');
  expect(bridge.setPreference).toHaveBeenCalledWith({ preference: 'dark' });
});
it('keeps System as a preference rather than saving the resolved device color', async () => {
  await render(); await choose('system');
  expect(bridge.setPreference).toHaveBeenCalledWith({ preference: 'system' });
});
it('preserves legacy localStorage choices until explicitly changed', async () => {
  localStorage.setItem('gymbro-ai:appearance', 'light');
  await render();
  expect(settings.preference).toBe('light');
  expect(bridge.setPreference).not.toHaveBeenCalled();
});
it('ignores an older native startup read after the user chooses a new theme', async () => {
  const initial = deferred<{ preference: string }>();
  bridge.getPreference.mockReturnValue(initial.promise);
  await render(); await choose('dark');
  await act(async () => initial.resolve({ preference: 'light' }));
  expect(settings.preference).toBe('dark');
});
it('serializes writes so an older native completion cannot replace the latest choice', async () => {
  const first = deferred<void>();
  void first.promise.catch(() => {});
  bridge.setPreference.mockReturnValueOnce(first.promise);
  await render(); await choose('dark'); await choose('light');
  expect(bridge.setPreference).toHaveBeenCalledTimes(1);
  await act(async () => first.resolve());
  expect(bridge.setPreference.mock.calls).toEqual([[{ preference: 'dark' }], [{ preference: 'light' }]]);
  expect(settings.preference).toBe('light');
});
it('applies a session theme and reports failed native writes, then recovers', async () => {
  bridge.setPreference.mockRejectedValueOnce(new Error('disk unavailable'));
  await render(); await choose('dark');
  expect(settings.preference).toBe('dark');
  expect(settings.notice).toContain('this session');
  await choose('light');
  expect(settings.notice).toBe('');
});
it('reports native read failure without blocking the existing local preference', async () => {
  localStorage.setItem('gymbro-ai:appearance', 'light');
  bridge.getPreference.mockRejectedValue(new Error('read unavailable'));
  await render();
  expect(settings.preference).toBe('light');
  expect(settings.notice).toContain('this session');
});
it.each(['light', null])('bounds a never-answering read and keeps mirror %s usable', async mirror => {
  vi.useFakeTimers();
  if (mirror) localStorage.setItem('gymbro-ai:appearance', mirror);
  const initial = deferred<{ preference: string }>();
  bridge.getPreference.mockReturnValue(initial.promise);
  await render();
  await act(async () => { await vi.advanceTimersByTimeAsync(2000); });
  expect(settings.preference).toBe(mirror ?? 'system');
  expect(settings.notice).toContain('this session');
  await choose('dark');
  expect(settings.preference).toBe('dark');
  await act(async () => initial.resolve({ preference: 'light' }));
  expect(settings.preference).toBe('dark');
  await act(async () => { await vi.advanceTimersByTimeAsync(0); });
  expect(vi.getTimerCount()).toBe(0);
});
it('bounds a never-answering write without blocking the next choice', async () => {
  vi.useFakeTimers();
  const first = deferred<void>();
  bridge.setPreference.mockReturnValueOnce(first.promise);
  await render(); await choose('dark');
  await act(async () => { await vi.advanceTimersByTimeAsync(2000); });
  expect(settings.preference).toBe('dark');
  expect(settings.notice).toContain('this session');
  await choose('light');
  expect(settings.preference).toBe('light');
  expect(settings.notice).toBe('');
  await act(async () => first.resolve());
  expect(settings.preference).toBe('light');
  await act(async () => { await vi.advanceTimersByTimeAsync(0); });
  expect(vi.getTimerCount()).toBe(0);
});
it('uses a successful native commit even when the optional WebView mirror fails', async () => {
  await render();
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('blocked'); });
  await choose('dark');
  expect(settings.preference).toBe('dark');
  expect(settings.notice).toBe('');
});
it('validates native values without rewriting unknown data during a read', async () => {
  localStorage.setItem('gymbro-ai:appearance', 'light');
  bridge.getPreference.mockResolvedValue({ preference: 'LIGHT' });
  await render();
  expect(settings.preference).toBe('system');
  expect(bridge.setPreference).not.toHaveBeenCalled();
});
it('does not let an old failed write replace the newest selected theme or notice', async () => {
  const first = deferred<void>();
  void first.promise.catch(() => {});
  bridge.setPreference.mockReturnValueOnce(first.promise);
  await render(); await choose('dark'); await choose('light');
  await act(async () => first.reject(new Error('disk')));
  expect(settings.preference).toBe('light');
  expect(settings.notice).toBe('');
});
it('lets a committed Android preference work even if localStorage cannot be read', async () => {
  bridge.getPreference.mockResolvedValue({ preference: 'dark' });
  vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('blocked'); });
  await render();
  expect(settings.preference).toBe('dark');
  expect(settings.notice).toBe('');
});
it('keeps iOS on the existing localStorage path without the Android bridge', async () => {
  vi.mocked(Capacitor.getPlatform).mockReturnValue('ios');
  await render(); await choose('dark');
  expect(localStorage.getItem('gymbro-ai:appearance')).toBe('dark');
  expect(bridge.getPreference).not.toHaveBeenCalled();
  expect(bridge.setPreference).not.toHaveBeenCalled();
});
