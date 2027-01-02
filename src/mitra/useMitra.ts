import { useEffect, useState } from 'react';
import { mitraDevice } from '@/mobile/mitraDevice';
import { createMitraStore, type MitraStore } from '@/store/mitraStore';

/** Mitra for the account in use. The iPhone's AI can become ready later, so it is asked again on coming back. */
export function useMitra(scope: string): MitraStore {
  const [store] = useState(() => createMitraStore(mitraDevice(), scope));
  useEffect(() => {
    void store.getState().start();
    const back = () => { if (!document.hidden) void store.getState().start(); };
    document.addEventListener('visibilitychange', back);
    return () => document.removeEventListener('visibilitychange', back);
  }, [store]);
  return store;
}
