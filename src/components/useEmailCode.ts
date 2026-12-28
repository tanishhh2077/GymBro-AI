import { useEffect, useRef, useState } from 'react';
import type { AccountService } from '@/core/accountService';

const RESEND_AFTER = 60;
/** The two requests behind signing in with an emailed code, shared by the first screens and the account page. */
export function useEmailCode(service: Pick<AccountService, 'sendCode' | 'verifyCode'>) {
  const [sentTo, setSentTo] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [wait, setWait] = useState(0);
  const running = useRef(false), live = useRef(true);
  useEffect(() => { live.current = true; return () => { live.current = false; }; }, []);
  // The service refuses a second code within a minute, so the button says so before the person meets the refusal.
  useEffect(() => {
    if (!wait) return;
    const timer = setTimeout(() => setWait(value => value - 1), 1000);
    return () => clearTimeout(timer);
  }, [wait]);
  async function run(job: () => Promise<void>) {
    if (running.current) return false;
    running.current = true; setBusy(true); setError('');
    try { await job(); return true; }
    catch (failure) {
      if (live.current) setError(failure instanceof Error ? failure.message : 'Something went wrong. Try again.');
      return false;
    } finally { running.current = false; if (live.current) setBusy(false); }
  }
  return {
    sentTo, busy, error, wait,
    send: (email: string) => run(async () => {
      await service.sendCode(email);
      if (live.current) { setSentTo(email.trim()); setWait(RESEND_AFTER); }
    }),
    verify: (code: string) => run(async () => { await service.verifyCode(sentTo, code); }),
    clearError: () => setError(''),
    restart: () => { setSentTo(''); setError(''); setWait(0); },
  };
}
