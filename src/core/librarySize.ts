import type { WorkoutData } from '@/types/workout';

/** Restore refuses a backup file larger than this many UTF-8 bytes. */
export const BACKUP_FILE_BYTES = 4 * 1024 * 1024;
/**
 * Cloud sync refuses a library whose Postgres `jsonb::text` form is larger than
 * this many bytes (`octet_length(value::text)` in every sync migration).
 */
export const CLOUD_LIBRARY_BYTES = 4_194_304;
/**
 * The largest library this device saves, in measured bytes. The headroom keeps a
 * full library clear of both real limits even if a later wrapper or encoding
 * detail costs a few bytes more than measured here.
 */
export const MAX_LIBRARY_BYTES = Math.min(BACKUP_FILE_BYTES, CLOUD_LIBRARY_BYTES) - 64 * 1024;
export const MAX_COMPLETED_WORKOUTS = 1000;
/**
 * The earlier cap, in UTF-16 characters of `JSON.stringify`. Every record within
 * it stays valid so no saved library becomes unreadable after an update.
 */
export const LEGACY_LIBRARY_CHARACTERS = 1_000_000;

// `createWorkoutBackup` wraps the library as {format, version, exportedAt, data};
// a 16-digit exportedAt is the longest valid timestamp (8.64e15).
const BACKUP_WRAPPER_BYTES = JSON.stringify({ format: 'gymbro-ai-workout-backup', version: 1, exportedAt: 8.64e15, data: 0 }).length - 1;

/**
 * Length of a JSON number as Postgres prints it after storing it as numeric.
 * JavaScript writes very small or very large numbers in exponent form, which
 * Postgres expands to plain decimals: 5e-324 becomes 326 characters.
 */
export function postgresNumberLength(token: string): number {
  const match = /^(-?)(\d+)(?:\.(\d+))?(?:[eE]([+-]?\d+))?$/.exec(token);
  if (!match) throw new Error(`Not a JSON number: ${token}`);
  if (match[4] === undefined) return token.length;
  const digits = (match[2] + (match[3] ?? '')).replace(/^0+(?=\d)/, '');
  const point = match[2].length + Number(match[4]);
  const body = point <= 0 ? 2 - point + digits.length : point >= digits.length ? point : digits.length + 1;
  return match[1].length + body;
}

export interface LibrarySize {
  /** UTF-8 bytes of the backup file this library exports to. */
  readonly backupBytes: number;
  /** UTF-8 bytes of the library's Postgres jsonb text form, as the cloud check measures it. */
  readonly cloudBytes: number;
}
/**
 * Measures `JSON.stringify` output in one pass. Postgres prints the same JSON with
 * ": " and ", " separators, identical string escapes and UTF-8 text, so the cloud
 * form differs only by one byte per separator and by expanded exponent numbers.
 */
export function measureLibraryJson(text: string): LibrarySize {
  let bytes = 0, extra = 0;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code === 34) {
      bytes += 1;
      for (i++; i < text.length; i++) {
        const char = text.charCodeAt(i);
        if (char === 34) { bytes += 1; break; }
        // An escape is ASCII; skipping the escaped character keeps \" inside the string.
        if (char === 92) { bytes += 2; i++; continue; }
        // JSON.stringify escapes lone surrogates, so each raw surrogate is half of a 4-byte pair.
        bytes += char < 0x80 ? 1 : char < 0x800 || (char >= 0xd800 && char <= 0xdfff) ? 2 : 3;
      }
    } else if (code === 44 || code === 58) { bytes += 1; extra += 1; }
    else if (code === 45 || (code >= 48 && code <= 57)) {
      let end = i + 1, exponent = false;
      for (; end < text.length; end++) {
        const char = text.charCodeAt(end);
        if (char === 101 || char === 69) exponent = true;
        else if (!(char === 43 || char === 45 || char === 46 || (char >= 48 && char <= 57))) break;
      }
      bytes += end - i;
      if (exponent) extra += postgresNumberLength(text.slice(i, end)) - (end - i);
      i = end - 1;
    } else bytes += 1;
  }
  return { backupBytes: bytes + BACKUP_WRAPPER_BYTES, cloudBytes: bytes + extra };
}
const measured = (size: LibrarySize) => Math.max(size.backupBytes, size.cloudBytes);

/** What libraryFits compares for one serialized library; bytes are left out while the old cap admits it. */
export interface LibraryFit {
  readonly characters: number;
  readonly bytes?: number;
}
export function measureLibraryFit(text: string): LibraryFit {
  return text.length <= LEGACY_LIBRARY_CHARACTERS ? { characters: text.length }
    : { characters: text.length, bytes: measured(measureLibraryJson(text)) };
}
export function fitsLibrary(fit: LibraryFit): boolean {
  return fit.characters <= LEGACY_LIBRARY_CHARACTERS || (fit.bytes !== undefined && fit.bytes <= MAX_LIBRARY_BYTES);
}
/** True when a serialized library fits on this device, in a backup file and in the cloud. */
export function libraryFits(text: string): boolean {
  return fitsLibrary(measureLibraryFit(text));
}
/**
 * The fit of the same text after an integer outside any string gains `digits` digits, as when the revision
 * goes from 9 to 10. A digit is one character and one byte in the backup and the Postgres form alike, and
 * JSON prints a safe integer without an exponent, so every count moves by exactly `digits`. Undefined when
 * the result crosses the old cap but the bytes were never measured: the caller must measure the text.
 */
export function fitWithAddedDigits(fit: LibraryFit, digits: number): LibraryFit | undefined {
  const characters = fit.characters + digits;
  if (fit.bytes !== undefined) return { characters, bytes: fit.bytes + digits };
  return characters <= LEGACY_LIBRARY_CHARACTERS ? { characters } : undefined;
}
export interface LibraryUsage {
  readonly workouts: number;
  readonly bytes: number;
  /**
   * Storage use under the same rule as libraryFits: a log is over the storage
   * limit only when it is over both the byte limit and the old character cap.
   */
  readonly storage: number;
  /** The fuller of the workout count and storage, from 0; 1 or more means full. */
  readonly fraction: number;
}
export function libraryUsage(data: WorkoutData): LibraryUsage {
  const text = JSON.stringify(data);
  const bytes = measured(measureLibraryJson(text));
  const storage = Math.min(bytes / MAX_LIBRARY_BYTES, text.length / LEGACY_LIBRARY_CHARACTERS);
  return { workouts: data.history.length, bytes, storage, fraction: Math.max(data.history.length / MAX_COMPLETED_WORKOUTS, storage) };
}
