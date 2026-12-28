import { useSyncExternalStore } from 'react';
import type { SyncStatus, SyncView } from '@/store/autoSync';

export function useSyncStatus(sync: SyncView): SyncStatus {
  return useSyncExternalStore(sync.subscribe, sync.getStatus);
}
export function syncHeadline({ phase, syncedAt }: SyncStatus): string {
  if (phase === 'syncing') return 'Syncing…';
  if (phase === 'signed-out') return 'Sign in again to sync';
  if (phase === 'problem') return 'Not syncing';
  if (phase === 'waiting' || syncedAt === null) return 'Waiting to sync';
  return `Synced at ${new Date(syncedAt).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}`;
}
