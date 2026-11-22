import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { Capacitor, SystemBars } from '@capacitor/core';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { useNativeAppearance } from './useNativeAppearance';
import { nativeAppearance } from './nativeAppearance';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock('@capacitor/core', async importOriginal => ({
  ...await importOriginal<typeof import('@capacitor/core')>(),
  SystemBars: { setStyle: vi.fn() },
}));
vi.mock('./nativeAppearance', () => ({ nativeAppearance: { setTheme: vi.fn() } }));

let root: Root;
let container: HTMLDivElement;
function Screen({ theme }: { theme: 'light' | 'dark' }) {
  useNativeAppearance(theme);
  return null;
}
async function show(theme: 'light' | 'dark') {
  await act(async () => root.render(<Screen theme={theme} />));
}
function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>(yes => { resolve = yes; });
  return { promise, resolve };
}
beforeEach(() => {
  vi.spyOn(Capacitor, 'isNativePlatform').mockReturnValue(true);
  vi.spyOn(Capacitor, 'getPlatform').mockReturnValue('android');
  vi.mocked(SystemBars.setStyle).mockReset().mockResolvedValue();
  vi.mocked(nativeAppearance.setTheme).mockReset().mockResolvedValue();
  container = document.createElement('div'); document.body.append(container);
  root = createRoot(container);
});

it('applies the Android padding background before updating native icons', async () => {
  const pending = deferred();
  vi.mocked(nativeAppearance.setTheme).mockReturnValueOnce(pending.promise);
  await show('light');
  expect(nativeAppearance.setTheme).toHaveBeenCalledWith({ theme: 'light' });
  expect(SystemBars.setStyle).not.toHaveBeenCalled();
  await act(async () => pending.resolve());
  expect(SystemBars.setStyle).toHaveBeenLastCalledWith({ style: 'LIGHT' });
});

it('uses the bundled native style API without the Android overlay on iOS', async () => {
  vi.mocked(Capacitor.getPlatform).mockReturnValue('ios');
  await show('light');
  expect(nativeAppearance.setTheme).not.toHaveBeenCalled();
  expect(SystemBars.setStyle).toHaveBeenLastCalledWith({ style: 'LIGHT' });
});

it('reports an Android background failure and permits the next theme change', async () => {
  const warning = vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.mocked(nativeAppearance.setTheme).mockRejectedValueOnce(new Error('activity closing'));
  await show('light');
  expect(warning).toHaveBeenCalledWith('Native system bar appearance could not be updated.');
  expect(SystemBars.setStyle).not.toHaveBeenCalled();
  await show('dark');
  expect(SystemBars.setStyle).toHaveBeenLastCalledWith({ style: 'DARK' });
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove(); vi.restoreAllMocks();
});

it('serializes native writes so a slow older theme cannot finish after the latest one', async () => {
  const pending = deferred();
  vi.mocked(SystemBars.setStyle).mockReturnValueOnce(pending.promise);
  await show('light'); await show('dark');
  expect(SystemBars.setStyle).toHaveBeenCalledTimes(1);
  await act(async () => pending.resolve());
  expect(SystemBars.setStyle).toHaveBeenNthCalledWith(2, { style: 'DARK' });
});

it('skips superseded themes waiting behind an in-flight native request', async () => {
  const pending = deferred();
  vi.mocked(SystemBars.setStyle).mockReturnValueOnce(pending.promise);
  await show('light'); await show('dark'); await show('light');
  await act(async () => pending.resolve());
  expect(vi.mocked(SystemBars.setStyle).mock.calls).toEqual([[{ style: 'LIGHT' }], [{ style: 'LIGHT' }]]);
});

it('does not start a queued native update after the component unmounts', async () => {
  const pending = deferred();
  vi.mocked(SystemBars.setStyle).mockReturnValueOnce(pending.promise);
  await show('light'); await show('dark');
  await act(async () => root.render(null));
  await act(async () => pending.resolve());
  expect(SystemBars.setStyle).toHaveBeenCalledTimes(1);
});

it.each(['reject', 'throw'])('handles a native %s without preventing a later theme update', async failure => {
  const warning = vi.spyOn(console, 'warn').mockImplementation(() => {});
  if (failure === 'reject') vi.mocked(SystemBars.setStyle).mockRejectedValueOnce(new Error('bridge unavailable'));
  else vi.mocked(SystemBars.setStyle).mockImplementationOnce(() => { throw new Error('bridge unavailable'); });
  await show('light');
  expect(warning).toHaveBeenCalledWith('Native system bar appearance could not be updated.');
  await show('dark');
  expect(SystemBars.setStyle).toHaveBeenLastCalledWith({ style: 'DARK' });
});
