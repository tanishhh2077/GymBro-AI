import { MODEL_INPUT_LIMITS, ModelInputError, type AvailabilityGap, type PreparedRecord } from './modelInput';

const MINUTE_MS = 60_000;
const MAX_RANGE_MS = 31 * 24 * 60 * MINUTE_MS;
const MAX_TIMESTAMP = 8.64e15;
const RUN_LABELS = {
  easy: 'Planned easy run', moderate: 'Planned moderate run', hard: 'Planned hard run', unknown: 'Planned run',
};
const CHECK_IN_LABELS = {
  well: 'Self-reported: feeling well',
  unwell: 'Self-reported: feeling unwell',
  unsure: 'Self-reported: unsure how I feel',
};
const GYMBRO = { origin: 'GymBro AI', relay: null };

export interface CoachCheckInEvidenceInput {
  /** Half-open coverage window for this check-in. The planned session may begin after it. */
  window: { start: number; end: number };
  plannedRun: { id: string; start: number; end?: number; intensity: keyof typeof RUN_LABELS; timeZone?: string | null } | null;
  checkIn: { id: string; at: number; feeling: keyof typeof CHECK_IN_LABELS; timeZone?: string | null } | null;
}

export interface CoachCheckInEvidence {
  records: PreparedRecord[];
  gaps: AvailabilityGap[];
  targetRecordId?: string;
}

function validTimestamp(time: number) {
  return Number.isSafeInteger(time) && time >= 0 && time <= MAX_TIMESTAMP;
}

function validateSpan(start: number, end: number) {
  if (!validTimestamp(start) || !validTimestamp(end) || end <= start || end - start > MAX_RANGE_MS) {
    throw new ModelInputError('invalid-time', 'A coach check-in span needs valid endpoints at most 31 days apart.');
  }
}

function evidenceId(prefix: string, id: string) {
  if (typeof id !== 'string' || !/^[A-Za-z0-9._:-]+$/.test(id) || id.length + prefix.length > MODEL_INPUT_LIMITS.id) {
    throw new ModelInputError('invalid-id', 'The coach check-in needs a valid app record identifier.');
  }
  return prefix + id;
}

function prepareRun(run: NonNullable<CoachCheckInEvidenceInput['plannedRun']>): PreparedRecord {
  if (!validTimestamp(run.start)) {
    throw new ModelInputError('invalid-time', 'The planned run needs a valid start time.');
  }
  if (!Object.prototype.hasOwnProperty.call(RUN_LABELS, run.intensity)) {
    throw new ModelInputError('invalid-record', 'The planned run has an unsupported intensity.');
  }
  if (run.end !== undefined) validateSpan(run.start, run.end);
  const timeZone = run.timeZone ?? null;
  return {
    id: evidenceId('planned-run:', run.id),
    status: 'planned',
    domain: 'exercise',
    label: RUN_LABELS[run.intensity],
    source: { ...GYMBRO, sourceRecordId: run.id },
    time: run.end === undefined
      ? { precision: 'instant', at: run.start, timeZone }
      : { precision: 'interval', start: run.start, end: run.end, timeZone },
    measurements: run.end === undefined
      ? []
      : [{ name: 'Planned duration', value: (run.end - run.start) / MINUTE_MS, unit: 'min' }],
    note: null,
  };
}

/** Preserve the athlete's explicit plan and self-report without deriving a readiness verdict. */
export function prepareCoachCheckInEvidence(
  { window, plannedRun, checkIn }: CoachCheckInEvidenceInput,
): CoachCheckInEvidence {
  validateSpan(window.start, window.end);
  const plan = plannedRun === null ? null : prepareRun(plannedRun);
  const evidence: CoachCheckInEvidence = { records: [], gaps: [] };
  if (plan) {
    evidence.records.push(plan);
    evidence.targetRecordId = plan.id;
  }

  if (checkIn === null) {
    evidence.gaps.push({
      // One id per window, so unanswered windows from several calls can share a request.
      id: `check-in-unanswered:${window.start}-${window.end}`,
      domain: 'wellbeing',
      reason: 'not-recorded',
      detail: 'No check-in was supplied for this period.',
      source: { ...GYMBRO },
      start: window.start,
      end: window.end,
    });
    return evidence;
  }
  if (!validTimestamp(checkIn.at) || checkIn.at < window.start || checkIn.at >= window.end) {
    throw new ModelInputError('invalid-time', 'The check-in time falls outside its coverage window.');
  }
  if (plannedRun && checkIn.at > plannedRun.start) {
    throw new ModelInputError('invalid-time', 'A pre-run check-in must occur by the planned start.');
  }
  if (!Object.prototype.hasOwnProperty.call(CHECK_IN_LABELS, checkIn.feeling)) {
    throw new ModelInputError('invalid-record', 'The check-in has an unsupported response.');
  }
  evidence.records.push({
    id: evidenceId('check-in:', checkIn.id),
    status: 'recorded',
    domain: 'wellbeing',
    label: CHECK_IN_LABELS[checkIn.feeling],
    source: { origin: 'Self-report', relay: 'GymBro AI', sourceRecordId: checkIn.id },
    time: { precision: 'instant', at: checkIn.at, timeZone: checkIn.timeZone ?? null },
    measurements: [],
    note: null,
  });
  return evidence;
}
