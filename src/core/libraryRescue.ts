import { APP_NAME } from './names';
import { WorkoutError } from './workouts';

/**
 * A rescue file holds the stored library as it was read, without
 * validation, for when the app cannot open it. It is not a backup: the app
 * does not restore it. It exists so a person can repair the data by hand
 * instead of losing it. Values JSON cannot represent are tagged as objects with
 * one key starting with "$". Tags are not escaped, so a stored object that
 * already looks like a tag reads the same as one.
 */
export const RESCUE_FORMAT = 'gymbro-ai-unreadable-library';

function tagged(this: unknown, key: string, value: unknown): unknown {
  // `this[key]` is the value before any toJSON call, so Dates arrive here as strings already.
  const original = (this as Record<string, unknown>)[key];
  if (original === undefined && key !== '') return { $undefined: true };
  if (original instanceof Date && Number.isNaN(original.getTime())) return { $date: 'Invalid Date' };
  if (original instanceof RegExp) return { $regexp: String(original) };
  if (original instanceof Error) return { $error: { name: original.name, message: original.message } };
  if (typeof value === 'bigint') return { $bigint: value.toString() };
  if (typeof value === 'number' && (!Number.isFinite(value) || Object.is(value, -0))) return { $number: Object.is(value, -0) ? '-0' : String(value) };
  if (value instanceof Map) return { $map: [...value.entries()] };
  if (value instanceof Set) return { $set: [...value.values()] };
  if (value instanceof Uint8Array || value instanceof DataView) return { $bytes: Array.from(new Uint8Array(value.buffer, value.byteOffset, value.byteLength)) };
  // Other typed arrays keep their element type and values, not raw bytes.
  if (ArrayBuffer.isView(value)) return { $typed: value.constructor.name, values: Array.from(value as unknown as ArrayLike<number | bigint>, item => typeof item === 'bigint' ? item.toString() : item) };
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
      note: `${APP_NAME} could not open this saved workout library. This file is the stored data as read, for manual repair; values JSON cannot hold are tagged with keys starting with $. The app cannot restore it directly.`,
      record }, tagged);
  } catch {
    throw new WorkoutError('storage', 'The saved data could not be written as a file. It is still stored on this device.');
  }
}
