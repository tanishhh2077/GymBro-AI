import { useEffect, useRef, useState } from 'react';
import type { AccountService } from '@/core/accountService';
import type { SyncView } from '@/store/autoSync';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from './ui-sheet';
import { useEmailCode } from './useEmailCode';
import { syncHeadline, useSyncStatus } from './useSyncStatus';

const SAVED_HERE = 'Your workouts are saved on this device and will sync when you are back online.';

export interface AccountPanelProps {
  /** Null until the account service is ready, for example without a connection. */
  service: AccountService | null;
  account: { readonly id: string; readonly email: string };
  sync: SyncView;
  /** Records saved on this device before the sign-in that the person left out. */
  onAddLeft?: () => void;
  /** Some of those are not known to be this person's, so deleting the account leaves them. */
  keepsLeft?: boolean;
  onSignOut: () => Promise<void>;
  onDelete: () => Promise<void>;
}
export function AccountPanel({ service, account, sync, onAddLeft, keepsLeft, onSignOut, onDelete }: AccountPanelProps) {
  const status = useSyncStatus(sync);
  const [asking, setAsking] = useState<'out' | 'delete' | null>(null);
  const [working, setWorking] = useState(false); const [error, setError] = useState('');
  const live = useRef(true);
  useEffect(() => { live.current = true; return () => { live.current = false; }; }, []);
  async function confirm(job: () => Promise<void>) {
    setWorking(true); setError('');
    // Both end with this whole screen going away, so only a failure is shown here.
    try { await job(); }
    catch (failure) { if (live.current) setError(failure instanceof Error ? failure.message : 'That did not work. Try again.'); }
    finally { if (live.current) setWorking(false); }
  }
  const deleting = asking === 'delete';
  return <div className="max-w-2xl space-y-8">
    <div><h1 className="text-3xl font-bold text-white">Account</h1>
      <p className="mt-2 break-words text-slate-300">{account.email}</p></div>
    <section aria-label="Sync" className="space-y-3 border-t border-white/10 pt-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 role="status" className="text-lg font-semibold text-white">{syncHeadline(status)}</h2>
        {status.phase !== 'signed-out' && <button type="button" className="btn-ghost" disabled={!service || status.phase === 'syncing'}
          onClick={() => { void sync.syncNow(); }}>Sync now</button>}
      </div>
      <p className="text-sm text-slate-400">{status.phase === 'synced' || status.phase === 'syncing'
        ? 'Workouts, routines and goals sync by themselves. Videos and body measurements stay on this device.' : status.message || SAVED_HERE}</p>
      {status.phase === 'signed-out' && service && <SignInAgain service={service} email={account.email} />}
    </section>
    {onAddLeft && <section className="space-y-3 border-t border-white/10 pt-5">
      <h2 className="text-lg font-semibold text-white">Workouts from before you signed in</h2>
      <p className="text-sm text-slate-400">They are still on this device, outside your account.</p>
      <button type="button" className="btn-ghost" onClick={onAddLeft}>Add them</button>
    </section>}
    <div className="flex flex-wrap justify-between gap-3 border-t border-white/10 pt-5">
      <button type="button" className="btn-ghost" onClick={() => setAsking('out')}>Sign out</button>
      <button type="button" className="btn text-danger" onClick={() => setAsking('delete')}>Delete account</button>
    </div>
    <Sheet open={asking !== null} onOpenChange={open => { if (!open && !working) { setAsking(null); setError(''); } }}>
      <SheetContent side="bottom" className="settings-sheet">
        <SheetHeader><SheetTitle>{deleting ? 'Delete account?' : 'Sign out?'}</SheetTitle>
          <SheetDescription>{deleting ? `This removes your workouts and details from your account and this device. It can't be undone.${
            keepsLeft ? ' Workouts from before you signed in stay on this device.' : ''}`
            : 'Your workouts stay on this device and open again when you sign back in.'}</SheetDescription></SheetHeader>
        <p role="alert" className="mt-3 text-sm text-warn">{error}</p>
        <div className="mt-4 grid grid-cols-2 gap-3">
          <button type="button" className="btn-ghost" disabled={working} onClick={() => { setAsking(null); setError(''); }}>{deleting ? 'Keep it' : 'Stay signed in'}</button>
          <button type="button" className={deleting ? 'btn border border-current text-danger' : 'btn-primary'} disabled={working}
            onClick={() => { void confirm(deleting ? onDelete : onSignOut); }}>{deleting ? working ? 'Deleting…' : 'Delete' : working ? 'Signing out…' : 'Sign out'}</button>
        </div>
      </SheetContent>
    </Sheet>
  </div>;
}

/** The library is already open, so only a code for the same address is needed. */
function SignInAgain({ service, email }: { service: AccountService; email: string }) {
  const { sentTo, busy, error, wait, send, verify, clearError } = useEmailCode(service);
  const [code, setCode] = useState('');
  return <form noValidate className="space-y-3" onSubmit={event => { event.preventDefault(); void (sentTo ? code.length >= 6 && verify(code) : send(email)); }}>
    {sentTo && <label className="block text-sm text-slate-300">6-digit code from your email
      <input type="text" inputMode="numeric" autoComplete="one-time-code" autoFocus maxLength={10} disabled={busy} value={code}
        className="mt-2 w-full max-w-xs rounded-lg border bg-ink-900 px-3 py-2 text-base text-white disabled:opacity-60"
        onChange={event => { setCode(event.target.value.replace(/\D/g, '')); clearError(); }} /></label>}
    <p role="alert" className="text-sm text-warn">{error}</p>
    <div className="flex flex-wrap gap-3">
      <button type="submit" className="btn-primary" disabled={busy || (!!sentTo && code.length < 6)}>{sentTo ? 'Sign in' : 'Email me a code'}</button>
      {sentTo && <button type="button" className="btn-ghost" disabled={busy || wait > 0} onClick={() => { setCode(''); void send(email); }}>
        {wait > 0 ? `Send a new code in ${wait} s` : 'Send a new code'}</button>}
    </div>
  </form>;
}
