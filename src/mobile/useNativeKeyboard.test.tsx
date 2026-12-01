import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { Capacitor } from '@capacitor/core';
import { Keyboard } from '@capacitor/keyboard';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { useNativeKeyboard } from './useNativeKeyboard';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock('@capacitor/keyboard', () => ({ Keyboard: { addListener: vi.fn() } }));
let root: Root, host: HTMLDivElement;
let callbacks: Map<string, (info?: unknown) => void>;
let removals: ReturnType<typeof vi.fn>[];
function Screen() { return <output>{useNativeKeyboard() ? 'open' : 'closed'}</output>; }
beforeEach(() => {
  vi.spyOn(Capacitor, 'isNativePlatform').mockReturnValue(true);
  callbacks = new Map(); removals = [];
  vi.mocked(Keyboard.addListener).mockReset().mockImplementation(async (name, callback) => {
    callbacks.set(name, callback as (info?: unknown) => void);
    const remove = vi.fn(async () => {}); removals.push(remove); return { remove };
  });
  host = document.createElement('div'); document.body.append(host); root = createRoot(host);
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.restoreAllMocks(); });
const show = () => act(async () => root.render(<Screen />));

it('tracks actual native keyboard events without changing the browser layout', async () => {
  await show();
  expect(callbacks.has('keyboardWillShow')).toBe(true);
  await act(async () => callbacks.get('keyboardWillShow')!({ keyboardHeight: 280 }));
  expect(host.textContent).toBe('open');
  await act(async () => callbacks.get('keyboardDidHide')!());
  expect(host.textContent).toBe('closed');
  await act(async () => root.unmount());
  for (const remove of removals) expect(remove).toHaveBeenCalledTimes(1);
});

it('leaves browser runs alone', async () => {
  vi.mocked(Capacitor.isNativePlatform).mockReturnValue(false);
  await show();
  expect(Keyboard.addListener).not.toHaveBeenCalled(); expect(host.textContent).toBe('closed');
});

it('releases a listener delivered after unmount and ignores late events', async () => {
  let resolve!: (handle: { remove: () => Promise<void> }) => void;
  vi.mocked(Keyboard.addListener).mockImplementationOnce((name, callback) => {
    callbacks.set(name, callback as (info?: unknown) => void);
    return new Promise(yes => { resolve = yes; });
  });
  await show(); await act(async () => root.unmount());
  const remove = vi.fn(async () => {});
  await act(async () => { resolve({ remove }); callbacks.get('keyboardWillShow')!({ keyboardHeight: 280 }); });
  expect(remove).toHaveBeenCalledTimes(1);
  for (const settled of removals) expect(settled).toHaveBeenCalledTimes(1);
});

it('keeps the page usable if registration rejects and still releases its other listener', async () => {
  vi.mocked(Keyboard.addListener).mockRejectedValueOnce(new Error('Unavailable'));
  await show(); expect(host.textContent).toBe('closed');
  await act(async () => root.unmount());
  for (const remove of removals) expect(remove).toHaveBeenCalledTimes(1);
});
