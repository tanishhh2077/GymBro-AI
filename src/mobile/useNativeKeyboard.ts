import { useEffect, useState } from 'react';
import { Capacitor, type PluginListenerHandle } from '@capacitor/core';
import { Keyboard } from '@capacitor/keyboard';

/** Use OS keyboard events; a short window alone may be landscape or split screen. */
export function useNativeKeyboard() {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    let active = true;
    const handles: PluginListenerHandle[] = [];
    const registrations = [
      Keyboard.addListener('keyboardWillShow', () => { if (active) setVisible(true); }),
      Keyboard.addListener('keyboardDidHide', () => { if (active) setVisible(false); }),
    ];
    for (const registration of registrations) void registration.then(handle => {
      if (active) handles.push(handle);
      else void handle.remove().catch(() => {});
    }).catch(() => { /* Keyboard events must not block workout entry. */ });
    return () => {
      active = false;
      for (const handle of handles) void handle.remove().catch(() => {});
    };
  }, []);
  return visible;
}
