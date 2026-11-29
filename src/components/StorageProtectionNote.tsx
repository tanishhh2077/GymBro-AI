import { useEffect, useState } from 'react';
import { storageProtection, storageProtectionMessage, type StorageProtection } from '@/core/storageProtection';

/** Says whether this device agreed to keep app data when storage runs low. */
export function StorageProtectionNote({ check = storageProtection }: { check?: () => Promise<StorageProtection> }) {
  const [answer, setAnswer] = useState<StorageProtection | null>(null);
  useEffect(() => {
    let live = true;
    void check().then(result => { if (live) setAnswer(result); });
    return () => { live = false; };
  }, [check]);
  if (!answer) return null;
  return <p className={`text-sm ${answer === 'persisted' ? 'text-slate-400' : 'text-warn'}`}>{storageProtectionMessage(answer)}</p>;
}
