import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import {
  BACKUP_FILE_BYTES, CLOUD_LIBRARY_BYTES, LEGACY_LIBRARY_CHARACTERS, MAX_COMPLETED_WORKOUTS, MAX_LIBRARY_BYTES,
  fitsLibrary, fitWithAddedDigits, libraryFits, libraryUsage, libraryWarning, measureLibraryFit, measureLibraryJson, postgresNumberLength,
} from './librarySize';
import { emptyWorkoutData } from './workouts';
import type { WorkoutData } from '@/types/workout';
import { worstCaseLibrary, worstCaseWorkout } from '../../tests/libraryLimit';

const utf8 = (text: string) => new TextEncoder().encode(text).byteLength;
// The Postgres jsonb text form of these values, checked against PostgreSQL 17 by scripts/test-sync-db.mjs.
const cloudText = (json: string) => {
  let out = '', inString = false;
  for (let i = 0; i < json.length; i++) {
    const c = json[i];
    if (inString) { out += c; if (c === '\\') out += json[++i]; else if (c === '"') inString = false; }
    else if (c === '"') { inString = true; out += c; }
    else out += c === ':' || c === ',' ? `${c} ` : c;
  }
  return out;
};

describe('library size limits', () => {
  it('derives one byte limit with headroom below the backup file and cloud limits', () => {
    expect(BACKUP_FILE_BYTES).toBe(4 * 1024 * 1024);
    expect(CLOUD_LIBRARY_BYTES).toBe(4_194_304);
    expect(MAX_LIBRARY_BYTES).toBe(4_194_304 - 64 * 1024);
    expect(MAX_COMPLETED_WORKOUTS).toBe(1000);
    expect(LEGACY_LIBRARY_CHARACTERS).toBe(1_000_000);
  });
  it('mirrors the cloud size check in every sync migration', () => {
    const folder = join(process.cwd(), 'supabase', 'migrations');
    const limits = readdirSync(folder).filter(file => file.endsWith('.sql'))
      .flatMap(file => [...readFileSync(join(folder, file), 'utf8').matchAll(/octet_length\(value::text\) > (\d+)/g)].map(match => Number(match[1])));
    expect(limits.length).toBeGreaterThanOrEqual(5);
    expect(new Set(limits)).toEqual(new Set([CLOUD_LIBRARY_BYTES]));
  });
});

describe('measureLibraryJson', () => {
  it('counts ASCII JSON and the separators Postgres widens', () => {
    const json = JSON.stringify({ version: 6, revision: 12, active: null, history: [{ a: [1, 2, 3], b: 'x' }] });
    const size = measureLibraryJson(json);
    expect(size.backupBytes).toBe(utf8(JSON.stringify({ format: 'gymbro-ai-workout-backup', version: 1, exportedAt: 8.64e15, data: JSON.parse(json) })));
    expect(size.cloudBytes).toBe(cloudText(json).length);
  });
  it('counts UTF-8 bytes of multi-byte text and ignores separators and escapes inside strings', () => {
    const value = { n: 'é€😀', note: 'a, b: "c" \\ d\nline\tend', id: '\u0001' };
    const json = JSON.stringify(value);
    const size = measureLibraryJson(json);
    expect(size.cloudBytes).toBe(utf8(cloudText(json)));
    expect(size.cloudBytes - utf8(json)).toBe(5);
  });
  it('counts the decimal form Postgres prints for exponent-form numbers', () => {
    expect(postgresNumberLength('5e-324')).toBe(326);
    expect(postgresNumberLength('1.5e-7')).toBe('0.00000015'.length);
    expect(postgresNumberLength('-1e-7')).toBe('-0.0000001'.length);
    expect(postgresNumberLength('1e+21')).toBe('1000000000000000000000'.length);
    expect(postgresNumberLength('1.25e+1')).toBe('12.5'.length);
    for (const plain of ['0', '-1000', '0.1', '10000', '8640000000000000', '0.30000000000000004']) expect(postgresNumberLength(plain)).toBe(plain.length);
    const json = JSON.stringify({ w: [5e-324, 1e-7, 2.5, true, false, null] });
    expect(measureLibraryJson(json).cloudBytes).toBe(cloudText(json).length + (326 - 6) + (9 - 4));
  });
});

