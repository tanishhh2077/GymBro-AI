import { createStore, type StoreApi } from 'zustand/vanilla';
import { MOST_SQUATS, parseSquats, writeSquats, type KeptSquat } from '@/core/keptSquats';

export type SquatProblem = 'unreadable' | 'full' | 'refused';
export interface SquatState {
  readonly squats: readonly KeptSquat[];
  readonly problem: SquatProblem | null;
  /** Saves one; false when it could not, with the reason in `problem`. */ readonly keep: (squat: KeptSquat) => boolean;
  readonly remove: (id: string) => boolean;
  /** Deletes everything kept, also what could not be read. */ readonly clear: () => void;
}
export type SquatStore = StoreApi<SquatState>;
export const squatKey = (scope: string) => `gymbro-ai:squats:${scope}`;

/** The squats one account kept on this device. They are never uploaded, synced or put in a backup. */
export function createSquatStore(scope: string): SquatStore {
  const read = () => { const raw = window.localStorage.getItem(squatKey(scope)); return raw === null ? [] : parseSquats(raw); };
  return createStore<SquatState>(set => {
    // Another window may have kept one since, so each change starts from what is stored now.
    const change = (next: (squats: readonly KeptSquat[]) => readonly KeptSquat[]) => {
      let squats: readonly KeptSquat[];
      try { squats = read(); } catch { set({ problem: 'unreadable' }); return false; }
      const changed = next(squats);
      if (changed.length > MOST_SQUATS) { set({ squats, problem: 'full' }); return false; }
      try { window.localStorage.setItem(squatKey(scope), writeSquats(changed)); } catch { set({ squats, problem: 'refused' }); return false; }
      set({ squats: changed, problem: null }); return true;
    };
    let squats: readonly KeptSquat[] = [], problem: SquatProblem | null = null;
    try { squats = read(); } catch { problem = 'unreadable'; }
    return { squats, problem,
      keep: squat => change(all => [...all.filter(other => other.id !== squat.id), squat]),
      remove: id => change(all => all.filter(other => other.id !== id)),
      clear: () => { try { window.localStorage.removeItem(squatKey(scope)); set({ squats: [], problem: null }); } catch { set({ problem: 'refused' }); } } };
  });
}
