import { useEffect, useState } from 'react';

/** This very moment, for a record with a time on it; `now` itself stays still through the day. */
export const moment = (now: number) => new Date(now).toDateString() === new Date().toDateString() ? Date.now() : now;

/** The time Home counts days from. It moves on when the date changes, so a phone woken the next morning is right. */
export function useNow(): number {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    // The same number does not render Home again.
    const refresh = () => setNow(before => new Date(before).toDateString() === new Date().toDateString() ? before : Date.now());
    const interval = window.setInterval(refresh, 60_000);
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => { window.clearInterval(interval); window.removeEventListener('focus', refresh); document.removeEventListener('visibilitychange', refresh); };
  }, []);
  return now;
}
