import { createStore, type StoreApi } from 'zustand/vanilla';
import { parseHealthReading, type HealthReading } from '@/core/health';
import { isSleepNeed } from '@/core/sleepEnergy';
import type { HealthSource } from '@/mobile/healthSource';

/** Long enough for every trend the app shows. */
export const HEALTH_DAYS = 90;
/** Coming back to the app sooner than this shows what is already there. */
const FRESH = 5 * 60_000;

/** `signed`: this copy of the app was installed without the Health permission. `locked`: the iPhone was locked. */
export type HealthProblem = 'signed' | 'locked' | 'failed';
export interface HealthState {
  /** Whether this device has Apple Health; null until it has answered. */ readonly available: boolean | null;
  /** The person turned it on here. What iOS lets the app see is a separate answer that iOS does not tell. */ readonly on: boolean;
  readonly busy: boolean;
  readonly reading: HealthReading | null;
  readonly problem: HealthProblem | null;
  /** The sleep the person set as their own need, in milliseconds; null while the usual one for their age applies. */ readonly sleepNeed: number | null;
}
export interface HealthActions {
  /** Finds out whether Health is there and reads it if it is on. Safe to call again. */ readonly start: () => Promise<void>;
  /** Shows Apple's sheet and reads. */ readonly connect: () => Promise<void>;
  /** Reads again when what is shown has aged. */ readonly refresh: () => Promise<void>;
  /** Forgets the numbers and stops reading. Only the Health app can take the permission back. */ readonly disconnect: () => void;
  readonly setSleepNeed: (need: number) => void;
}
export type HealthStore = StoreApi<HealthState & HealthActions>;

export const healthKey = (scope: string) => `gymbro-ai:apple-health:${scope}`;
function remembered(scope: string): boolean { try { return window.localStorage.getItem(healthKey(scope)) === 'on'; } catch { return false; } }
function remember(scope: string, on: boolean) {
  try { if (on) window.localStorage.setItem(healthKey(scope), 'on'); else window.localStorage.removeItem(healthKey(scope)); } catch { /* It lasts until the app closes. */ }
}
export const sleepNeedKey = (scope: string) => `gymbro-ai:sleep-need:${scope}`;
function savedNeed(scope: string): number | null {
  try { const need = Number(window.localStorage.getItem(sleepNeedKey(scope))); return isSleepNeed(need) ? need : null; } catch { return null; }
}
function problemOf(error: unknown): HealthProblem {
  const code = (error as { code?: unknown } | null)?.code;
  return code === 'NOT_SIGNED' ? 'signed' : code === 'LOCKED' ? 'locked' : 'failed';
}

/**
 * Apple Health for one account on this device. Only the choice to use it and the sleep need the person set are remembered. The records stay in memory:
 * Apple does not allow them in iCloud, and anything saved on the iPhone would go into its iCloud backup.
 */
export function createHealthStore(source: HealthSource | null, scope: string, now: () => number = Date.now): HealthStore {
  // A reading that was under way when the person turned Health off must not bring the numbers back.
  let turn = 0;
  return createStore<HealthState & HealthActions>((set, get) => {
    async function read(mine: number) {
      try {
        const reading = parseHealthReading(await source!.read({ days: HEALTH_DAYS }));
        if (mine === turn) set({ reading, problem: null });
      } catch (error) {
        if (mine === turn) set({ problem: problemOf(error) });
      }
    }
    async function run(work: (mine: number) => Promise<void>) {
      if (!source || get().busy) return;
      const mine = ++turn;
      set({ busy: true });
      await work(mine);
      if (mine === turn) set({ busy: false });
    }
    return {
      available: source ? null : false, on: !!source && remembered(scope), busy: false, reading: null, problem: null, sleepNeed: savedNeed(scope),
      start: () => run(async mine => {
        try {
          const { available } = await source!.state();
          if (mine !== turn) return;
          set({ available, on: available && get().on });
          if (!available) return;
        } catch (error) { if (mine === turn) set({ available: true, problem: problemOf(error) }); return; }
        if (get().on) await read(mine);
      }),
      connect: () => run(async mine => {
        set({ problem: null });
        try { await source!.ask(); } catch (error) { if (mine === turn) set({ problem: problemOf(error) }); return; }
        if (mine !== turn) return;
        remember(scope, true); set({ on: true });
        await read(mine);
      }),
      refresh: async () => {
        const { on, reading, problem } = get();
        if (!on || (reading && !problem && !reading.failed.length && now() - reading.readAt < FRESH && new Date(reading.readAt).toDateString() === new Date(now()).toDateString())) return;
        await run(read);
      },
      disconnect: () => { turn++; remember(scope, false); set({ on: false, busy: false, reading: null, problem: null }); },
      setSleepNeed: need => {
        if (!isSleepNeed(need)) return;
        set({ sleepNeed: need });
        try { window.localStorage.setItem(sleepNeedKey(scope), String(need)); } catch { /* It lasts until the app closes. */ }
      },
    };
  });
}