describe('libraryFits and libraryUsage', () => {
  it('accepts every record under the old character cap and otherwise compares the measured bytes', () => {
    // Old-valid tiny weights expand past the cloud limit in Postgres, but stay readable here.
    const legacy = JSON.stringify({ w: Array.from({ length: 13_000 }, () => 5e-324) });
    expect(legacy.length).toBeLessThanOrEqual(LEGACY_LIBRARY_CHARACTERS);
    expect(measureLibraryJson(legacy).cloudBytes).toBeGreaterThan(CLOUD_LIBRARY_BYTES);
    expect(libraryFits(legacy)).toBe(true);
    const over = JSON.stringify({ w: Array.from({ length: 170_000 }, () => 5e-324) });
    expect(over.length).toBeGreaterThan(LEGACY_LIBRARY_CHARACTERS);
    expect(libraryFits(over)).toBe(false);
    const big = JSON.stringify({ n: 'x'.repeat(2_000_000) });
    expect(libraryFits(big)).toBe(true);
  });
  it('keeps what libraryFits compares and measures bytes only above the old character cap', () => {
    const small = JSON.stringify({ w: Array.from({ length: 13_000 }, () => 5e-324) });
    expect(measureLibraryFit(small)).toEqual({ characters: small.length });
    expect(fitsLibrary(measureLibraryFit(small))).toBe(true);
    const over = JSON.stringify({ w: Array.from({ length: 170_000 }, () => 5e-324) });
    const size = measureLibraryJson(over);
    expect(measureLibraryFit(over)).toEqual({ characters: over.length, bytes: Math.max(size.backupBytes, size.cloudBytes) });
    expect(fitsLibrary(measureLibraryFit(over))).toBe(false);
    expect(fitsLibrary({ characters: LEGACY_LIBRARY_CHARACTERS })).toBe(true);
    expect(fitsLibrary({ characters: LEGACY_LIBRARY_CHARACTERS + 1 })).toBe(false);
    expect(fitsLibrary({ characters: LEGACY_LIBRARY_CHARACTERS + 1, bytes: MAX_LIBRARY_BYTES })).toBe(true);
    expect(fitsLibrary({ characters: LEGACY_LIBRARY_CHARACTERS + 1, bytes: MAX_LIBRARY_BYTES + 1 })).toBe(false);
  });
  it('adjusts the fit for a longer revision exactly as measuring the new text would', () => {
    // Multi-byte text, escapes and exponent numbers, above and below the old character cap.
    const large = { ...worstCaseLibrary(0), history: Array.from({ length: 450 }, (_, i) => worstCaseWorkout(i)) };
    const small = { ...worstCaseLibrary(0), history: [worstCaseWorkout(0)] };
    expect(JSON.stringify(large).length).toBeGreaterThan(LEGACY_LIBRARY_CHARACTERS);
    for (const library of [large, small]) {
      for (const revision of [0, 8, 9, 99, 12_345, 999_999_999_999_999, Number.MAX_SAFE_INTEGER - 1]) {
        const before = measureLibraryFit(JSON.stringify({ ...library, revision }));
        const after = measureLibraryFit(JSON.stringify({ ...library, revision: revision + 1 }));
        expect(fitWithAddedDigits(before, String(revision + 1).length - String(revision).length)).toEqual(after);
      }
    }
  });
  it('asks for a measurement when added digits cross the old cap without measured bytes', () => {
    expect(fitWithAddedDigits({ characters: LEGACY_LIBRARY_CHARACTERS - 1 }, 1)).toEqual({ characters: LEGACY_LIBRARY_CHARACTERS });
    expect(fitWithAddedDigits({ characters: LEGACY_LIBRARY_CHARACTERS }, 1)).toBeUndefined();
    expect(fitWithAddedDigits({ characters: LEGACY_LIBRARY_CHARACTERS }, 0)).toEqual({ characters: LEGACY_LIBRARY_CHARACTERS });
    expect(fitWithAddedDigits({ characters: 2_000_000, bytes: MAX_LIBRARY_BYTES }, 1))
      .toEqual({ characters: 2_000_001, bytes: MAX_LIBRARY_BYTES + 1 });
  });
  it('reports the fuller of the workout count and the storage size', () => {
    expect(libraryUsage(emptyWorkoutData())).toEqual({ workouts: 0, bytes: expect.any(Number), storage: expect.any(Number), fraction: expect.any(Number) });
    const history = Array.from({ length: 900 }, (_, i) => ({ id: `w${i}`, name: 'W', unit: 'kg' as const, startedAt: 1, finishedAt: 2,
      exercises: [{ id: `e${i}`, name: 'E', sets: [{ id: `s${i}`, reps: 1, weight: 1 }] }] }));
    const usage = libraryUsage({ ...emptyWorkoutData(), history });
    expect(usage.workouts).toBe(900);
    expect(usage.fraction).toBeCloseTo(0.9);
    const library = { ...emptyWorkoutData(), history: [{ ...history[0], note: '€'.repeat(1000) }],
      exerciseNotes: Object.fromEntries(Array.from({ length: 200 }, (_, i) => [`N${i}`, '€'.repeat(500)])) };
    const big = libraryUsage(library);
    expect(big.bytes).toBe(measureLibraryJson(JSON.stringify(library)).cloudBytes);
    expect(big.fraction).toBeCloseTo(big.bytes / MAX_LIBRARY_BYTES);
  });
  it('counts a library kept valid by the old character cap as below the storage limit, as saves do', () => {
    // Tiny weights expand past the byte limit in Postgres, but the old cap still lets this log grow.
    const history = Array.from({ length: 120 }, (_, w) => ({ id: `w${w}`, name: 'W', unit: 'kg' as const, startedAt: 1, finishedAt: 2,
      exercises: [{ id: 'e', name: 'E', sets: Array.from({ length: 100 }, (_, s) => ({ id: `s${s}`, reps: 1, weight: 5e-324 })) }] }));
    const library = { ...emptyWorkoutData(), history };
    const chars = JSON.stringify(library).length;
    expect(libraryFits(JSON.stringify(library))).toBe(true);
    const usage = libraryUsage(library);
    expect(usage.bytes).toBeGreaterThan(MAX_LIBRARY_BYTES);
    expect(usage.fraction).toBeCloseTo(chars / LEGACY_LIBRARY_CHARACTERS);
    expect(usage.fraction).toBeLessThan(1);
  });
});

