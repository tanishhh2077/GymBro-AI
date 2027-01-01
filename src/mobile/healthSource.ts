import { Capacitor, registerPlugin } from '@capacitor/core';

/** What `ios/App/App/HealthPlugin.swift` offers. */
interface HealthPlugin {
  state(): Promise<{ available: boolean; asked: boolean }>;
  /** Shows Apple's permission sheet. It answers when the sheet closes, without saying what was allowed. */
  ask(): Promise<void>;
  read(options: { days: number }): Promise<unknown>;
}
/** Where Apple Health records come from; tests and development builds can bring their own. */
export type HealthSource = HealthPlugin;
declare global { interface Window { sormaTestHealth?: HealthSource } }

const plugin = registerPlugin<HealthPlugin>('Health');

/** Apple Health on an iPhone, and nothing anywhere else. */
export function deviceHealth(): HealthSource | null {
  if (import.meta.env.DEV && window.sormaTestHealth) return window.sormaTestHealth;
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'ios' && Capacitor.isPluginAvailable('Health') ? plugin : null;
}
