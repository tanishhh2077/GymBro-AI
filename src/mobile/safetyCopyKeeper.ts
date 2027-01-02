import { Directory, Encoding } from '@capacitor/filesystem';
import { createSafetyCopy, hasRecords, parseSafetyCopy, safetyCopyDecision, safetyCopyPaths, type SafetyCopy } from '@/core/safetyCopy';
import type { WorkoutData } from '@/types/workout';

/** The part of @capacitor/filesystem the keeper uses, so tests can supply a fake. */
export interface SafetyCopyFs {
  readFile(options: { path: string; directory: Directory; encoding: Encoding }): Promise<{ data: string | Blob }>;
  writeFile(options: { path: string; directory: Directory; data: string; encoding: Encoding; recursive: boolean }): Promise<unknown>;
  deleteFile(options: { path: string; directory: Directory }): Promise<void>;
}
/**
 * What start() found. 'offer': a copy to restore (writes are held until the person
 * resolves it). 'unreadable': a copy file exists but cannot be read, and there is
 * nothing restorable; writes are held so that file is never overwritten silently.
 * `unreadable` is also true on an offer when the other file could not be read.
 */
export type SafetyCopyStart = { kind: 'none' } | { kind: 'offer'; copy: SafetyCopy; unreadable: boolean } | { kind: 'unreadable' };
export interface SafetyCopyKeeper {
  start: (current: WorkoutData) => Promise<SafetyCopyStart>;
  /** The person restored from the copy or chose to replace it: clear the hold and replace both files. */
  resolve: () => void;
  /** Coalesces saves: one write a few seconds after the last change. */
  schedule: (data: WorkoutData) => void;
  /** Writes any pending change now, for example when the app goes to the background. */
  flush: () => Promise<void>;
  /** Flushes, then stops. */
  dispose: () => Promise<void>;
}

/** Libraries removed since the app opened; a write already on its way must not bring one back. */
const erased = new Set<string>();
const holdPathOf = (libraryName: string) => safetyCopyPaths(libraryName)[0].replace(/-a\.json$/, '-hold.json');
/** Deletes the safety copies of a library the person removed. A copy that was never written counts as deleted. */
export async function eraseSafetyCopy(fs: Pick<SafetyCopyFs, 'deleteFile'>, libraryName: string): Promise<void> {
  erased.add(libraryName);
  for (const path of [...safetyCopyPaths(libraryName), holdPathOf(libraryName)]) {
    try { await fs.deleteFile({ path, directory: Directory.Library }); }
    catch (error) { if (!isMissing(error)) throw error; }
  }
}

type SlotRead = { status: 'missing' } | { status: 'unreadable' } | { status: 'ok'; index: 0 | 1; copy: SafetyCopy };
const HOLD_FORMAT = 'gymbro-ai-safety-copy-hold';

function isMissing(error: unknown) {
  const item = error as { code?: unknown; message?: unknown } | null;
  return item?.code === 'OS-PLUG-FILE-0008' || (typeof item?.message === 'string' && /does not exist/i.test(item.message));
}