describe('libraryWarning', () => {
  const finished = (count: number, sets = 1, weight = 60): WorkoutData => ({ ...emptyWorkoutData(), history: Array.from({ length: count }, (_, w) => ({
    id: `w${w}`, name: 'W', unit: 'kg' as const, startedAt: 1, finishedAt: 2,
    exercises: [{ id: 'e', name: 'E', sets: Array.from({ length: sets }, (_, s) => ({ id: `s${s}`, reps: 1, weight })) }] })) });
  const worstCase = (count: number) => ({ ...worstCaseLibrary(0), history: Array.from({ length: count }, (_, i) => worstCaseWorkout(i)) }) as WorkoutData;
  const cases: [string, WorkoutData][] = [
    ['empty', emptyWorkoutData()],
    ['899 small workouts', finished(899)],
    ['900 small workouts', finished(900)],
    ['1000 small workouts', finished(1000)],
    ['within the old cap with worst-case text', worstCase(300)],
    ['above the old cap, under 90% storage', worstCase(470)],
    ['above the old cap, over 90% storage', worstCase(760)],
    // Tiny weights expand past the byte limit, so storage is the character share: 0.98 shows, 0.47 does not.
    ['within the old cap at 98% of it', finished(250, 100, 5e-324)],
    ['within the old cap at 47% of it', finished(120, 100, 5e-324)],
    // ASCII at 95% of the old cap: bytes keep storage low, which only a measurement can tell.
    ['within the old cap at 95% of it in ASCII', finished(271, 100)],
  ];
  it.each(cases)('equals libraryUsage, or undefined below the warning, with and without a fit: %s', (_, data) => {
    const usage = libraryUsage(data);
    const expected = usage.fraction < 0.9 ? undefined : usage;
    expect(libraryWarning(data)).toEqual(expected);
    expect(libraryWarning(data, measureLibraryFit(JSON.stringify(data)))).toEqual(expected);
  });
  it('covers both sides of the old cap and of the warning in its cases', () => {
    const sizes = cases.map(([, data]) => JSON.stringify(data).length);
    expect(sizes.some(size => size > LEGACY_LIBRARY_CHARACTERS)).toBe(true);
    expect(sizes.some(size => size >= 0.9 * LEGACY_LIBRARY_CHARACTERS && size <= LEGACY_LIBRARY_CHARACTERS)).toBe(true);
    const shown = cases.map(([, data]) => libraryUsage(data).fraction >= 0.9);
    expect(shown).toContain(true);
    expect(shown).toContain(false);
  });
  it('does not serialize the library when the fit has bytes or the old cap already hides the warning', () => {
    const large = worstCase(760), small = finished(899);
    const largeFit = measureLibraryFit(JSON.stringify(large)), smallFit = measureLibraryFit(JSON.stringify(small));
    expect(largeFit.bytes).toBeDefined();
    expect(smallFit.bytes).toBeUndefined();
    const stringify = vi.spyOn(JSON, 'stringify');
    try {
      expect(libraryWarning(large, largeFit)?.fraction).toBeGreaterThanOrEqual(0.9);
      expect(libraryWarning(small, smallFit)).toBeUndefined();
      expect(stringify).not.toHaveBeenCalled();
    } finally { stringify.mockRestore(); }
  });
  it('shows the warning for a log at exactly 90% of the old cap whose bytes are past the byte limit', () => {
    const base = finished(220, 100, 5e-324);
    const pad = LEGACY_LIBRARY_CHARACTERS * 9 / 10 - JSON.stringify(base).length;
    const data: WorkoutData = { ...base, history: [{ ...base.history[0], name: `W${'x'.repeat(pad)}` }, ...base.history.slice(1)] };
    const fit = measureLibraryFit(JSON.stringify(data));
    expect(fit.characters).toBe(LEGACY_LIBRARY_CHARACTERS * 9 / 10);
    expect(fit.bytes).toBeUndefined();
    // Exactly at the warning the character share cannot prove the log is under it, so it must be measured.
    expect(libraryUsage(data).fraction).toBe(0.9);
    expect(libraryWarning(data, fit)).toEqual(libraryUsage(data));
  });
  it('measures the library when the fit lacks the bytes the warning needs, or there is no fit', () => {
    const near = finished(250, 100, 5e-324);
    const fit = measureLibraryFit(JSON.stringify(near));
    expect(fit.bytes).toBeUndefined();
    const stringify = vi.spyOn(JSON, 'stringify');
    try {
      expect(libraryWarning(near, fit)?.storage).toBe(fit.characters / LEGACY_LIBRARY_CHARACTERS);
      expect(stringify).toHaveBeenCalledTimes(1);
      libraryWarning(finished(10));
      expect(stringify).toHaveBeenCalledTimes(2);
    } finally { stringify.mockRestore(); }
  });
});
