import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Capacitor } from '@capacitor/core';

export type AppearancePreference = 'system' | 'light' | 'dark';
export interface AppearanceSettings {
  preference: AppearancePreference;
  resolved: 'light' | 'dark';
  notice: string;
  setPreference: (value: AppearancePreference) => void;
}
const KEY = 'gymbro-ai:appearance';
const QUERY = '(prefers-color-scheme: dark)';
const SESSION_NOTICE = 'Appearance applies for this session. Device settings storage is unavailable.';
// A missing bridge response must not hold every later preference behind it.
function boundedPreferenceCall<T>(operation: () => Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  return Promise.race([
    Promise.resolve().then(operation),
    new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error('Device appearance timed out.')), 2000);
    }),
  ]).finally(() => clearTimeout(timer));
}
export function isAppearancePreference(value: unknown): value is AppearancePreference {
  return value === 'system' || value === 'light' || value === 'dark';
}
function initialSelection(): { preference: AppearancePreference; notice: string } {
  if (Capacitor.getPlatform() === 'android') {
    try {
      const startup = (window as Window & { GymBroAppearance?: { getPreference(): unknown } }).GymBroAppearance?.getPreference();
      if (startup != null) return { preference: isAppearancePreference(startup) ? startup : 'system', notice: '' };
    } catch { /* The asynchronous bridge read reports failures; use the mirror now. */ }
  }
  try {
    const saved = window.localStorage.getItem(KEY);
    return { preference: isAppearancePreference(saved) ? saved : 'system', notice: '' };
  } catch {
    return { preference: 'system', notice: SESSION_NOTICE };
  }
}
function subscribeToSystem(listener: () => void) {
  const media = window.matchMedia?.(QUERY);
  media?.addEventListener('change', listener);
  return () => media?.removeEventListener('change', listener);
}
function systemIsDark() { return window.matchMedia?.(QUERY).matches ?? true; }

export function useAppearance(): AppearanceSettings {
  const [selection, setSelection] = useState(initialSelection);
  const revision = useRef(0);
  const mounted = useRef(false);
  const pending = useRef<Promise<void>>(Promise.resolve());
  useEffect(() => {
    mounted.current = true;
    let current = true;
    const openingRevision = revision.current;
    if (Capacitor.getPlatform() === 'android') {
      pending.current = boundedPreferenceCall(() => import('@/mobile/nativeAppearance').then(({ nativeAppearance }) => nativeAppearance.getPreference())).then(({ preference }) => {
        if (!current || revision.current !== openingRevision) return;
        // Absence preserves existing installs' localStorage choice. Unknown
        // native values use System without rewriting either storage on read.
        if (preference !== null) setSelection({ preference: isAppearancePreference(preference) ? preference : 'system', notice: '' });
      }).catch(() => {
        if (current && revision.current === openingRevision) setSelection(value => ({ ...value, notice: SESSION_NOTICE }));
      });
    }
    return () => { current = false; mounted.current = false; };
  }, []);
  const systemDark = useSyncExternalStore(subscribeToSystem, systemIsDark, () => true);
  const resolved = selection.preference === 'system' ? (systemDark ? 'dark' : 'light') : selection.preference;
  useLayoutEffect(() => {
    const root = document.documentElement;
    const previous = root.dataset.theme;
    const wasDark = root.classList.contains('dark');
    const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    const previousColor = meta?.content;
    root.dataset.theme = resolved;
    root.classList.toggle('dark', resolved === 'dark');
    if (meta) meta.content = resolved === 'light' ? '#f5f7fb' : '#05070d';
    return () => {
      if (previous === undefined) root.removeAttribute('data-theme'); else root.dataset.theme = previous;
      root.classList.toggle('dark', wasDark);
      if (meta && previousColor !== undefined) meta.content = previousColor;
    };
  }, [resolved]);
  function setPreference(preference: AppearancePreference) {
    const requestedRevision = ++revision.current;
    if (Capacitor.getPlatform() === 'android') {
      // WebView setItem acknowledges memory, not disk. Commit on the native
      // bridge worker before showing the new selection; never use a sleep as
      // evidence of durability. Keep writes ordered behind the initial read.
      pending.current = pending.current.then(async () => {
        let notice = '';
        try {
          await boundedPreferenceCall(async () => {
            const { nativeAppearance } = await import('@/mobile/nativeAppearance');
            await nativeAppearance.setPreference({ preference });
          });
        } catch { notice = SESSION_NOTICE; }
        if (!notice) {
          try { window.localStorage.setItem(KEY, preference); } catch { /* Native commit owns Android durability. */ }
        }
        if (mounted.current && revision.current === requestedRevision) setSelection({ preference, notice });
      });
      return;
    }
    let notice = '';
    try { window.localStorage.setItem(KEY, preference); } catch { notice = SESSION_NOTICE; }
    setSelection({ preference, notice });
  }
  return { preference: selection.preference, resolved, notice: selection.notice, setPreference };
}
