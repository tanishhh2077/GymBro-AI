import { Directory, Encoding } from '@capacitor/filesystem';
import { createSafetyCopy, parseSafetyCopy, safetyCopyDecision, safetyCopyPaths, type SafetyCopy } from '@/core/safetyCopy';
import type { WorkoutData } from '@/types/workout';

/** The part of @capacitor/filesystem the keeper uses, so tests can supply a fake. */
export interface SafetyCopyFs {
  readFile(options: { path: string; directory: Directory; encoding: Encoding }): Promise<{ data: string | Blob }>;
  writeFile(options: { path: string; directory: Directory; data: string; encoding: Encoding; recursive: boolean }): Promise<unknown>;
}
export interface SafetyCopyKeeper {
  /** Reads the copy and decides. Returns the copy to offer, or null when writes may start. */
  start: (current: WorkoutData) => Promise<SafetyCopy | null>;
  /** Writes may start after the person restored from the copy or chose to replace it. */
  allowWrites: () => void;
  /** Coalesces saves: one write a few seconds after the last change. */
  schedule: (data: WorkoutData) => void;
  /** Writes any pending change now, for example when the app goes to the background. */
  flush: () => Promise<void>;
  /** Flushes, then stops. */
  dispose: () => Promise<void>;
}

interface Slot { index: 0 | 1; copy: SafetyCopy }

export function createSafetyCopyKeeper({ fs, libraryName, now = Date.now, delayMs = 3000, onError }: {
  fs: SafetyCopyFs; libraryName: string; now?: () => number; delayMs?: number; onError?: (message: string) => void;
}): SafetyCopyKeeper {
  const paths = safetyCopyPaths(libraryName);
  let allowed = false, stopped = false, reported = false;
  // After an offer is resolved the new library can have a lower revision than the old
  // copy, so the first write replaces both slots; otherwise the old copy would win at the
  // next launch and the offer would return.
  let supersede = false;
  let lastSlot: 0 | 1 | null = null, lastRevision = -1;
  let pending: WorkoutData | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let chain: Promise<void> = Promise.resolve();
  const report = (message: string) => { if (!reported) { reported = true; onError?.(message); } };

  async function readSlot(index: 0 | 1): Promise<Slot | null> {
    try {
      const { data } = await fs.readFile({ path: paths[index], directory: Directory.Library, encoding: Encoding.UTF8 });
      return typeof data === 'string' ? { index, copy: parseSafetyCopy(data) } : null;
    } catch { return null; } // Missing or damaged: the other slot may still hold a copy.
  }
  async function write() {
    const data = pending;
    pending = null;
    if (!data || !allowed || data.revision === lastRevision) return;
    const index: 0 | 1 = lastSlot === 0 ? 1 : 0;
    try {
      const text = createSafetyCopy(data, now());
      await fs.writeFile({ path: paths[index], directory: Directory.Library, data: text, encoding: Encoding.UTF8, recursive: true });
      lastSlot = index; lastRevision = data.revision;
      if (supersede) {
        const other: 0 | 1 = index === 0 ? 1 : 0;
        await fs.writeFile({ path: paths[other], directory: Directory.Library, data: text, encoding: Encoding.UTF8, recursive: true });
        supersede = false;
      }
    } catch {
      report('The safety copy on this phone could not be updated. Your workouts are still saved; keep a backup file.');
    }
  }
  function enqueue() { chain = chain.then(write); return chain; }

  return {
    async start(current) {
      const slots = (await Promise.all([readSlot(0), readSlot(1)])).filter((slot): slot is Slot => slot !== null);
      const newest = slots.sort((a, b) => b.copy.revision - a.copy.revision || b.copy.savedAt - a.copy.savedAt)[0] ?? null;
      // The next write goes to the other slot, so the newest copy survives a failed write.
      lastSlot = newest?.index ?? null;
      if (safetyCopyDecision(current, newest?.copy ?? null) === 'offer') return newest!.copy;
      allowed = true;
      // An empty copy left by an older library can still carry a higher revision.
      supersede = newest !== null && newest.copy.revision > current.revision;
      return null;
    },
    allowWrites() { if (!allowed) supersede = true; allowed = true; },
    schedule(data) {
      if (stopped || !allowed) return;
      pending = data;
      clearTimeout(timer);
      timer = setTimeout(() => { void enqueue(); }, delayMs);
    },
    flush() { clearTimeout(timer); return enqueue(); },
    async dispose() {
      if (stopped) return;
      clearTimeout(timer);
      await enqueue();
      stopped = true;
    },
  };
}
