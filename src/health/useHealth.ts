import { useEffect, useState } from 'react';
import { useStore } from 'zustand';
import { deviceHealth } from '@/mobile/healthSource';
import { createHealthStore, type HealthStore } from '@/store/healthStore';

/** Apple Health for the account in use, read when the app opens and again when the person comes back to it. */
export function useHealth(scope: string): HealthStore {
  const [store] = useState(() => createHealthStore(deviceHealth(), scope));
  useEffect(() => {
    void store.getState().start();
    const back = () => { if (!document.hidden) void store.getState().refresh(); };
    document.addEventListener('visibilitychange', back);
    return () => document.removeEventListener('visibilitychange', back);
  }, [store]);
  return store;
}
/** What Health has given, or null while it is off or silent. */
export const useHealthReading = (store: HealthStore) => useStore(store, state => state.reading);
