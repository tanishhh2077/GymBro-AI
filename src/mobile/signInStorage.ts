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
  let marked = false, cleared = false, last: Promise<unknown> = Promise.resolve();
  /** One at a time, in the order asked for, so that a slow save can't land after a sign-out. */
  const inTurn = <T>(act: () => Promise<T>): Promise<T> => { const next = last.then(act); last = next.catch(() => {}); return next; };
  const forget = () => { marked = false; cleared = false; web.remove(MARK_KEY); web.remove(SESSION_KEY); };
  async function keep(session: string) {
    marked = true;
    try {
      // Before the keychain, so that an interruption can't leave a sign-in there that nobody knows of.
      window.localStorage.setItem(MARK_KEY, '1');
      await keychain.save({ session });
    } catch { window.localStorage.setItem(SESSION_KEY, session); return; }
    web.remove(SESSION_KEY);
  }
  return {
    getItem: key => key !== SESSION_KEY ? Promise.resolve(web.read(key)) : inTurn(async () => {
      const older = web.read(SESSION_KEY);
      if (older !== null) { await keep(older); return older; }
      if (marked || web.read(MARK_KEY) !== null) return (await keychain.read()).session ?? null;
      if (!cleared) try { await keychain.remove(); cleared = true; } catch { /* Not used without the mark, and tried again. */ }
      return null;
    }),
    setItem: async (key, value) => { if (key === SESSION_KEY) await inTurn(() => keep(value)); else window.localStorage.setItem(key, value); },
    removeItem: async key => {
      if (key !== SESSION_KEY) { web.remove(key); return; }
      forget();
      await inTurn(async () => { forget(); try { await keychain.remove(); cleared = true; } catch { /* Without the mark it is never used. */ } });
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
