import { describe, expect, it } from 'vitest';
import { buildModelInput } from './modelInput';
import {
  NUTRITION_LIMITS, NutritionEvidenceError, prepareNutritionEvidence,
  type NutritionEntry, type NutritionEvidenceErrorReason,
} from './nutritionEvidence';

// Synthetic week in Chicago, December 2026 (UTC-6): Monday is 7 Dec, Saturday is 12 Dec.
const zone = 'America/Chicago';
const hour = 60 * 60 * 1000;
const minute = 60 * 1000;
const chicago = (day: number, hours: number, minutes = 0) => Date.UTC(2026, 11, day, hours + 6, minutes);
const diary = { origin: 'Sample nutrition diary', relay: null };
const request = { nutrients: ['energy', 'protein', 'alcohol'] };

function entry(overrides: Partial<NutritionEntry> & Pick<NutritionEntry, 'id'>): NutritionEntry {
  return {
    label: 'Breakfast',
    source: { ...diary, sourceRecordId: null },
    time: { precision: 'instant', at: chicago(12, 7, 15), timeZone: zone },
    nutrients: [
      { name: 'energy', amount: 420, unit: 'kcal' },
      { name: 'protein', amount: 18, unit: 'g' },
      { name: 'alcohol', amount: 0, unit: 'g' },
    ],
    ...overrides,
  };
}

