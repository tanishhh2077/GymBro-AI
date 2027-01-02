import { createStore, type StoreApi } from 'zustand/vanilla';
import { askMind } from '@/core/mitraMind';
import type { MitraAsk, MitraReply } from '@/core/mitraCoach';
import { NO_MEMORY, parseMitraMemory, writeMitraMemory, type MitraMemory } from '@/core/mitraMemory';
import type { MitraDevice, PhoneAI } from '@/mobile/mitraDevice';
import { checkKey, onlineMind, OnlineError, providerOf, type OnlineProblem, type Provider } from '@/mitra/onlineMind';

export interface MitraState {
  readonly memory: MitraMemory;
  /** False when this device could not keep what was said, which then lasts until the app closes. */ readonly kept: boolean;
  readonly phone: PhoneAI;
  /** Whose AI account is connected. The key itself never leaves this module's closure. */ readonly online: Provider | null;
  /** Whether a connected key is still there after the app closes. */ readonly keepsKey: boolean;
  readonly connecting: boolean;
  readonly problem: OnlineProblem | 'shape' | 'stuck' | null;
}
export interface MitraActions {
  readonly start: () => Promise<void>;
  readonly remember: (memory: MitraMemory) => void;
  readonly connect: (key: string) => Promise<boolean>;
  readonly disconnect: () => Promise<void>;
  /** Asks the AI in use; null when there is none. */ readonly think: (ask: MitraAsk, signal?: AbortSignal) => Promise<{ reply: MitraReply; by?: Provider | 'phone' } | null>;
}
export type MitraStore = StoreApi<MitraState & MitraActions>;
/** Where an unreadable memory is put aside, so the first new note does not write over it. */
export const mitraAsideKey = (scope: string) => `gymbro-ai:mitra-unread:${scope}`;
export const mitraKey = (scope: string) => `gymbro-ai:mitra:${scope}`;

/** Mitra for one account on this device: what it was told, and the AI it may use. */
export function createMitraStore(device: MitraDevice | null, scope: string, online: { check: typeof checkKey; mind: typeof onlineMind } = { check: checkKey, mind: onlineMind }): MitraStore {
  let memory = NO_MEMORY, kept = true, unread: string | null = null, key: string | null = null, turn = 0;
  try {
    unread = window.localStorage.getItem(mitraKey(scope));
    if (unread !== null) memory = parseMitraMemory(unread);
    unread = null;
  } catch { kept = false; }
  return createStore<MitraState & MitraActions>((set, get) => ({
    memory, kept, phone: 'none', online: null, keepsKey: !!device, connecting: false, problem: null,
    start: async () => {
      if (!device) return;
      const mine = turn;
      const [state, saved] = await Promise.all([device.state().catch(() => null), device.readKey({ scope }).catch(() => null)]);
      if (state) set({ phone: state.ai });
      const provider = saved?.key ? providerOf(saved.key) : null;
      if (provider && mine === turn) { key = saved!.key!; set({ online: provider }); }
    },
    remember: next => {
      let safe = true;
      try {
        if (unread !== null) { window.localStorage.setItem(mitraAsideKey(scope), unread); unread = null; }
        window.localStorage.setItem(mitraKey(scope), writeMitraMemory(next));
      } catch { safe = false; }
      set({ memory: next, kept: safe });
    },
    connect: async typed => {
      const next = typed.trim(), provider = providerOf(next);
      if (get().connecting) return false;
      if (!provider) { set({ problem: 'shape' }); return false; }
      const mine = ++turn;
      set({ connecting: true, problem: null });
      try {
        await online.check(provider, next);
        if (mine !== turn) return false;
        let stays = false;
        if (device) try { await device.saveKey({ scope, key: next }); stays = true; } catch { /* It works until the app closes. */ }
        if (mine !== turn) { if (stays) await device!.removeKey({ scope }).catch(() => {}); return false; }
        key = next; set({ online: provider, keepsKey: stays });
        return true;
      } catch (error) { if (mine === turn) set({ problem: error instanceof OnlineError ? error.problem : 'failed' }); return false; }
      finally { if (mine === turn) set({ connecting: false }); }
    },
    disconnect: async () => {
      turn++; set({ connecting: false, problem: null });
      // A key that could not be taken out would come back when the app opens again, so it is not called gone.
      if (device) try { await device.removeKey({ scope }); } catch { set({ problem: 'stuck' }); return; }
      key = null; set({ online: null });
    },
    think: async (ask, signal) => {
      const { online: provider, phone } = get(), used = key;
      if (provider && used) {
        const { reply, byAI, failed } = await askMind(ask, 'online', online.mind(provider, used), signal);
        const problem = failed instanceof OnlineError ? failed.problem : failed ? 'failed' : null;
        if (used === key && !signal?.aborted) set({ problem });
        return { reply: problem ? { ...reply, note: PROBLEMS[problem] } : reply, ...(byAI ? { by: provider } : {}) };
      }
      if (!device || phone !== 'ready') return null;
      const { reply, byAI } = await askMind(ask, 'phone', request => device.ask({ ...request }), signal);
      return { reply, ...(byAI ? { by: 'phone' as const } : {}) };
    },
  }));
}
export const PROBLEMS: Readonly<Record<OnlineProblem | 'shape' | 'stuck', string>> = {
  stuck: 'The key could not be deleted. Try again.',
  shape: 'That doesn’t look like a key. OpenAI’s start with “sk-” and Anthropic’s with “sk-ant-”.',
  key: 'That key wasn’t accepted. Check it, or make a new one in your account.',
  money: 'Your AI account has no credit left. Add some there, then try again.',
  busy: 'Your AI account is busy. Try again in a minute.',
  offline: 'Your AI account can’t be reached. Check your connection.',
  failed: 'Your AI account didn’t work just now. Try again later.',
};
