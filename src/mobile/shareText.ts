import { Capacitor } from '@capacitor/core';
import { Share } from '@capacitor/share';
import { isShareCancel } from './workoutBackupExport';

/** Hands text to the share sheet, or copies it where there is none. Nothing is sent by the app itself. */
export async function shareText(text: string, title: string): Promise<'shared' | 'copied' | 'cancelled'> {
  try {
    if (Capacitor.isNativePlatform()) { await Share.share({ title, text, dialogTitle: title }); return 'shared'; }
    if (typeof navigator.share === 'function') { await navigator.share({ title, text }); return 'shared'; }
  } catch (error) {
    if (isShareCancel(error) || (error instanceof DOMException && error.name === 'AbortError')) return 'cancelled';
    throw error;
  }
  await navigator.clipboard.writeText(text);
  return 'copied';
}
