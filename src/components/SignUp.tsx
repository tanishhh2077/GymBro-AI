import { useState, type FormEvent } from 'react';
import type { AccountService } from '@/core/accountService';
import { EntryScreen } from './EntryScreen';
import { useEmailCode } from './useEmailCode';

const looksLikeEmail = (value: string) => /^\S+@\S+\.\S+$/.test(value.trim());

/** Sign-up and sign-in are one path: an emailed code opens the account, and makes it the first time. */
export function SignUp({ service, notice }: { service: Pick<AccountService, 'sendCode' | 'verifyCode'>; notice?: string }) {
  const [step, setStep] = useState<'join' | 'email' | 'code'>('join');
  const [returning, setReturning] = useState(false);
  const [email, setEmail] = useState(''); const [code, setCode] = useState('');
  const [resent, setResent] = useState(false);
  const { sentTo, busy, error, wait, send, verify, clearError } = useEmailCode(service);
  // Kept in the page while empty, so a screen reader announces the text when it arrives.
  const problem = <p role="alert" className="lift-problem">{error}</p>;

  if (step === 'join') return <EntryScreen title={returning ? 'Sign in' : 'Sign up'} notice={notice}
    note="Your workouts sync to your account. Videos and body measurements stay on this device.">
    <button type="button" className="lift-go entry-go" onClick={() => setStep('email')}>Continue with email</button>
    <button type="button" className="lift-quiet entry-link" onClick={() => setReturning(!returning)}>{returning ? 'Create an account' : 'I have an account'}</button>
  </EntryScreen>;

  if (step === 'email') return <EntryScreen title="Your email" note="We send a 6-digit code. No password."
    onBack={() => { clearError(); setStep('join'); }}>
    <form noValidate onSubmit={async (event: FormEvent) => {
      event.preventDefault();
      // The code just sent is still good, and another one is refused within the minute.
      if (wait > 0 && email.trim() === sentTo) { setStep('code'); return; }
      if (looksLikeEmail(email) && await send(email)) { setCode(''); setResent(false); setStep('code'); }
    }}>
      <input className="lift-field" type="email" inputMode="email" autoComplete="email" autoCapitalize="none" spellCheck={false} autoFocus
        maxLength={254} aria-label="Email" placeholder="you@example.com" value={email} disabled={busy} onChange={event => { setEmail(event.target.value); clearError(); }} />
      {problem}
      <button type="submit" className="lift-go entry-go" disabled={busy || !looksLikeEmail(email)}>{busy ? 'Sending…' : 'Send code'}</button>
    </form>
  </EntryScreen>;

  return <EntryScreen title="Enter the code" note={<>We sent it to <b>{sentTo}</b>.</>}
    onBack={() => { clearError(); setStep('email'); }}>
    <form noValidate onSubmit={(event: FormEvent) => { event.preventDefault(); setResent(false); if (code.length >= 6) void verify(code); }}>
      <input className="lift-field entry-code" type="text" inputMode="numeric" autoComplete="one-time-code" autoFocus maxLength={10}
        aria-label="6-digit code" placeholder="000000" value={code} disabled={busy}
        onChange={event => { setCode(event.target.value.replace(/\D/g, '')); clearError(); }} />
      {problem}
      <button type="submit" className="lift-go entry-go" disabled={busy || code.length < 6}>{busy ? 'Checking…' : 'Continue'}</button>
      <button type="button" className="lift-quiet entry-link" disabled={busy || wait > 0} onClick={async () => { setCode(''); setResent(await send(sentTo)); }}>
        {wait > 0 ? `Send a new code in ${wait} s` : 'Send a new code'}</button>
      <p role="status" className="sr-only">{resent ? 'New code sent.' : ''}</p>
    </form>
  </EntryScreen>;
}
