import type { WorkoutData } from '@/types/workout';
import { createWorkoutBackup, MAX_BACKUP_BYTES, parseWorkoutBackup, type WorkoutBackup } from './workoutBackup';
import { Sha256 } from './sha256';
import { WorkoutError } from './workouts';

/**
 * A safety copy is the library saved as a file in the app's private native
 * folder, which the phone does not clear under storage pressure (unlike the
 * web view's IndexedDB). It wraps an ordinary backup, so restoring it reuses
 * the validated, additive backup restore. Proposal option A, D-070.
 */
export const SAFETY_COPY_FORMAT = 'gymbro-ai-safety-copy';
/** A backup plus the small wrapper. */
const MAX_SAFETY_COPY_CHARS = MAX_BACKUP_BYTES + 1024;

export interface SafetyCopy {
  readonly savedAt: number;
  /** The library revision the copy was taken from. Revisions only grow within one library. */
  readonly revision: number;
  readonly backup: WorkoutBackup;
}

export function createSafetyCopy(data: WorkoutData, savedAt: number): string {
  const backup = JSON.parse(createWorkoutBackup(data, savedAt)) as unknown;
  return JSON.stringify({ format: SAFETY_COPY_FORMAT, version: 1, savedAt, revision: data.revision, backup });
}

export function parseSafetyCopy(text: string): SafetyCopy {
  if (typeof text !== 'string' || text.length > MAX_SAFETY_COPY_CHARS) throw new WorkoutError('validation', 'The safety copy is too large.');
  let item: Record<string, unknown>;
  try { item = JSON.parse(text) as Record<string, unknown>; }
  catch { throw new WorkoutError('validation', 'The safety copy is not valid JSON.'); }
  const fields = ['format', 'version', 'savedAt', 'revision', 'backup'];
  if (!item || typeof item !== 'object' || Array.isArray(item) || Object.keys(item).length !== fields.length ||
      !fields.every(key => Object.prototype.hasOwnProperty.call(item, key)) ||
      item.format !== SAFETY_COPY_FORMAT || item.version !== 1 ||
      !Number.isSafeInteger(item.savedAt) || (item.savedAt as number) < 0 ||
      !Number.isSafeInteger(item.revision) || (item.revision as number) < 0) {
    throw new WorkoutError('validation', 'The safety copy format is not supported.');
  }
  const backup = parseWorkoutBackup(JSON.stringify(item.backup), 'safety-copy');
  if (backup.data.revision !== item.revision) throw new WorkoutError('validation', 'The safety copy revision does not match its records.');
  return { savedAt: item.savedAt as number, revision: item.revision as number, backup };
}

/** True when the library holds anything a person entered. */
export function hasRecords(data: WorkoutData): boolean {
  return data.active !== null || data.history.length > 0 || (data.routines?.length ?? 0) > 0 ||
    (data.goals?.length ?? 0) > 0 || (data.bodyLog?.length ?? 0) > 0 || Object.keys(data.exerciseNotes ?? {}).length > 0 ||
    Object.keys(data.training ?? {}).length > 0 || Object.keys(data.about ?? {}).length > 0;
}

/**
 * 'offer' holds back every write and offers a restore: the copy has records
 * and is newer than this library, or this library is empty. That is what
 * remains after the phone clears app storage, and writing would overwrite the
 * only surviving copy with the empty library.
 */
export function safetyCopyDecision(current: WorkoutData, copy: SafetyCopy | null): 'write' | 'offer' {
  if (!copy || !hasRecords(copy.backup.data)) return 'write';
  return copy.revision > current.revision || !hasRecords(current) ? 'offer' : 'write';
}

/** Two alternating files per library; a crash mid-write damages at most the one being written. */
export function safetyCopyPaths(libraryName: string): readonly [string, string] {
  const digest = new Sha256().update(new TextEncoder().encode(libraryName)).digest();
  // A hash keeps account e-mail addresses and IDs out of file names.
  const id = Array.from(digest.slice(0, 16), byte => byte.toString(16).padStart(2, '0')).join('');
  return [`gymbro-safety/${id}-a.json`, `gymbro-safety/${id}-b.json`];
}
