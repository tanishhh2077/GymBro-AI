import { useEffect, useMemo, useState } from 'react';
import { nights, type HealthReading } from '@/core/health';
import { bestStretch, energyDay, leftOut, runningShort, sleepDebt, usualNeed, type EnergyDay, type SleepDebt, type Stretch } from '@/core/sleepEnergy';

/** What sleep says about today. Parts that can't be told from the records are absent. */
export interface SleepDay {
  readonly now: number; readonly need: number;
  readonly debt?: SleepDebt; readonly day?: EnergyDay;
  /** The peak to train in, while one is left today. */ readonly best?: Stretch;
  /** Why a lighter workout is worth offering. */ readonly short?: 'night' | 'debt';
  /** Sleep recorded for today that is too little to be a night. */ readonly leftOut?: number;
}
export function sleepDay(reading: HealthReading, need: number, now: number): SleepDay {
  const all = nights(reading), debt = sleepDebt(all, need, now), day = energyDay(all, need, now), best = day && bestStretch(day, now), short = runningShort(day, debt, need), out = leftOut(all, now);
  return { now, need, ...(debt ? { debt } : {}), ...(day ? { day } : {}), ...(best ? { best } : {}), ...(short ? { short } : {}), ...(out === undefined ? {} : { leftOut: out }) };
}

const TICK = 5 * 60_000;
/** Keeps up with the clock in steps of five minutes, which is as fine as the day's line can be read. */
export function useSleepDay(reading: HealthReading | null, chosen: number | null, birthYear: number | undefined): SleepDay | null {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const refresh = () => setNow(before => Date.now() - before >= TICK ? Date.now() : before);
    const timer = window.setInterval(refresh, 60_000);
    window.addEventListener('focus', refresh); document.addEventListener('visibilitychange', refresh);
    return () => { window.clearInterval(timer); window.removeEventListener('focus', refresh); document.removeEventListener('visibilitychange', refresh); };
  }, []);
  // A reading can hold a night that ended after the last tick.
  return useMemo(() => reading && sleepDay(reading, chosen ?? usualNeed(birthYear, now), Math.max(now, reading.readAt)), [reading, chosen, birthYear, now]);
}