export function createSafetyCopyKeeper({ fs, libraryName, now = Date.now, delayMs = 3000, onProblem }: {
  fs: SafetyCopyFs; libraryName: string; now?: () => number; delayMs?: number;
  /** A message to show, or null once writing works again. */
  onProblem?: (message: string | null) => void;
}): SafetyCopyKeeper {
  const paths = safetyCopyPaths(libraryName);
  const holdPath = holdPathOf(libraryName);
  let allowed = false, stopped = false, failing = false;
  // After an offer is resolved the new library can have a lower revision than the old
  // copy, so the first write replaces both files; otherwise the old copy would win at
  // the next launch and the offer would return.
  let supersede = false;
  let lastSlot: 0 | 1 | null = null, lastRevision = -1;
  let pending: WorkoutData | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let chain: Promise<void> = Promise.resolve();
  const put = async (path: string, data: string) => {
    if (erased.has(libraryName)) return;
    await fs.writeFile({ path, directory: Directory.Library, data, encoding: Encoding.UTF8, recursive: true });
    if (erased.has(libraryName)) await fs.deleteFile({ path, directory: Directory.Library });
  };

  async function readSlot(index: 0 | 1): Promise<SlotRead> {
    let text: string | Blob;
    try { text = (await fs.readFile({ path: paths[index], directory: Directory.Library, encoding: Encoding.UTF8 })).data; }
    catch (error) { return isMissing(error) ? { status: 'missing' } : { status: 'unreadable' }; }
    try { return typeof text === 'string' ? { status: 'ok', index, copy: parseSafetyCopy(text) } : { status: 'unreadable' }; }
    catch { return { status: 'unreadable' }; }
  }
  /** An unresolved offer survives restarts, so revisions that grow past the copy's never end it silently. */
  async function readHold(): Promise<boolean> {
    try {
      const { data } = await fs.readFile({ path: holdPath, directory: Directory.Library, encoding: Encoding.UTF8 });
      const item = typeof data === 'string' ? JSON.parse(data) as { format?: unknown; held?: unknown } : null;
      return !(item?.format === HOLD_FORMAT && item.held === false);
    } catch (error) { return !isMissing(error); }
  }
  const writeHold = (held: boolean) => put(holdPath, JSON.stringify({ format: HOLD_FORMAT, held }));

  async function write() {
    const data = pending;
    pending = null;
    if (!data || !allowed || (data.revision === lastRevision && !supersede)) return;
    const index: 0 | 1 = lastSlot === 0 ? 1 : 0;
    try {
      const text = createSafetyCopy(data, now());
      await put(paths[index], text);
      lastSlot = index; lastRevision = data.revision;
      if (supersede) { await put(paths[index === 0 ? 1 : 0], text); supersede = false; }
      if (failing) { failing = false; onProblem?.(null); }
    } catch {
      // Tried again at the next save or when the app is hidden; a newer change that arrived meanwhile stands.
      pending ??= data;
      if (!failing) { failing = true; onProblem?.('The safety copy on this phone could not be updated. Your workouts are still saved; keep a backup file.'); }
    }
  }
  function enqueue() { chain = chain.then(write); return chain; }

  return {
    async start(current) {
      const [first, second, held] = await Promise.all([readSlot(0), readSlot(1), readHold()]);
      const good = [first, second].filter((slot): slot is Extract<SlotRead, { status: 'ok' }> => slot.status === 'ok');
      const newest = good.sort((a, b) => b.copy.revision - a.copy.revision || b.copy.savedAt - a.copy.savedAt)[0];
      // One damaged file beside a readable copy that this intact library already contains is an
      // interrupted write: the next write replaces the damaged file, so nothing is held.
      const torn = good.length === 1 && !held && hasRecords(current) && newest.copy.revision <= current.revision;
      const unreadable = !torn && (first.status === 'unreadable' || second.status === 'unreadable');
      // The next write goes to the other file, so the newest copy survives a failed write.
      lastSlot = newest?.index ?? null;
      const restorable = newest !== undefined && hasRecords(newest.copy.backup.data);
      if (restorable && (held || unreadable || safetyCopyDecision(current, newest.copy) === 'offer')) {
        try { if (!held) await writeHold(true); }
        catch { onProblem?.('The safety copy choice could not be remembered. Choose now to keep the copy safe.'); }
        return { kind: 'offer', copy: newest.copy, unreadable };
      }
      if (unreadable) return { kind: 'unreadable' };
      allowed = true;
      // An empty copy left by an older library can still carry a higher revision.
      supersede = newest !== undefined && newest.copy.revision > current.revision;
      if (held) chain = chain.then(async () => { await writeHold(false); }).catch(() => {});
      return { kind: 'none' };
    },
    resolve() {
      if (stopped) return;
      if (!allowed) supersede = true;
      allowed = true;
      chain = chain.then(async () => { await writeHold(false); }).catch(() => {
        onProblem?.('The safety copy choice could not be saved. The question may appear again next time.');
      });
    },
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
