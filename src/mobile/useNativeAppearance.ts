import { useEffect, useRef } from 'react';
import { Capacitor, SystemBars, SystemBarsStyle } from '@capacitor/core';

/** Match native bar content to the resolved app theme, including manual overrides. */
export function useNativeAppearance(theme: 'light' | 'dark') {
  const pending = useRef<Promise<void>>(Promise.resolve());
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    let current = true;
    // Serialize bridge calls so a slow older write cannot overwrite the latest
    // theme. Skip queued writes superseded by a change or component cleanup.
    pending.current = pending.current.then(async () => {
      if (!current) return;
      try {
        if (Capacitor.getPlatform() === 'android') {
          const { nativeAppearance } = await import('./nativeAppearance');
          if (!current) return;
          await nativeAppearance.setTheme({ theme });
          if (!current) return;
        }
        await SystemBars.setStyle({ style: theme === 'dark' ? SystemBarsStyle.Dark : SystemBarsStyle.Light });
      } catch {
        if (current) console.warn('Native system bar appearance could not be updated.');
      }
    });
    return () => { current = false; };
  }, [theme]);
}
