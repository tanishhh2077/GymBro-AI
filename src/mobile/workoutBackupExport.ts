import { Capacitor } from '@capacitor/core';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { parseWorkoutBackup } from '@/core/workoutBackup';
import { parseRoutineShare, routineShareFilename } from '@/core/routineShare';
import { APP_NAME, EXPORT_FILE_PREFIX } from '@/core/names';
import { WorkoutError } from '@/core/workouts';
import { createWorkoutCsv } from '@/core/workoutCsv';
import type { WorkoutData } from '@/types/workout';

let exporting = false;

export async function saveWorkoutBackup(text: string): Promise<'download' | 'share'> {
  // The text is createWorkoutBackup's export of this device's saved workouts.
  const backup = parseWorkoutBackup(text, 'device');
  return saveWorkoutFile(text, backup.exportedAt, 'json');
}

export async function saveWorkoutCsv(data: WorkoutData, exportedAt: number): Promise<'download' | 'share'> {
  if (!Number.isSafeInteger(exportedAt) || exportedAt < 0 || exportedAt > 8.64e15) {
    throw new WorkoutError('validation', 'CSV export needs a valid current time.');
  }
  return saveWorkoutFile(createWorkoutCsv(data), exportedAt, 'csv');
}

export async function saveRoutineFile(text: string): Promise<'download' | 'share'> {
  const routine = parseRoutineShare(text);
  return saveWorkoutFile(text, Date.now(), 'json', { filename: routineShareFilename(routine.name), title: `${APP_NAME} routine`, dialogTitle: 'Save your routine' });
}

/** Saves a rescue file of a library the app could not open (core/libraryRescue). Same local
 * download/share path as backups; nothing is uploaded. */
export async function saveRescueFile(text: string, exportedAt: number): Promise<'download' | 'share'> {
  return saveWorkoutFile(text, exportedAt, 'json', { filename: `${EXPORT_FILE_PREFIX}-unreadable-library-${localDate(exportedAt)}.json`,
    title: `${APP_NAME} unreadable workout data`, dialogTitle: 'Save your unreadable workout data' });
}

/** Saves one rep-labeling study file the user chose to export. Same local
 * download/share path as backups; nothing is uploaded. */
export async function saveStudyFile(text: string, filename: string, format: 'json' | 'csv'): Promise<'download' | 'share'> {
  return saveStudyFiles([{ text, filename, format }]);
}

export interface StudyFile { text: string; filename: string; format: 'json' | 'csv' }

/** Saves several study files in one share sheet (one download each in a
 * browser), so a labeled video needs one tap instead of three. */
export async function saveStudyFiles(files: readonly StudyFile[]): Promise<'download' | 'share'> {
  if (files.length === 0 || files.length > 3) throw new WorkoutError('validation', 'Choose one to three study files to save.');
  for (const { filename, format } of files) {
    // The native path strips the extension by length, so it must match.
    if (!/^[A-Za-z0-9._-]{1,120}$/.test(filename) || !filename.endsWith(`.${format}`)) {
      throw new WorkoutError('validation', 'The study file name is not valid.');
    }
  }
  if (new Set(files.map(f => f.filename)).size !== files.length) throw new WorkoutError('validation', 'Each study file needs its own name.');
  const many = files.length > 1;
  return saveFiles(files, { title: many ? `${APP_NAME} study files` : `${APP_NAME} study file`, dialogTitle: many ? 'Save your study files' : 'Save your study file' });
}

class UnconfirmedShareError extends Error {
  constructor() { super('The share destination could not be confirmed.'); }
}

/** The sheet was dismissed, or Android returned without confirming a recipient. */
export function isShareCancel(error: unknown): boolean {
  return error instanceof UnconfirmedShareError || (error instanceof Error && error.message === 'Share canceled');
}

/** YYYY-MM-DD on the device's calendar, so a file saved at 7 PM in Chicago is named for that
 * day rather than the next UTC day. Only the name uses local time; file contents are unchanged. */
function localDate(time: number): string {
  const date = new Date(time);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

async function saveWorkoutFile(text: string, exportedAt: number, format: 'json' | 'csv', options?: { filename: string; title: string; dialogTitle: string }): Promise<'download' | 'share'> {
  return saveFiles([{ text, format, filename: options?.filename ?? `${EXPORT_FILE_PREFIX}-workouts-${localDate(exportedAt)}.${format}` }], {
    title: options?.title ?? (format === 'json' ? `${APP_NAME} workout backup` : `${APP_NAME} workout CSV`),
    dialogTitle: options?.dialogTitle ?? (format === 'json' ? 'Save your workout backup' : 'Save your workout CSV'),
  });
}

async function saveFiles(files: readonly StudyFile[], labels: { title: string; dialogTitle: string }): Promise<'download' | 'share'> {
  if (exporting) throw new WorkoutError('validation', 'A workout export is already open. Finish it before exporting again.');
  exporting = true;
  try {
    if (Capacitor.isNativePlatform()) {
      // Every path a write was attempted for, so a failure removes partial copies too.
      const attempted: string[] = [];
      try {
        const uris: string[] = [];
        for (const { text, filename, format } of files) {
          const id = Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join('');
          // Keep native exports within the directory allowed by Android's FileProvider.
          const path = `gymbro-exports/${filename.slice(0, -(format.length + 1))}-${id}.${format}`;
          attempted.push(path);
          uris.push((await Filesystem.writeFile({ path, data: text, directory: Directory.Cache, encoding: Encoding.UTF8, recursive: true })).uri);
        }
        const result = await Share.share({ ...labels, files: uris });
        // Capacitor can resolve a cancelled chooser after Activity.onStop with
        // no chosen component. A resolved call alone does not confirm handoff.
        if (Capacitor.getPlatform() === 'android' && !result.activityType) throw new UnconfirmedShareError();
        // Android recipients can read after handoff. The OS manages these cache artifacts.
        return 'share';
      } catch (error) {
        // A missing callback cannot establish whether a recipient read the files.
        // Retain them for asynchronous reads, but leave the caller's marks unsaved.
        if (error instanceof UnconfirmedShareError) throw error;
        let cleanupFailed = false;
        for (const path of attempted) {
          try { await Filesystem.deleteFile({ path, directory: Directory.Cache }); }
          catch (cleanupFailure) {
            if ((cleanupFailure as { code?: string } | null)?.code !== 'OS-PLUG-FILE-0008') cleanupFailed = true;
          }
        }
        if (cleanupFailed) {
          throw new WorkoutError('storage', 'File sharing could not be confirmed and its temporary cache copy could not be removed.');
        }
        throw error;
      }
    }
    for (const { text, filename, format } of files) {
      const type = format === 'json' ? 'application/json;charset=utf-8' : 'text/csv;charset=utf-8';
      const url = URL.createObjectURL(new Blob([text], { type }));
      const anchor = document.createElement('a');
      anchor.href = url; anchor.download = filename; anchor.hidden = true;
      try { document.body.append(anchor); anchor.click(); }
      catch (error) { URL.revokeObjectURL(url); throw error; }
      finally { anchor.remove(); }
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
    return 'download';
  } finally { exporting = false; }
}
