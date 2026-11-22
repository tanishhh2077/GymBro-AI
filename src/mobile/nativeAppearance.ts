import { registerPlugin } from '@capacitor/core';

interface NativeAppearancePlugin {
  setTheme(options: { theme: 'light' | 'dark' }): Promise<void>;
}

export const nativeAppearance = registerPlugin<NativeAppearancePlugin>('NativeAppearance');
