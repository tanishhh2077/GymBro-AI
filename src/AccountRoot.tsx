import { lazy, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import App from './App';
import { accountConfiguration, openAccountService, type Account, type AccountService } from '@/core/accountService';
import { SafetyCopyOffer } from '@/components/SafetyCopyOffer';
import { createWorkoutRepository } from '@/store/workoutRepository';
import { createWorkoutStore, workoutStore } from '@/store/useWorkoutStore';
import { useSessionStore } from '@/store/useSessionStore';

// The panel and its sync preview are opened from Settings, so they load on first use (App owns the fallback).
const AccountPanel = lazy(() => import('@/components/AccountPanel').then(module => ({ default: module.AccountPanel })));

let configuredService: Promise<AccountService | null> | undefined;
function loadConfiguredService() {
  const config = accountConfiguration(import.meta.env);
  configuredService ??= config ? openAccountService(config) : Promise.resolve(null);
  return configuredService;
}
interface Access {
  service: AccountService | null; account: Account | null; ready: boolean; error: string;
}
export function AccountRoot({ loadService = loadConfiguredService, factory = globalThis.indexedDB }:
  { loadService?: () => Promise<AccountService | null>; factory?: IDBFactory } = {}) {
  const [access, setAccess] = useState<Access>({ service: null, account: null, ready: false, error: '' });
  const abandon = useRef<() => void>(() => {});
  useEffect(() => {
    let live = true; let events = 0; let release: (() => void) | undefined;
    abandon.current = () => { live = false; release?.(); };
    void (async () => {
      try {
        const service = await loadService();
        if (!live) return;
        if (!service) { setAccess({ service: null, account: null, ready: true, error: '' }); return; }
        release = service.subscribe(account => {
          events++;
          if (live) setAccess({ service, account, ready: true, error: '' });
        });
        const account = await service.getAccount();
        // Session events supersede the startup snapshot, including its failures.
        if (live && events === 0) setAccess({ service, account, ready: true, error: '' });
      } catch {
        if (live && events === 0) setAccess({ service: null, account: null, ready: false,
          error: 'Sign-in could not be opened. Check account configuration or your connection, then reload the app. You can also continue with your guest library.' });
      }
    })();
    return () => { live = false; release?.(); };
  }, [loadService]);
  const identity = access.account ? `${access.service!.namespace}:${access.account.id}` : 'guest';
  const previous = useRef(identity);
  // A new identity opens its library on a fresh App, so the screen the person acted on (and its message) is gone.
  // The first library shown opens quietly; each later change is announced by the App it opens.
  const shown = access.ready ? identity : null;
  const [opened, setOpened] = useState<{ identity: string | null; arrival?: { opened: string; failed: string } }>({ identity: shown });
  if (opened.identity !== shown) {
    const step = access.account ? `Signed in as ${access.account.email}. This account's workout library` : 'Signed out. The guest workout library';
    setOpened({ identity: shown, arrival: opened.identity === null || shown === null ? undefined
      : { opened: `${step} is open.`, failed: `${step} could not be opened.` } });
  }
  useLayoutEffect(() => {
    if (previous.current !== identity) useSessionStore.getState().reset();
    previous.current = identity;
  }, [identity]);
  const libraryName = identity === 'guest' ? 'gymbro-workouts' : `gymbro-account:${identity}`;
  const workouts = useMemo(() => identity === 'guest' && factory === globalThis.indexedDB ? workoutStore :
    createWorkoutStore(createWorkoutRepository(factory, libraryName)), [factory, identity, libraryName]);
  const guest = useMemo(() => createWorkoutRepository(factory), [factory]);
  if (!access.ready) return <main className="mx-auto max-w-lg space-y-4 p-6">
    <p role={access.error ? 'alert' : 'status'} className="text-slate-300">{access.error || 'Opening your workout library…'}</p>
    {access.error && <div className="flex flex-wrap gap-3">
      <button className="btn-primary" onClick={() => window.location.reload()}>Reload app</button>
      <button className="btn-ghost" onClick={() => {
        abandon.current(); setAccess({ service: null, account: null, ready: true, error: '' });
      }}>Continue as guest</button>
    </div>}
  </main>;
  return <App key={identity} workouts={workouts} restScope={identity} arrival={opened.identity === shown ? opened.arrival : undefined}
    accountLabel={access.account ? `Signed in · ${access.account.email}` : 'Guest mode'}
    safetyCopy={<SafetyCopyOffer key={identity} store={workouts} libraryName={libraryName} />}
    accountPanel={<AccountPanel service={access.service} account={access.account} store={workouts} guest={guest} />} />;
}
