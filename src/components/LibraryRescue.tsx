import { useEffect, useRef, useState } from 'react';
import { createRescueFile } from '@/core/libraryRescue';
import { WorkoutError } from '@/core/workouts';
import { isShareCancel, saveRescueFile } from '@/mobile/workoutBackupExport';
import type { WorkoutState } from '@/store/useWorkoutStore';
import { LiveStatus } from './LiveStatus';

type Save = (text: string, exportedAt: number) => Promise<'download' | 'share'>;

/** Offered only after a load failed: saves the stored data as read, so it is never trapped on the device. */
export function LibraryRescue({ read, save = saveRescueFile, now = Date.now }:
  { read: WorkoutState['readStoredRecord']; save?: Save; now?: () => number }) {
  const [message, setMessage] = useState('');
  const [saving, setSaving] = useState(false);
  const pending = useRef(false);
  const button = useRef<HTMLButtonElement>(null);
  // Saving disables the button, and the browser then drops keyboard focus to the page. Give it back once the save
  // ends, unless the person has moved focus since.
  const refocus = useRef(false);
  useEffect(() => {
    if (saving || !refocus.current) return;
    refocus.current = false;
    if (!document.activeElement || document.activeElement === document.body) button.current?.focus();
  }, [saving]);
  async function rescue() {
    if (pending.current) return;
    pending.current = true; refocus.current = document.activeElement === button.current;
    setSaving(true); setMessage('');
    try {
      const record = await read();
      if (record === undefined) { setMessage('No saved workout data was found on this device.'); return; }
      const at = now();
      const mode = await save(createRescueFile(record, at), at);
      setMessage(mode === 'share' ? 'Share sheet closed. Keep the saved file: it holds your stored workout data.'
        : 'Download requested. Keep the file: it holds your stored workout data.');
    } catch (error) {
      setMessage(isShareCancel(error) ? 'The file may not have been saved. Your data is still stored on this device.'
        : error instanceof WorkoutError ? error.message : 'The file could not be saved. Your data is still stored on this device.');
    } finally { pending.current = false; setSaving(false); }
  }
  return <div className="mt-3 space-y-2">
    <p>If reloading keeps failing, save the stored data as a file. The app cannot restore that file, but it keeps everything that was saved so it can be repaired.</p>
    <button ref={button} type="button" disabled={saving} className="underline underline-offset-4" onClick={() => { void rescue(); }}>
      {saving ? 'Saving unreadable data…' : 'Save unreadable data as a file'}</button>
    {/* Emptied at the start of each save, so the next outcome is a change even when its words are the same. */}
    <LiveStatus message={message} />
  </div>;
}