describe('prepareNutritionEvidence', () => {
  it('keeps an exactly timed meal as an instant with its source, record ID, amounts and units', () => {
    const breakfast = entry({ id: 'meal-sat', readAt: chicago(12, 9),
      source: { origin: 'Sample nutrition diary', relay: 'Sample health store', sourceRecordId: 'diary-881' },
      nutrients: [{ name: 'energy', amount: 0.42, unit: 'Mcal' }, { name: 'protein', amount: 18.5, unit: 'g' },
        { name: 'alcohol', amount: 0, unit: 'g' }, { name: 'fibre', amount: 4, unit: 'g' }] });

    const { records, gaps, missing, conflicts } = prepareNutritionEvidence(request, [breakfast]);

    expect(records).toEqual([{
      id: 'meal-sat', domain: 'nutrition', label: 'Breakfast', status: 'recorded', note: null,
      source: { origin: 'Sample nutrition diary', relay: 'Sample health store', sourceRecordId: 'diary-881' },
      time: { precision: 'instant', at: chicago(12, 7, 15), timeZone: zone },
      readAt: chicago(12, 9),
      // Units stay as reported: no conversion of Mcal to kcal.
      measurements: [{ name: 'energy', value: 0.42, unit: 'Mcal' }, { name: 'protein', value: 18.5, unit: 'g' },
        { name: 'alcohol', value: 0, unit: 'g' }, { name: 'fibre', value: 4, unit: 'g' }],
    }]);
    expect([gaps, missing, conflicts]).toEqual([[], [], []]);
  });

  it('keeps a date-only entry at day level, covering its local day without inventing a time', () => {
    const monday = entry({ id: 'diary-mon', label: 'Beer',
      time: { precision: 'day', date: '2026-12-07', timeZone: zone },
      nutrients: [{ name: 'energy', amount: 150, unit: 'kcal' }, { name: 'protein', amount: 1.6, unit: 'g' },
        { name: 'alcohol', amount: 14, unit: 'g' }] });

    const [record] = prepareNutritionEvidence(request, [monday]).records;

    expect(record.time).toEqual({ precision: 'day', date: '2026-12-07', start: chicago(7, 0), end: chicago(8, 0), timeZone: zone });
  });

  it('places local-day boundaries at the clock change, giving 23- and 25-hour days', () => {
    // Chicago moves to UTC-5 at 02:00 on 8 March 2026 and back to UTC-6 at 02:00 on 1 November 2026.
    const spring = entry({ id: 'spring', time: { precision: 'day', date: '2026-03-08', timeZone: zone } });
    const autumn = entry({ id: 'autumn', time: { precision: 'day', date: '2026-11-01', timeZone: zone } });
    const dayAfter = entry({ id: 'after', time: { precision: 'day', date: '2026-11-02', timeZone: zone } });

    const byId = Object.fromEntries(prepareNutritionEvidence(request, [spring, autumn, dayAfter]).records
      .map(record => [record.id, record.time]));

    expect(byId.spring).toMatchObject({ start: Date.UTC(2026, 2, 8, 6), end: Date.UTC(2026, 2, 9, 5) });
    expect(byId.autumn).toMatchObject({ start: Date.UTC(2026, 10, 1, 5), end: Date.UTC(2026, 10, 2, 6) });
    expect(byId.after).toMatchObject({ start: Date.UTC(2026, 10, 2, 6), end: Date.UTC(2026, 10, 3, 6) });
    for (const time of Object.values(byId)) {
      if (time.precision !== 'day') throw new Error('expected day precision');
      const lengthHours = (time.end - time.start) / hour;
      expect(lengthHours).toBe(time.date === '2026-03-08' ? 23 : time.date === '2026-11-01' ? 25 : 24);
    }
  });

  it('finds the start of a day whose local midnight is skipped by a clock change', () => {
    // Santiago skips from 24:00 on 5 September 2026 to 01:00 on 6 September (UTC-4 to UTC-3).
    const skipped = entry({ id: 'santiago', time: { precision: 'day', date: '2026-09-06', timeZone: 'America/Santiago' } });

    const [record] = prepareNutritionEvidence(request, [skipped]).records;

    expect(record.time).toMatchObject({ start: Date.UTC(2026, 8, 6, 4), end: Date.UTC(2026, 8, 7, 3) });
  });

  it('keeps a recorded zero as zero and reports an unreported nutrient as missing, not zero', () => {
    const dinner = entry({ id: 'dinner', label: 'Dinner',
      nutrients: [{ name: 'energy', amount: 650, unit: 'kcal' }, { name: 'alcohol', amount: 0, unit: 'g' }] });
    const snack = entry({ id: 'snack', label: 'Snack', nutrients: [] });

    const { records, missing } = prepareNutritionEvidence(request, [snack, dinner]);

    const byId = Object.fromEntries(records.map(record => [record.id, record]));
    expect(byId.dinner.measurements).toEqual([{ name: 'energy', value: 650, unit: 'kcal' }, { name: 'alcohol', value: 0, unit: 'g' }]);
    expect(byId.dinner.note).toBe('Not reported by the source: protein.');
    expect(byId.snack.measurements).toEqual([]);
    expect(byId.snack.note).toBe('Not reported by the source: energy, protein, alcohol.');
    expect(missing).toEqual([{ recordId: 'dinner', nutrients: ['protein'] }, { recordId: 'snack', nutrients: ['energy', 'protein', 'alcohol'] }]);
  });

  it('counts a repeated identical read of one source record once, keeping the latest read time', () => {
    const source = { ...diary, sourceRecordId: 'diary-17' };
    const first = entry({ id: 'read-a', source, readAt: chicago(12, 8) });
    const again = entry({ id: 'read-b', source, readAt: chicago(12, 10),
      // The same nutrients in another order are the same contents.
      nutrients: [...first.nutrients].reverse() });

    const { records, conflicts, gaps } = prepareNutritionEvidence(request, [again, first]);

    expect(records).toHaveLength(1);
    expect(records[0]).toMatchObject({ id: 'read-a', readAt: chicago(12, 10) });
    expect([conflicts, gaps]).toEqual([[], []]);
  });

  it('leaves out conflicting reads of one source record and reports the conflict as a gap', () => {
    const source = { origin: 'Sample nutrition diary', relay: 'Sample health store', sourceRecordId: 'diary-30' };
    const lunch = entry({ id: 'lunch-a', label: 'Lunch', source, time: { precision: 'instant', at: chicago(11, 12), timeZone: zone } });
    const edited = entry({ id: 'lunch-b', label: 'Lunch', source, time: { precision: 'instant', at: chicago(11, 12), timeZone: zone },
      nutrients: [{ name: 'energy', amount: 980, unit: 'kcal' }] });
    const moved = entry({ id: 'lunch-c', label: 'Lunch', source, time: { precision: 'instant', at: chicago(11, 13), timeZone: zone } });
    const unrelated = entry({ id: 'other', source: { ...diary, sourceRecordId: 'diary-31' } });

    const { records, conflicts, gaps, missing } = prepareNutritionEvidence(request, [moved, unrelated, edited, lunch]);

    expect(records.map(record => record.id)).toEqual(['other']);
    expect(conflicts).toEqual([{ source, entryIds: ['lunch-a', 'lunch-b', 'lunch-c'],
      gapIds: ['nutrition-conflict:lunch-a', 'nutrition-conflict:lunch-c'] }]);
    // lunch-a and lunch-b share 12:00, so they share one gap; lunch-c's 13:00 gets its own.
    const gap = (id: string, at: number) => ({
      id, domain: 'nutrition', reason: 'unavailable',
      detail: '3 reads of one source record disagree, so the entry is left out.',
      source: { origin: source.origin, relay: source.relay }, start: at, end: at + 1,
    });
    expect(gaps).toEqual([gap('nutrition-conflict:lunch-a', chicago(11, 12)), gap('nutrition-conflict:lunch-c', chicago(11, 13))]);
    // A conflicting entry contributes neither evidence nor a missing-nutrient report.
    expect(missing).toEqual([]);
  });

  it('gives a conflict at a single instant a gap covering that millisecond', () => {
    const source = { ...diary, sourceRecordId: 'diary-40' };
    const a = entry({ id: 'a', source });
    const b = entry({ id: 'b', source, label: 'Second breakfast' });

    const { gaps } = prepareNutritionEvidence(request, [a, b]);

    expect(gaps).toMatchObject([{ start: chicago(12, 7, 15), end: chicago(12, 7, 15) + 1 }]);
  });

  it('gives a conflicting day-level read a gap covering that whole day', () => {
    const source = { ...diary, sourceRecordId: 'diary-41' };
    const timed = entry({ id: 'timed', source, time: { precision: 'instant', at: chicago(7, 19), timeZone: zone } });
    const dated = entry({ id: 'dated', source, time: { precision: 'day', date: '2026-12-07', timeZone: zone } });

    const { gaps } = prepareNutritionEvidence(request, [timed, dated]);

    expect(gaps).toMatchObject([
      { id: 'nutrition-conflict:dated', start: chicago(7, 0), end: chicago(8, 0) },
      { id: 'nutrition-conflict:timed', start: chicago(7, 19), end: chicago(7, 19) + 1 },
    ]);
  });

  it('gives conflicting reads far apart in time one gap each, never one gap over the weeks between them', () => {
    // A diary entry moved from October to December: one gap over both reads would span about 68 days,
    // which buildModelInput rejects even for a question about another week.
    const source = { ...diary, sourceRecordId: 'diary-42' };
    const october = entry({ id: 'oct', source, time: { precision: 'day', date: '2026-10-01', timeZone: zone } });
    const december = entry({ id: 'dec', source, time: { precision: 'instant', at: chicago(7, 19), timeZone: zone } });

    const nutrition = prepareNutritionEvidence(request, [october, december]);

    expect(nutrition.conflicts).toEqual([{ source, entryIds: ['dec', 'oct'],
      gapIds: ['nutrition-conflict:dec', 'nutrition-conflict:oct'] }]);
    expect(nutrition.gaps).toMatchObject([
      { id: 'nutrition-conflict:dec', start: chicago(7, 19), end: chicago(7, 19) + 1 },
      { id: 'nutrition-conflict:oct', start: Date.UTC(2026, 9, 1, 5), end: Date.UTC(2026, 9, 2, 5) },
    ]);
    const input = buildModelInput({ question: 'How was my week?', range: { start: chicago(7, 0), end: chicago(13, 0) } },
      nutrition.records, nutrition.gaps);
    expect(input.gaps.map(gap => gap.gapId)).toEqual(['nutrition-conflict:dec']);
  });

  it('never merges entries without a source record ID, since identical drinks can be separate drinks', () => {
    const beer = (id: string) => entry({ id, label: 'Beer', time: { precision: 'day', date: '2026-12-12', timeZone: zone },
      nutrients: [{ name: 'alcohol', amount: 14, unit: 'g' }] });

    const { records, conflicts } = prepareNutritionEvidence(request, [beer('beer-2'), beer('beer-1')]);

    expect(records.map(record => record.id)).toEqual(['beer-1', 'beer-2']);
    expect(conflicts).toEqual([]);
  });

  it('returns the same result whatever order the entries arrive in', () => {
    const source = { ...diary, sourceRecordId: 'diary-50' };
    const entries = [
      entry({ id: 'm1' }), entry({ id: 'm2', time: { precision: 'day', date: '2026-12-08', timeZone: zone } }),
      entry({ id: 'c1', source }), entry({ id: 'c2', source, label: 'Other' }), entry({ id: 'm3', nutrients: [] }),
    ];

    const result = prepareNutritionEvidence(request, entries);
    expect(result.records.map(record => record.id)).toEqual(['m1', 'm2', 'm3']);
    expect(result.conflicts).toHaveLength(1);
    expect(prepareNutritionEvidence(request, [...entries].reverse())).toEqual(result);
  });

  it('feeds buildModelInput so an exact meal time can be compared with a run and a dated entry stays a day', () => {
    const breakfast = entry({ id: 'meal-sat', source: { ...diary, sourceRecordId: 'diary-90' } });
    const mondayBeer = entry({ id: 'beer-mon', label: 'Beer', time: { precision: 'day', date: '2026-12-07', timeZone: zone },
      nutrients: [{ name: 'alcohol', amount: 14, unit: 'g' }] });
    const conflictSource = { ...diary, sourceRecordId: 'diary-91' };
    const nutrition = prepareNutritionEvidence(request, [breakfast, mondayBeer,
      entry({ id: 'snack-a', source: conflictSource, time: { precision: 'instant', at: chicago(10, 16), timeZone: zone } }),
      entry({ id: 'snack-b', source: conflictSource, time: { precision: 'instant', at: chicago(10, 16), timeZone: zone }, nutrients: [] }),
    ]);
    const run = {
      id: 'run-sat', domain: 'exercise' as const, label: 'Easy run', status: 'recorded' as const, note: null,
      source: { origin: 'Sample watch', relay: 'Sample health store', sourceRecordId: 'run-9' },
      time: { precision: 'interval' as const, start: chicago(12, 9), end: chicago(12, 9) + 45 * minute, timeZone: zone },
      measurements: [{ name: 'distance', value: 6, unit: 'km' }],
    };

    const input = buildModelInput({ question: 'Did breakfast timing affect my run?', range: { start: chicago(7, 0), end: chicago(13, 0) },
      targetRecordId: 'run-sat' }, [run, ...nutrition.records], nutrition.gaps);

    const item = (recordId: string) => input.evidence.find(evidence => evidence.recordId === recordId)!;
    expect(item('meal-sat').time).toEqual({ precision: 'instant', at: '2026-12-12T13:15:00.000Z', timeZone: zone });
    expect(item('run-sat').time).toMatchObject({ start: '2026-12-12T15:00:00.000Z' });
    expect(item('meal-sat').source).toEqual({ ...diary, sourceRecordId: 'diary-90' });
    expect(item('meal-sat').measurements).toContainEqual({ name: 'alcohol', value: 0, unit: 'g' });
    expect(item('beer-mon').time).toEqual({ precision: 'day', date: '2026-12-07',
      start: '2026-12-07T06:00:00.000Z', end: '2026-12-08T06:00:00.000Z', timeZone: zone });
    expect(item('beer-mon').note).toBe('Not reported by the source: energy, protein.');
    expect(input.evidence.some(evidence => evidence.recordId.startsWith('snack'))).toBe(false);
    expect(input.gaps).toMatchObject([{ gapId: 'nutrition-conflict:snack-a', domain: 'nutrition', reason: 'unavailable',
      start: '2026-12-10T22:00:00.000Z', end: '2026-12-10T22:00:00.001Z' }]);
  });

  it('stays within buildModelInput limits at the largest names and nutrient lists it accepts', () => {
    const name = (n: number) => `${String(n).padStart(2, '0')}${'n'.repeat(NUTRITION_LIMITS.nutrientName - 2)}`;
    const wide = { nutrients: Array.from({ length: NUTRITION_LIMITS.requestNutrients }, (_, n) => name(n)) };
    const empty = entry({ id: 'x'.repeat(NUTRITION_LIMITS.entryId), nutrients: [] });
    const full = entry({ id: 'full', nutrients: Array.from({ length: NUTRITION_LIMITS.entryNutrients },
      (_, n) => ({ name: name(n + 20), amount: 1, unit: 'u'.repeat(32) })) });
    const nutrition = prepareNutritionEvidence(wide, [empty, full,
      entry({ id: 'y'.repeat(NUTRITION_LIMITS.entryId), source: { ...diary, sourceRecordId: 'c' } }),
      entry({ id: 'z', source: { ...diary, sourceRecordId: 'c' }, nutrients: [] })]);

    const input = buildModelInput({ question: 'Check limits', range: { start: chicago(12, 0), end: chicago(13, 0) } },
      nutrition.records, nutrition.gaps);
    expect(input.evidence).toHaveLength(2);
    expect(input.gaps).toHaveLength(1);
    expect(input.evidence.find(item => item.measurements.length === 0)!.note).toHaveLength(
      'Not reported by the source: .'.length + wide.nutrients.join(', ').length);
  });

  it('fails with typed errors on invalid requests and entries instead of guessing', () => {
    const fails = (reason: NutritionEvidenceErrorReason, run: () => unknown) => {
      expect(run).toThrow(NutritionEvidenceError);
      try { run(); } catch (error) { expect((error as NutritionEvidenceError).reason).toBe(reason); }
    };
    const one = (overrides: Partial<NutritionEntry>) => () => prepareNutritionEvidence(request, [entry({ id: 'e', ...overrides })]);

    fails('invalid-request', () => prepareNutritionEvidence({ nutrients: [] }, []));
    fails('invalid-request', () => prepareNutritionEvidence({ nutrients: ['energy', 'energy'] }, []));
    fails('invalid-request', () => prepareNutritionEvidence(
      { nutrients: Array.from({ length: NUTRITION_LIMITS.requestNutrients + 1 }, (_, n) => `n${n}`) }, []));
    fails('too-many-entries', () => prepareNutritionEvidence(request,
      Array.from({ length: NUTRITION_LIMITS.entries + 1 }, (_, n) => entry({ id: `e${n}` }))));
    fails('duplicate-id', () => prepareNutritionEvidence(request, [entry({ id: 'same' }), entry({ id: 'same' })]));
    fails('invalid-entry', one({ label: ' ' }));
    fails('invalid-entry', one({ source: { origin: null, relay: null, sourceRecordId: 'x' } }));
    fails('invalid-entry', one({ nutrients: [{ name: 'energy', amount: -1, unit: 'kcal' }] }));
    fails('invalid-entry', one({ nutrients: [{ name: 'energy', amount: Number.NaN, unit: 'kcal' }] }));
    fails('invalid-entry', one({ nutrients: [{ name: 'energy', amount: null as unknown as number, unit: 'kcal' }] }));
    fails('invalid-entry', one({ nutrients: [{ name: 'energy', amount: 1, unit: 'kcal' }, { name: 'energy', amount: 2, unit: 'kcal' }] }));
    fails('missing-unit', one({ nutrients: [{ name: 'energy', amount: 1, unit: '' }] }));
    fails('invalid-time', one({ time: { precision: 'instant', at: 1.5, timeZone: zone } }));
    fails('invalid-time', one({ time: { precision: 'instant', at: chicago(12, 7), timeZone: 'Mars/Olympus' } }));
    fails('invalid-time', one({ time: { precision: 'day', date: '2026-02-30', timeZone: zone } }));
    fails('invalid-time', one({ time: { precision: 'day', date: '2026-12-07', timeZone: null as unknown as string } }));
    // Samoa skipped 30 December 2011 entirely, so that date names no local day there.
    fails('invalid-time', one({ time: { precision: 'day', date: '2011-12-30', timeZone: 'Pacific/Apia' } }));
    fails('invalid-time', one({ time: { precision: 'hour', at: 0 } as unknown as NutritionEntry['time'] }));
  });
});
