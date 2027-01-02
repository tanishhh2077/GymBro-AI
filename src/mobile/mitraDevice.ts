import { Capacitor, registerPlugin } from '@capacitor/core';

/** Why the iPhone's own AI can or can't answer, as Apple reports it. */
export type PhoneAI = 'ready' | 'old-phone' | 'old-ios' | 'off' | 'loading' | 'none';
/** What `ios/App/App/MitraPlugin.swift` offers. */
interface MitraPlugin {
  state(): Promise<{ ai: PhoneAI }>;
  ask(options: { instructions: string; prompt: string }): Promise<unknown>;
  /** The key lives in this iPhone's keychain, one for each account. */
  readKey(options: { scope: string }): Promise<{ key?: string }>;
  saveKey(options: { scope: string; key: string }): Promise<void>;
  removeKey(options: { scope: string }): Promise<void>;
}
export type MitraDevice = MitraPlugin;
declare global { interface Window { sormaTestMitra?: MitraDevice } }

const plugin = registerPlugin<MitraPlugin>('Mitra');

/** The iPhone's AI and keychain, and nothing anywhere else. */
export function mitraDevice(): MitraDevice | null {
  if (import.meta.env.DEV && window.sormaTestMitra) return window.sormaTestMitra;
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'ios' && Capacitor.isPluginAvailable('Mitra') ? plugin : null;
}
