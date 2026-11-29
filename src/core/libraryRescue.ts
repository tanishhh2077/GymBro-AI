import { WorkoutError } from './workouts';

/**
 * A rescue file holds the stored library exactly as it was read, without
 * validation, for when the app cannot open it. It is not a backup: the app
 * does not restore it. It exists so a person can repair the data by hand
 * instead of losing it. Values JSON cannot represent are tagged, not dropped.
 */
export const RESCUE_FORMAT = 'gymbro-ai-unreadable-library';

function tagged(this: unknown, key: string, value: unknown): unknown {
  // `this[key]` is the value before any toJSON call, so Dates arrive here as strings already.
  const original = (this as Record<string, unknown>)[key];
  if (original === undefined && key !== '') return { $undefined: true };
  if (typeof value === 'bigint') return { $bigint: value.toString() };
  if (typeof value === 'number' && !Number.isFinite(value)) return { $number: String(value) };
  if (value instanceof Map) return { $map: [...value.entries()] };
  if (value instanceof Set) return { $set: [...value.values()] };
  if (ArrayBuffer.isView(value)) return { $bytes: Array.from(new Uint8Array(value.buffer, value.byteOffset, value.byteLength)) };
  if (value instanceof ArrayBuffer) return { $bytes: Array.from(new Uint8Array(value)) };
  if (typeof Blob !== 'undefined' && value instanceof Blob) return { $blob: { type: value.type, size: value.size, saved: false } };
  return value;
}

export function createRescueFile(record: unknown, exportedAt: number): string {
  if (!Number.isSafeInteger(exportedAt) || exportedAt < 0 || exportedAt > 8.64e15) {
    throw new WorkoutError('validation', 'The rescue file needs a valid current time.');
  }
  try {
    return JSON.stringify({ format: RESCUE_FORMAT, version: 1, exportedAt,
      note: 'GymBro AI could not open this saved workout library. This file is the stored data exactly as read, for manual repair. The app cannot restore it directly.',
      record }, tagged);
  } catch {
    throw new WorkoutError('storage', 'The saved data could not be written as a file. It is still stored on this device.');
  }
}
