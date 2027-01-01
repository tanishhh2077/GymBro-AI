import { useEffect, useRef, useState } from 'react';
import { ChevronLeftIcon, ChevronRightIcon } from '@radix-ui/react-icons';
import type { AccountService } from '@/core/accountService';
import type { SyncView } from '@/store/autoSync';
import { BodySlot } from '@/lift/LiftBody';
import { LiftSheet } from '@/lift/LiftSheet';
import { useEmailCode } from './useEmailCode';
import { syncHeadline, useSyncStatus } from './useSyncStatus';
import '@/lift/lift.css';
import './account.css';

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
  onHome: () => void;
  onSignOut: () => Promise<void>;
  onDelete: () => Promise<void>;
}
export function AccountPanel({ service, account, sync, onAddLeft, keepsLeft, onHome, onSignOut, onDelete }: AccountPanelProps) {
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
  const close = () => { if (!working) { setAsking(null); setError(''); } };
  const deleting = asking === 'delete';
  return <div className="lift-screen" data-screen="account">
    <div className="lift-bar"><button type="button" data-app-back className="lift-icon lift-back" aria-label="Back to Home" onClick={onHome}><ChevronLeftIcon aria-hidden="true" width="26" height="26" /></button></div>
    <BodySlot scene={{ frame: 'head', lights: [] }} />
    <div className="lift-foot">
      <h1 tabIndex={-1}>Account</h1>
      <p className="account-email">{account.email}</p>
      <section aria-label="Sync" className="account-sync">
        <div>
          <h2 role="status">{syncHeadline(status)}</h2>
          {status.phase !== 'signed-out' && <button type="button" className="account-now" disabled={!service || status.phase === 'syncing'}
            onClick={() => { void sync.syncNow(); }}>Sync now</button>}
        </div>
        <p className="lift-dim">{status.phase === 'synced' || status.phase === 'syncing'
          ? 'Videos and body measurements stay on this device.' : status.message || SAVED_HERE}</p>
        {status.phase === 'signed-out' && service && <SignInAgain service={service} email={account.email} />}
      </section>
      <ul role="list" className="account-rows">
        {onAddLeft && <li><button type="button" className="lift-option" onClick={onAddLeft}>
          <span><b>Add earlier workouts</b><small>Saved here before you signed in</small></span><ChevronRightIcon aria-hidden="true" width="22" height="22" /></button></li>}
        <li><button type="button" className="lift-option" onClick={() => setAsking('out')}><b>Sign out</b></button></li>
        <li><button type="button" className="lift-option" onClick={() => setAsking('delete')}><b className="is-danger">Delete account</b></button></li>
      </ul>
    </div>
    {asking && <LiftSheet title={deleting ? 'Delete account?' : 'Sign out?'} note={deleting
      ? `This removes your workouts and details from your account and this device. It can't be undone.${keepsLeft ? ' Workouts from before you signed in stay on this device.' : ''}`
      : 'Your workouts stay on this device and open again when you sign back in.'} className="account-sheet" onClose={close}>
      <p role="alert" className="lift-problem">{error}</p>
      {/* The button that stands out is the one that loses nothing. */}
      <div className="lift-pair-buttons account-answers">{deleting ? <>
        <button type="button" className="lift-second is-danger" disabled={working} onClick={() => { void confirm(onDelete); }}>{working ? 'Deleting…' : 'Delete'}</button>
        <button type="button" className="lift-go" disabled={working} onClick={close}>Keep it</button>
      </> : <>
        <button type="button" className="lift-second" disabled={working} onClick={close}>Stay</button>
        <button type="button" className="lift-go" disabled={working} onClick={() => { void confirm(onSignOut); }}>{working ? 'Signing out…' : 'Sign out'}</button>
      </>}</div>
    </LiftSheet>}
  </div>;
}

/** The library is already open, so only a code for the same address is needed. */
function SignInAgain({ service, email }: { service: AccountService; email: string }) {
  const { sentTo, busy, error, wait, send, verify, clearError } = useEmailCode(service);
  const [code, setCode] = useState('');
  return <form noValidate onSubmit={event => { event.preventDefault(); void (sentTo ? code.length >= 6 && verify(code) : send(email)); }}>
    {sentTo && <label>6-digit code from your email
      <input type="text" inputMode="numeric" autoComplete="one-time-code" autoFocus maxLength={10} disabled={busy} value={code}
        className="lift-field entry-code" onChange={event => { setCode(event.target.value.replace(/\D/g, '')); clearError(); }} /></label>}
    <p role="alert" className="lift-problem">{error}</p>
    <button type="submit" className="lift-go" disabled={busy || (!!sentTo && code.length < 6)}>{sentTo ? 'Sign in' : 'Email me a code'}</button>
    {sentTo && <button type="button" className="lift-quiet entry-link" disabled={busy || wait > 0} onClick={() => { setCode(''); void send(email); }}>
      {wait > 0 ? `Send a new code in ${wait} s` : 'Send a new code'}</button>}
  </form>;
}
