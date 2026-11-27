// Synthetic schema6 libraries at the measured size limit. Shared by Vitest and
// scripts/test-sync-db.mjs (Node strips the types), so imports name their .ts files.
import { measureLibraryJson, MAX_LIBRARY_BYTES } from '../src/core/librarySize.ts';

interface LimitWorkout { note: string }
interface LimitLibrary { revision: number; history: LimitWorkout[] }

const utf8 = (text: string) => new TextEncoder().encode(text).byteLength;
/** A note of exactly `bytes` UTF-8 bytes (1-3000) within the 1000-character limit. */
export function noteOfBytes(bytes: number): string {
  if (!Number.isInteger(bytes) || bytes < 1 || bytes > 3000) throw new Error(`A note cannot hold ${bytes} bytes.`);
  const wide = Math.max(0, Math.ceil((bytes - 1000) / 2));
  return '€'.repeat(wide) + 'x'.repeat(bytes - 3 * wide);
}
const longId = (tag: string) => `${tag}-`.padEnd(80, 'x');

/**
 * A completed workout built from the costliest content per character: 3-byte
 * text at the 80-character name limit, a 3000-byte note, 80-character IDs,
 * escaped characters, a 4-byte emoji and weights in exponent form, which
 * Postgres prints as long decimals (5e-324 becomes 326 characters).
 */
export function worstCaseWorkout(index: number) {
  return { ...workoutContent(index), finishedAt: 8.64e15, note: noteOfBytes(3000) };
}
function workoutContent(index: number) {
  const id = (tag: string) => longId(`${tag}${index}`);
  return {
    id: id('w'), name: '€'.repeat(80), unit: 'kg' as const, startedAt: 8.64e15 - 1,
    exercises: [
      { id: id('a'), name: '€'.repeat(80), superset: id('g'), targetSets: 100, targetReps: 1000, targetWeight: 1e-7,
        sets: [{ id: id('s'), reps: 1000, weight: 5e-324, kind: 'warmup' as const, rpe: 9.5 },
          { id: id('t'), reps: 1000, weight: 1234.5678901234567 }] },
      { id: id('b'), name: 'Dip "assisted" \\ 😀\t€', superset: id('g'), bodyweight: true as const,
        sets: [{ id: id('u'), reps: 1, weight: -1.5e-7, rpe: 10 }] },
    ],
  };
}
/** A library with one of every other record kind, also carrying multi-byte text and exponent numbers. */
export function worstCaseLibrary(revision = 9) {
  return {
    version: 6 as const, revision,
    active: { ...workoutContent(-1), finishedAt: null },
    history: [] as ReturnType<typeof worstCaseWorkout>[],
    routines: [{ id: longId('r'), name: '€'.repeat(80), unit: 'lb' as const,
      exercises: [{ id: longId('re'), name: '€'.repeat(80), targetSets: 1, targetReps: 1, targetWeight: 5e-324 }] }],
    goals: [{ id: longId('goal'), name: '€'.repeat(80), unit: 'kg' as const, weight: 5e-324, reps: 1000, createdAt: 8.64e15 }],
    bodyLog: [{ id: longId('body'), date: 8.64e15, weight: 1e-7, unit: 'kg' as const, lengthUnit: 'cm' as const,
      measurements: { neck: 5e-324, leftThigh: 499.99999999999994 }, note: '€'.repeat(500) }],
    exerciseNotes: { ['€'.repeat(80)]: '€'.repeat(500), 'Row "wide"': 'a\nb\t"c" \\ 😀' },
  };
}
/**
 * Appends worst-case workouts until the library's measured size reaches
 * `limit`, then shortens the last two notes so it lands exactly on it.
 */
export function fillToLibraryLimit<T extends LimitLibrary>(library: T, record: (index: number) => T['history'][number],
  limit = MAX_LIBRARY_BYTES): T {
  const measure = (value: unknown) => {
    const size = measureLibraryJson(JSON.stringify(value));
    return Math.max(size.backupBytes, size.cloudBytes);
  };
  let total = measure(library);
  while (total < limit) {
    const added = record(library.history.length);
    total += measureLibraryJson(JSON.stringify(added)).cloudBytes + (library.history.length ? 2 : 0);
    library.history.push(added);
  }
  let excess = total - limit;
  for (const item of library.history.slice(-2).reverse()) {
    const cut = Math.min(excess, utf8(item.note) - 1);
    item.note = noteOfBytes(utf8(item.note) - cut); excess -= cut;
  }
  if (excess || measure(library) !== limit) throw new Error('The fixture could not land exactly on the size limit.');
  return library;
}
