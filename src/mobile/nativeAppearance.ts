import { registerPlugin } from '@capacitor/core';

interface NativeAppearancePlugin {
  setTheme(options: { theme: 'light' | 'dark' }): Promise<void>;
  getPreference(): Promise<{ preference: string | null }>;
  setPreference(options: { preference: 'system' | 'light' | 'dark' }): Promise<void>;
}

export const nativeAppearance = registerPlugin<NativeAppearancePlugin>('NativeAppearance');
