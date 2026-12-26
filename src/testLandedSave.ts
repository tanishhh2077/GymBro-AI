import { IDBDatabase } from 'fake-indexeddb';
import { vi } from 'vitest';

/**
 * Lets each read-write transaction commit but holds its complete event, as a slow phone can deliver it after
 * the repository's 10 s bound. The bound's abort() then throws on the finished transaction, so the write stays
 * stored while the app reports that the save could not be confirmed. The same technique as bodyEntryRetry.test.ts.
 */
function holdCompleteEvents() {
  const held: (() => void)[] = [];
  const transaction = IDBDatabase.prototype.transaction;
  vi.spyOn(IDBDatabase.prototype, 'transaction').mockImplementation(function (this: IDBDatabase, ...args) {
    const opened = transaction.apply(this, args);
    if (args[1] !== 'readwrite') return opened;
    let handler: ((event: Event) => void) | null = null;
    Object.defineProperty(opened, 'oncomplete', {
      configurable: true,
      get: () => handler && ((event: Event) => { held.push(() => handler!.call(opened, event)); }),
      set: value => { handler = value; },
    });
    return opened;
  });
  return held;
}

/**
 * Runs one save whose write lands although the repository's 10 s bound reports it unconfirmed. Use it in a test
 * file that runs in Node (`@vitest-environment node`), where fake-indexeddb runs on setImmediate.
 */
export async function saveThatLandsAfterTheTimeout<T>(save: () => Promise<T>): Promise<T> {
  const held = holdCompleteEvents();
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  try {
    const result = save();
    // fake-indexeddb runs on setImmediate, which keeps running while setTimeout is faked.
    while (!held.length) await new Promise(resolve => setImmediate(resolve));
    await vi.advanceTimersByTimeAsync(10_000);
    const outcome = await result;
    held.forEach(release => release());
    return outcome;
  } finally {
    vi.useRealTimers(); vi.restoreAllMocks();
  }
}
