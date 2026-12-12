import type { EvidenceItem, EvidenceTime, ModelInput, RecordSource } from './modelInput';

/**
 * Measurement names this helper will subtract, matched exactly and case-sensitively. The first
 * seven are the Vega activity adapter's names; the last three are the synthetic demo's run names.
 * Only the synthetic demo currently emits "perceived effort": no real adapter supplies run effort yet.
 * Spellings are not merged ("Distance" is not "distance") because that would assume two sources
 * mean the same quantity. Derived context such as time since a meal, and planned values, are left out.
 */
export const COMPARABLE_RUN_MEASUREMENTS: readonly string[] = [
  'Distance', 'Elapsed time', 'Moving time', 'Elevation gain', 'Average heart rate', 'Maximum heart rate',
  'Average power', 'distance', 'duration', 'perceived effort',
];

export type RunSide = 'from' | 'to';
export interface RunComparisonRequest { fromRef: string; toRef: string; measurements: readonly string[] }
export interface ComparedRun { ref: string; recordId: string; label: string; source: RecordSource; time: EvidenceTime }
export interface MeasuredValue { ref: string; value: number; unit: string }

export type RunMeasureComparison =
  | { measurement: string; status: 'available'; unit: string; difference: number; from: MeasuredValue; to: MeasuredValue }
  | { measurement: string; status: 'unavailable'; reason: 'missing-from'; from: null; to: MeasuredValue }
  | { measurement: string; status: 'unavailable'; reason: 'missing-to'; from: MeasuredValue; to: null }
  | { measurement: string; status: 'unavailable'; reason: 'missing-both'; from: null; to: null }
  | { measurement: string; status: 'unavailable'; reason: 'unit-mismatch' | 'difference-not-finite'; from: MeasuredValue; to: MeasuredValue };

export type RunComparisonResult =
  | { status: 'compared'; from: ComparedRun; to: ComparedRun; measures: RunMeasureComparison[] }
  | { status: 'refused'; reason: 'duplicate-reference' | 'no-measurements' }
  | { status: 'refused'; reason: 'unsupported-measurement' | 'duplicate-measurement'; measurement: string }
  | { status: 'refused'; reason: 'missing-evidence' | 'unexpected-domain' | 'not-recorded'; evidence: RunSide };

const supported = new Set(COMPARABLE_RUN_MEASUREMENTS);

/**
 * Subtract the recorded measurements of two caller-designated runs in this prepared input.
 * Each difference is `to.value - from.value` in the caller's order, not time order: positive
 * means the `to` run recorded more. Only values both runs recorded in the same unit string are
 * subtracted; nothing is converted, rounded or filled in. The caller decides whether the two runs
 * are comparable: any recorded exercise record is accepted, so a Vega "Ride" can be compared with a
 * "Run". Each side therefore carries a copy of its evidence label and time, so a caller can show what
 * was compared without looking the reference up again. The result says nothing about why they differ.
 */
export function compareRecordedRuns(
  input: ModelInput, { fromRef, toRef, measurements }: RunComparisonRequest,
): RunComparisonResult {
  if (fromRef === toRef) return { status: 'refused', reason: 'duplicate-reference' };
  if (!Array.isArray(measurements) || measurements.length === 0) return { status: 'refused', reason: 'no-measurements' };
  const requested = new Set<string>();
  for (const measurement of measurements) {
    if (!supported.has(measurement)) return { status: 'refused', reason: 'unsupported-measurement', measurement: String(measurement) };
    if (requested.has(measurement)) return { status: 'refused', reason: 'duplicate-measurement', measurement };
    requested.add(measurement);
  }

  const from = findRecordedRun(input, fromRef);
  if (typeof from === 'string') return { status: 'refused', reason: from, evidence: 'from' };
  const to = findRecordedRun(input, toRef);
  if (typeof to === 'string') return { status: 'refused', reason: to, evidence: 'to' };

  return {
    status: 'compared',
    from: describeRun(from),
    to: describeRun(to),
    measures: measurements.map(name => compareMeasure(name, valueOf(from, name), valueOf(to, name))),
  };
}

// Only refs present in this input's evidence resolve; gap refs (G1, ...) and record ids never do.
function findRecordedRun(input: ModelInput, ref: string) {
  const item = input.evidence.find(evidence => evidence.ref === ref);
  if (!item) return 'missing-evidence' as const;
  if (item.domain !== 'exercise') return 'unexpected-domain' as const;
  if (item.status !== 'recorded') return 'not-recorded' as const;
  return item;
}

function describeRun({ ref, recordId, label, source, time }: EvidenceItem): ComparedRun {
  return {
    ref, recordId, label,
    source: { origin: source.origin, relay: source.relay, sourceRecordId: source.sourceRecordId },
    time: copyTime(time),
  };
}

function copyTime(time: EvidenceTime): EvidenceTime {
  if (time.precision === 'instant') return { precision: 'instant', at: time.at, timeZone: time.timeZone };
  if (time.precision === 'interval') return { precision: 'interval', start: time.start, end: time.end, timeZone: time.timeZone };
  return { precision: 'day', date: time.date, start: time.start, end: time.end, timeZone: time.timeZone };
}

// ModelInput rejects repeated measurement names within a record, so at most one value matches.
function valueOf({ ref, measurements }: EvidenceItem, name: string): MeasuredValue | null {
  const found = measurements.find(measurement => measurement.name === name);
  return found ? { ref, value: found.value, unit: found.unit } : null;
}

function compareMeasure(measurement: string, from: MeasuredValue | null, to: MeasuredValue | null): RunMeasureComparison {
  if (!from && !to) return { measurement, status: 'unavailable', reason: 'missing-both', from, to };
  if (!from) return { measurement, status: 'unavailable', reason: 'missing-from', from, to: to! };
  if (!to) return { measurement, status: 'unavailable', reason: 'missing-to', from, to };
  if (from.unit !== to.unit) return { measurement, status: 'unavailable', reason: 'unit-mismatch', from, to };
  const difference = to.value - from.value;
  // Two finite values can still overflow, for example 1.7e308 - (-1.7e308).
  if (!Number.isFinite(difference)) return { measurement, status: 'unavailable', reason: 'difference-not-finite', from, to };
  // -0 - 0 is -0, which Intl.NumberFormat prints as "-0"; the two values are equal, so the difference is 0.
  return { measurement, status: 'available', unit: from.unit, difference: difference === 0 ? 0 : difference, from, to };
}
