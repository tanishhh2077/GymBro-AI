import { Capacitor, registerPlugin } from '@capacitor/core';
import { SESSION_KEY, type SignInStorage } from '@/core/accountService';

/** What `ios/App/App/SignInPlugin.swift` offers: one place in this iPhone's keychain. */
export interface SignInKeychain {
  /** Rejects when the keychain can't be looked into, which is not the same as being signed out. */
  read(): Promise<{ session?: string }>;
  save(options: { session: string }): Promise<void>;
  remove(): Promise<void>;
}
/** Says that the keychain holds this installation's sign-in. It holds no secret. */
export const MARK_KEY = 'gymbro-ai:sign-in-in-keychain';

const web = {
  read: (key: string) => { try { return window.localStorage.getItem(key); } catch { return null; } },
  remove: (key: string) => { try { window.localStorage.removeItem(key); } catch { /* Nothing was stored. */ } },
};

/**
 * Keeps the sign-in in the keychain, out of the phone's backups. Four things can differ from web storage:
 * - A sign-in from before this existed is still in web storage. It moves over when it is first read.
 * - The keychain can refuse a save. The sign-in then stays in web storage, as before, and moves at the next chance, so
 *   what web storage holds is always the newer one.
 * - The keychain can refuse a removal. Removing takes the mark away first, so the person is signed out regardless.
 * - iOS keeps the keychain when an app is deleted. Web storage goes with the app, so without the mark what is found is
 *   from an earlier installation, perhaps another person's, and is removed.
 */
export function createKeychainStorage(keychain: SignInKeychain): SignInStorage {
  let marked = false, cleared = false, signOuts = 0, last: Promise<unknown> = Promise.resolve();
  /** The sign-in as last read or saved. Supabase reads it again and again, also between getting a renewed one and
   * saving it, and would lose that one if the keychain refused just then. */
  let held: string | null = null;
  /** One at a time, in the order asked for, so that a slow save can't land after a sign-out. */
  const inTurn = <T>(act: () => Promise<T>): Promise<T> => { const next = last.then(act); last = next.catch(() => {}); return next; };
  const forget = () => { signOuts++; held = null; marked = false; cleared = false; web.remove(MARK_KEY); web.remove(SESSION_KEY); };
  const isMarked = () => marked || web.read(MARK_KEY) !== null;
  async function clear() { if (!cleared) { await keychain.remove(); cleared = true; } }
  async function keep(session: string) {
    const before = signOuts;
    held = session;
    try {
      // The mark comes before the save, so an interruption can't leave a sign-in there that nobody knows of. An earlier
      // installation's sign-in goes before the mark, which would make it this one's.
      if (!isMarked()) await clear();
      if (before !== signOuts) return;
      marked = true;
      window.localStorage.setItem(MARK_KEY, '1');
      await keychain.save({ session });
    } catch { if (before === signOuts) window.localStorage.setItem(SESSION_KEY, session); return; }
    web.remove(SESSION_KEY);
  }
  async function read(): Promise<string | null> {
    const older = web.read(SESSION_KEY);
    if (older !== null) { await keep(older); return older; }
    if (!isMarked()) { await clear().catch(() => { /* Not used without the mark, and tried again. */ }); return null; }
    try { return (await keychain.read()).session ?? null; } catch (error) { if (held !== null) return held; throw error; }
  }
  return {
    getItem: key => key !== SESSION_KEY ? Promise.resolve(web.read(key)) : inTurn(async () => {
      const before = signOuts, found = await read();
      // Signed out while the keychain was answering.
      if (before !== signOuts) return null;
      return held = found;
    }),
    setItem: async (key, value) => { if (key === SESSION_KEY) await inTurn(() => keep(value)); else window.localStorage.setItem(key, value); },
    removeItem: async key => {
      if (key !== SESSION_KEY) { web.remove(key); return; }
      forget();
      await inTurn(async () => { forget(); try { await clear(); } catch { /* Without the mark it is never used. */ } });
    },
  };
}

const onPhone = Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'ios' && Capacitor.isPluginAvailable('SignIn')
  ? createKeychainStorage(registerPlugin<SignInKeychain>('SignIn')) : null;
/** Where the iPhone keeps the sign-in. Undefined anywhere else, where Supabase uses web storage. */
export const signInStorage = (): SignInStorage | undefined => onPhone ?? undefined;
/** For signing out while the service itself could not be opened. */
export function forgetStoredSignIn(): void {
  if (onPhone) void onPhone.removeItem(SESSION_KEY); else web.remove(SESSION_KEY);
}
