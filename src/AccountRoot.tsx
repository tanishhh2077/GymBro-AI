import { lazy, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import App from './App';
import { accountConfiguration, forgetStoredSignIn, openAccountService, type Account, type AccountService } from '@/core/accountService';
import { EntryScreen, EntryWait } from '@/components/EntryScreen';
import { KeepWorkouts, type KeepOutcome } from '@/components/KeepWorkouts';
import { SafetyCopyOffer } from '@/components/SafetyCopyOffer';
import { SignUp } from '@/components/SignUp';
import { createUnsavedChanges } from '@/components/unsavedChanges';
import { syncHeadline, useSyncStatus } from '@/components/useSyncStatus';
import { createAutoSync, createSyncSlot, type SyncView } from '@/store/autoSync';
import { eraseAccountLibrary } from '@/store/deviceLibrary';
import { accountLibrary, accountScope, earlierLibraries, forgetLibrary, GUEST_LIBRARY, onRememberedAccountChange, readRememberedAccount, writeRememberedAccount,
  type RememberedAccount } from '@/store/rememberedAccount';
import { useSessionStore } from '@/store/useSessionStore';
import { createWorkoutRepository } from '@/store/workoutRepository';
import { createWorkoutStore, workoutStore } from '@/store/useWorkoutStore';

// The panel is opened from Settings, so it loads on first use (App owns the fallback).
const AccountPanel = lazy(() => import('@/components/AccountPanel').then(module => ({ default: module.AccountPanel })));

let configuredService: Promise<AccountService | null> | undefined;
function loadConfiguredService() {
  if (!configuredService) {
    const config = accountConfiguration(import.meta.env);
    configuredService = config ? openAccountService(config) : Promise.resolve(null);
    // A failed load may be tried again when the connection returns.
    configuredService.catch(() => { configuredService = undefined; });
  }
  return configuredService;
}
/** How long signing out waits for a last sync. What is not sent by then stays on this device. */
const LAST_SYNC_WAIT = 5_000;
type Opening = { state: 'opening' | 'failed' } | { state: 'ready'; service: AccountService | null };

/**
 * Decides whose library is open. A remembered account opens at once, with or without a connection. Without one, a
 * build that has an account service starts at sign-up; a build without one opens the library kept on this device.
 */
export function AccountRoot({ loadService = loadConfiguredService, factory = globalThis.indexedDB }:
  { loadService?: () => Promise<AccountService | null>; factory?: IDBFactory } = {}) {
  const [account, setAccount] = useState(readRememberedAccount);
  const [opening, setOpening] = useState<Opening>({ state: 'opening' });
  const [attempt, setAttempt] = useState(0);
  /** Counts sign-ins to the account that is already open, so a sync that waited for one continues. */
  const [signIns, setSignIns] = useState(0);
  const [arrived, setArrived] = useState(false);
  const [notice, setNotice] = useState('');
  const current = useRef(account);
  const store = useCallback((next: RememberedAccount | null) => { current.current = next; writeRememberedAccount(next); }, []);
  const remember = useCallback((next: RememberedAccount | null) => { store(next); setAccount(next); }, [store]);
  useEffect(() => onRememberedAccountChange(next => { current.current = next; setAccount(next); }), []);

  useEffect(() => {
    let live = true, events = 0; let release: (() => void) | undefined;
    // A lost or expired sign-in never closes the open library: sync reports it, and only the person signs out.
    function receive(service: AccountService, found: Account | null) {
      const known = current.current;
      if (!found || known?.erase) return;
      const next = { namespace: service.namespace, id: found.id, email: found.email };
      if (known && accountScope(known) === accountScope(next)) {
        if (known.email !== next.email) remember({ ...known, email: next.email });
        setSignIns(count => count + 1);
        return;
      }
      // An installation from before the list of libraries was kept has only the account itself to go by.
      if (known) writeRememberedAccount(known);
      // The same address with a new account means the old one was deleted elsewhere: its workouts here are still theirs.
      // Another person's library is never offered.
      setArrived(true); setNotice('');
      remember({ ...next, ask: [GUEST_LIBRARY, ...earlierLibraries(next)], left: [] });
    }
    void (async () => {
      try {
        const service = await loadService();
        if (!live) return;
        if (service) {
          release = service.subscribe(found => { events++; if (live) receive(service, found); });
          const found = await service.getAccount().catch((error: unknown) => {
            // Without a remembered account there is nothing else to open; with one, sync reports the problem.
            if (!current.current && events === 0) throw error;
            return null;
          });
          // Session events supersede the startup snapshot.
          if (live && events === 0) receive(service, found);
        }
        if (live) setOpening({ state: 'ready', service });
      } catch { release?.(); if (live) setOpening({ state: 'failed' }); }
    })();
    return () => { live = false; release?.(); };
  }, [loadService, attempt, remember]);
  useEffect(() => {
    if (opening.state !== 'failed') return;
    const retry = () => setAttempt(count => count + 1);
    window.addEventListener('online', retry);
    return () => window.removeEventListener('online', retry);
  }, [opening]);

  const identity = account ? accountScope(account) : 'guest';
  const previous = useRef(identity);
  // The open clip and its link to a set belong to whoever was signed in.
  useLayoutEffect(() => {
    if (previous.current !== identity) useSessionStore.getState().reset();
    previous.current = identity;
  }, [identity]);

  if (account?.erase) return <Erasing account={account} factory={factory}
    onDone={() => {
      // The app may have closed before the sign-in was ended, and it would open the deleted account again.
      forgetStoredSignIn(); setNotice('Your account was deleted.'); remember(null);
    }} />;
  if (account) return <SignedIn key={identity} account={account} service={opening.state === 'ready' ? opening.service : null}
    signIns={signIns} arrived={arrived} factory={factory} store={store} remember={remember} onSignedOut={() => { setNotice('You are signed out.'); remember(null); }} />;
  if (opening.state === 'ready') return opening.service ? <SignUp service={opening.service} notice={notice} /> : <DeviceOnly factory={factory} />;
  return opening.state === 'opening' ? <EntryWait>Opening…</EntryWait>
    : <Stopped title="Can’t sign in yet" message="Sign-in could not be opened. Check your connection, then try again." action="Try again"
        onAction={() => { setOpening({ state: 'opening' }); setAttempt(count => count + 1); }} />;
}

function Stopped({ title, message, action, onAction }: { title: string; message: string; action: string; onAction: () => void }) {
  return <EntryScreen title={title} note={<span role="alert">{message}</span>}>
    <button type="button" className="lift-go" onClick={onAction}>{action}</button>
  </EntryScreen>;
}

/** A build without an account service, such as a developer's: the library kept on this device. */
function DeviceOnly({ factory }: { factory: IDBFactory }) {
  const [workouts] = useState(() => factory === globalThis.indexedDB ? workoutStore : createWorkoutStore(createWorkoutRepository(factory)));
  return <App workouts={workouts} safetyCopy={<SafetyCopyOffer store={workouts} libraryName={GUEST_LIBRARY} />} />;
}

/** Finishes a deletion on this device, also after the app closed halfway. */
function Erasing({ account, factory, onDone }: { account: RememberedAccount; factory: IDBFactory; onDone: () => void }) {
  const [failed, setFailed] = useState(false); const [attempt, setAttempt] = useState(0);
  const done = useRef(onDone);
  useEffect(() => { done.current = onDone; });
  useEffect(() => {
    let live = true;
    eraseAccountLibrary(factory, account).then(() => { if (live) done.current(); }, () => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [account, factory, attempt]);
  return failed ? <Stopped title="One step left" message="Your account is deleted, but its workouts are still on this device." action="Remove them"
      onAction={() => { setFailed(false); setAttempt(count => count + 1); }} />
    : <EntryWait>Removing your workouts from this device…</EntryWait>;
}

function SignedIn({ account, service, signIns, arrived, factory, store, remember, onSignedOut }: {
  account: RememberedAccount; service: AccountService | null; signIns: number;
  /** The person has just signed in, rather than opened the app again. */ arrived: boolean;
  factory: IDBFactory;
  /** `store` saves without changing the screen. */
  store: (account: RememberedAccount) => void; remember: (account: RememberedAccount) => void; onSignedOut: () => void;
}) {
  const libraryName = accountLibrary(account), { id, email } = account;
  const [workouts] = useState(() => createWorkoutStore(createWorkoutRepository(factory, libraryName)));
  const [unsaved] = useState(createUnsavedChanges);
  const [sync] = useState(createSyncSlot);
  const [message, setMessage] = useState<{ text: string }>();
  const [arrival, setArrival] = useState(arrived ? { opened: `Signed in as ${email}.`, failed: `Signed in as ${email}. Your workouts could not be opened.` } : undefined);
  const asked = account.ask[0];
  useEffect(() => {
    if (!service || asked) return;
    return sync.connect(createAutoSync({ store: workouts, cloud: service.cloud(id), canApply: () => !unsaved.forms.size && !unsaved.editors.size,
      onClosed: workout => setMessage({ text: `“${workout.name}” was still open on another device. It is now in History.` }) }));
  }, [service, asked, workouts, unsaved, id, sync]);
  useEffect(() => { if (sync.getStatus().phase === 'signed-out') void sync.syncNow(); }, [signIns, sync]);

  if (asked) return <KeepWorkouts key={asked} store={workouts} libraryName={asked} scope={accountScope(account)} factory={factory} onDone={(outcome: KeepOutcome) => {
    if (outcome === 'empty') forgetLibrary(asked);
    if (outcome === 'added') setArrival({ opened: 'Your workouts are in your account.', failed: 'Your workouts could not be opened.' });
    remember({ ...account, ask: account.ask.slice(1), left: outcome === 'left' ? [...account.left, asked] : account.left });
  }} />;
  return <App workouts={workouts} restScope={accountScope(account)} arrival={arrival} message={message} unsavedChanges={unsaved} sync={sync}
    accountLabel={<SyncLine email={email} sync={sync} />}
    safetyCopy={<SafetyCopyOffer store={workouts} libraryName={libraryName} />}
    accountPanel={onHome => <AccountPanel onHome={onHome} service={service} account={account} sync={sync}
      onAddLeft={account.left.length ? () => { setArrival(undefined); remember({ ...account, ask: account.left, left: [] }); } : undefined}
      keepsLeft={account.left.includes(GUEST_LIBRARY)}
      onSignOut={async () => {
        // The last sets of a workout may still wait for their turn, and nothing syncs once the sign-in is gone.
        if (service) await Promise.race([sync.syncNow(), new Promise(resolve => setTimeout(resolve, LAST_SYNC_WAIT))]);
        if (service) await service.signOut(); else forgetStoredSignIn();
        onSignedOut();
      }}
      onDelete={async () => {
        if (!service) throw new Error('Connect to the internet to delete your account.');
        await service.deleteAccount(id);
        // Saved at once: from here the account is gone, whatever happens to this app or its connection.
        const gone: RememberedAccount = { ...account, erase: true };
        store(gone);
        await service.signOut().catch(() => {});
        remember(gone);
      }} />} />;
}
function SyncLine({ email, sync }: { email: string; sync: SyncView }) {
  return <>{email}<br />{syncHeadline(useSyncStatus(sync))}</>;
}
