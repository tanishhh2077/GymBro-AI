import { describe, expect, it } from 'vitest';
import { prepareCoachCheckInEvidence, type CoachCheckInEvidenceInput } from './coachCheckInEvidence';
import { buildModelInput, ModelInputError } from './modelInput';

const hour = 60 * 60 * 1000;
const dayStart = Date.UTC(2026, 11, 13, 6);
const window = { start: dayStart, end: dayStart + 12 * hour };
const scope: CoachCheckInEvidenceInput = {
  window,
  plannedRun: { id: 'sunday-plan', start: window.end + hour, end: window.end + 2 * hour, intensity: 'hard' },
  checkIn: { id: 'morning-check-in', at: dayStart + 8 * hour, feeling: 'unwell' },
};

describe('prepareCoachCheckInEvidence', () => {
  it('keeps the plan provisional and how the user feels in a separate, citable self-report', () => {
    const prepared = prepareCoachCheckInEvidence(scope);
    const input = buildModelInput({
      question: 'Should I change the run today?',
      range: { start: window.start, end: dayStart + 24 * hour },
      targetRecordId: prepared.targetRecordId,
    }, prepared.records, prepared.gaps);

    expect(input.evidence).toMatchObject([
      { recordId: 'check-in:morning-check-in', domain: 'wellbeing', status: 'recorded',
        label: 'Self-reported: feeling unwell', source: { origin: 'Self-report', relay: 'GymBro AI', sourceRecordId: 'morning-check-in' },
        measurements: [] },
      { recordId: 'planned-run:sunday-plan', domain: 'exercise', status: 'planned',
        label: 'Planned hard run', source: { origin: 'GymBro AI', sourceRecordId: 'sunday-plan' },
        time: { precision: 'interval', start: '2026-12-13T19:00:00.000Z', end: '2026-12-13T20:00:00.000Z', timeZone: null },
        measurements: [{ name: 'Planned duration', value: 60, unit: 'min' }] },
    ]);
    expect(input.question.targetRef).toBe(input.evidence[1].ref);
    expect(input.gaps).toEqual([]);
  });

  it('reports an unanswered check-in as a gap and leaves unknown run duration out', () => {
    const prepared = prepareCoachCheckInEvidence({
      ...scope, plannedRun: { id: 'sunday-plan', start: window.end, intensity: 'unknown' }, checkIn: null,
    });
    expect(prepared.records).toMatchObject([{
      label: 'Planned run', time: { precision: 'instant', at: window.end }, measurements: [],
    }]);
    expect(prepared.gaps).toMatchObject([{ domain: 'wellbeing', reason: 'not-recorded', ...window }]);
  });

  it('keeps an explicit unsure check-in without inventing a target run', () => {
    const prepared = prepareCoachCheckInEvidence({
      ...scope, plannedRun: null, checkIn: { id: 'morning-check-in', at: window.start, feeling: 'unsure' },
    });
    expect(prepared.targetRecordId).toBeUndefined();
    expect(prepared.records).toMatchObject([{ label: 'Self-reported: unsure how I feel', domain: 'wellbeing' }]);
    expect(prepared.gaps).toEqual([]);
  });

  it('returns independent source metadata for unanswered windows', () => {
    const unanswered = { ...scope, checkIn: null };
    const first = prepareCoachCheckInEvidence(unanswered);
    first.gaps[0].source.origin = 'Local display override';

    expect(prepareCoachCheckInEvidence(unanswered).gaps[0].source.origin).toBe('GymBro AI');
  });

  it('lets unanswered check-ins from separate windows share one request', () => {
    const nextWindow = { start: window.start + 24 * hour, end: window.end + 24 * hour };
    const first = prepareCoachCheckInEvidence({ window, plannedRun: null, checkIn: null });
    const second = prepareCoachCheckInEvidence({ window: nextWindow, plannedRun: null, checkIn: null });
    const input = buildModelInput({
      question: 'How did I feel before my runs this week?',
      range: { start: window.start, end: nextWindow.end },
    }, [], [...first.gaps, ...second.gaps]);

    expect(input.gaps.map(gap => [gap.domain, gap.reason])).toEqual([
      ['wellbeing', 'not-recorded'], ['wellbeing', 'not-recorded'],
    ]);
    expect(new Set(input.gaps.map(gap => gap.gapId)).size).toBe(2);
  });

  it('keeps the known local time zone even when the UTC date differs', () => {
    const localSundayStart = Date.UTC(2026, 11, 12, 15);
    const range = { start: localSundayStart, end: localSundayStart + hour };
    const prepared = prepareCoachCheckInEvidence({
      window: range,
      plannedRun: { id: 'local-run', start: localSundayStart + hour / 2, intensity: 'easy', timeZone: 'Asia/Tokyo' },
      checkIn: { id: 'local-check-in', at: localSundayStart, feeling: 'well', timeZone: 'Asia/Tokyo' },
    });
    const evidence = buildModelInput({ question: 'What about my Sunday plan?', range }, prepared.records).evidence;

    expect(evidence.map(record => record.time)).toEqual([
      { precision: 'instant', at: '2026-12-12T15:00:00.000Z', timeZone: 'Asia/Tokyo' },
      { precision: 'instant', at: '2026-12-12T15:30:00.000Z', timeZone: 'Asia/Tokyo' },
    ]);
  });

  it('rejects a self-report after the explicitly paired run is scheduled to start', () => {
    expect(() => prepareCoachCheckInEvidence({
      ...scope, plannedRun: { id: 'already-started', start: dayStart + hour, intensity: 'easy' },
    })).toThrow(ModelInputError);
  });

  it('accepts a check-in at the planned start and rejects one a millisecond later', () => {
    const plannedRun = { id: 'on-time', start: scope.checkIn!.at, intensity: 'easy' as const };
    expect(prepareCoachCheckInEvidence({ ...scope, plannedRun }).records).toHaveLength(2);
    expect(() => prepareCoachCheckInEvidence({ ...scope, plannedRun: { ...plannedRun, start: plannedRun.start - 1 } }))
      .toThrow(expect.objectContaining({ reason: 'invalid-time' }));
  });

  it('rejects an out-of-window answer, invalid plan, invalid source ID and reversed window', () => {
    expect(() => prepareCoachCheckInEvidence({
      ...scope, checkIn: { id: 'later', at: window.end, feeling: 'well' },
    })).toThrow(ModelInputError);
    expect(() => prepareCoachCheckInEvidence({
      ...scope, plannedRun: { id: 'bad-plan', start: window.end, end: window.start, intensity: 'easy' },
    })).toThrow(ModelInputError);
    expect(() => prepareCoachCheckInEvidence({
      ...scope, checkIn: { id: 'x'.repeat(128), at: window.start, feeling: 'well' },
    })).toThrow(ModelInputError);
    expect(() => prepareCoachCheckInEvidence({ ...scope, window: { start: window.end, end: window.start } }))
      .toThrow(ModelInputError);
  });
});
