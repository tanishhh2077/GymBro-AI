/**
 * Partial, denied and stale sleep feeds must reach the model as explicit gaps beside the
 * records that were actually read, never as invented or zero sleep. Every case runs through
 * the real input builder and response checker; only the model is a fake that returns JSON text.
 */
import { describe, expect, it } from 'vitest';
import { buildModelInput, type ModelInput } from '../../src/core/modelInput';
import { requestCoachResponse, type CoachModelRequest } from '../../src/core/modelResponse';
import { FEED_GAP_REASON, FEED_STATE_CASES, type FeedStateCase } from './fixtures/feedStates';
import { answer } from './fixtures/shared';

const build = (feedCase: FeedStateCase) => buildModelInput(feedCase.request, feedCase.records, feedCase.gaps);
const iso = (time: number) => new Date(time).toISOString();
const gapOf = (input: ModelInput, gapId: string) => input.gaps.find(gap => gap.gapId === gapId)!;
const evidenceOf = (input: ModelInput, recordId: string) => input.evidence.find(item => item.recordId === recordId)!;

/** Replays a reply as JSON text through the real checker, recording what the fake model was sent. */
async function replay(feedCase: FeedStateCase, reply: unknown) {
  const input = build(feedCase);
  const sent: CoachModelRequest[] = [];
  const result = await requestCoachResponse(input, async request => {
    sent.push(request);
    return JSON.stringify(reply);
  }, { requestId: feedCase.requestId });
  return { input, result, sent };
}

describe('coach feed-state cases', () => {
  it('cover one partial, one denied and one stale feed', () => {
    expect(FEED_STATE_CASES.map(item => item.status)).toEqual(['partial', 'denied', 'stale']);
    expect(new Set(FEED_STATE_CASES.map(item => item.requestId)).size).toBe(FEED_STATE_CASES.length);
  });
});

describe.each(FEED_STATE_CASES.map(item => [item.status, item] as [string, FeedStateCase]))('%s feed', (_, feedCase) => {
  it('builds the records that were read and a gap whose reason matches the feed state', () => {
    const input = build(feedCase);
    expect(Object.fromEntries([
      ...input.evidence.map(item => [item.ref, item.recordId]),
      ...input.gaps.map(gap => [gap.ref, gap.gapId]),
    ])).toEqual(feedCase.refs);
    expect(input.selection).toMatchObject({ truncated: false, outsideRange: 0, included: feedCase.records.length });
    expect(input.question).toEqual({
      text: feedCase.request.question, targetRef: evidenceOf(input, feedCase.request.targetRecordId!).ref });

    const source = feedCase.gaps.find(gap => gap.id === feedCase.feedGapId)!;
    expect(source.detail).not.toBeNull();
    expect(gapOf(input, feedCase.feedGapId)).toMatchObject({
      reason: FEED_GAP_REASON[feedCase.status], domain: source.domain, detail: source.detail,
      source: source.source, start: iso(source.start), end: iso(source.end),
    });
    // The feed's domain holds exactly the records it delivered: nothing invented, nothing dropped.
    expect(input.evidence.filter(item => item.domain === source.domain).map(item => item.recordId))
      .toEqual(feedCase.feedRecordIds);
  });

  it('accepts a reply that cites the evidence and states the feed gap', async () => {
    const { input, result, sent } = await replay(feedCase, feedCase.acceptedReply);
    expect(sent).toEqual([{ requestId: feedCase.requestId, input }]);
    if (result.status !== 'accepted') throw new Error(`Expected an accepted reply, got ${JSON.stringify(result)}`);
    expect(result.statements).toContainEqual({ kind: 'gap', ref: gapOf(input, feedCase.feedGapId).ref });
    expect(result.sources.gaps).toEqual(input.gaps);
    for (const id of feedCase.feedRecordIds) expect(result.sources.evidence).toContainEqual(evidenceOf(input, id));
    // Quoted values are copied from the request, not taken from the reply.
    for (const statement of result.statements) {
      if (statement.kind !== 'observation' || statement.measurement === null) continue;
      expect(input.evidence.find(item => item.ref === statement.ref)!.measurements).toContainEqual(statement.measurement);
    }
  });

  it('rejects a reply that cites a record the input never contained', async () => {
    const { input, result } = await replay(feedCase, feedCase.inventedReply.reply);
    expect(result).toEqual({
      status: 'fallback', reason: 'rejected',
      problem: { code: 'unknown-reference', statement: feedCase.inventedReply.statement },
      evidence: input.evidence, gaps: input.gaps,
    });
  });

  it('rejects a reply that observes the feed gap as if it were a record', async () => {
    const gapRef = gapOf(build(feedCase), feedCase.feedGapId).ref;
    const { result } = await replay(feedCase, answer(feedCase.requestId, [{ kind: 'observation', ref: gapRef }]));
    expect(result).toMatchObject({ status: 'fallback', reason: 'rejected', problem: { code: 'gap-as-evidence', statement: 0 } });
  });
});

describe('feed-state details', () => {
  const byStatus = (status: FeedStateCase['status']) => FEED_STATE_CASES.find(item => item.status === status)!;

  it('keeps the observed part of a partial night and reports the rest as a gap, not as zero sleep', () => {
    const partial = byStatus('partial');
    const input = build(partial);
    const observed = evidenceOf(input, partial.feedRecordIds[0]);
    const gap = gapOf(input, partial.feedGapId);
    expect(observed.measurements).toEqual([{ name: 'asleep', value: 255, unit: 'min' }]);
    // The phone's in-bed schedule neither counts as sleep nor becomes the record's source.
    expect(observed.source).toEqual({ origin: 'Apple Watch', relay: 'Apple Health', sourceRecordId: null });
    expect(observed.time).toMatchObject({ precision: 'interval', start: '2025-12-03T04:00:00.000Z', end: gap.start });
    expect(gap).toMatchObject({ domain: 'sleep', end: '2025-12-03T13:00:00.000Z',
      detail: 'Time in bed or awake was recorded without any asleep time.' });
  });

  it('sends no sleep record for a denied feed and skips the model when nothing else was read', async () => {
    const denied = byStatus('denied');
    const input = build(denied);
    expect(input.evidence.map(item => item.domain)).toEqual(['exercise', 'exercise']);
    expect(input.gaps).toEqual([expect.objectContaining({
      reason: 'permission-denied', detail: 'Apple Health did not grant GymBro AI access to sleep.' })]);

    const deniedOnly = buildModelInput({ question: denied.request.question, range: denied.request.range }, [], denied.gaps);
    let calls = 0;
    const result = await requestCoachResponse(deniedOnly, async () => {
      calls++;
      return JSON.stringify(denied.acceptedReply);
    }, { requestId: denied.requestId });
    expect(calls).toBe(0);
    expect(result).toEqual({ status: 'fallback', reason: 'no-evidence', evidence: [], gaps: deniedOnly.gaps });
    expect(deniedOnly.gaps).toEqual([expect.objectContaining({ reason: 'permission-denied', detail: input.gaps[0].detail })]);
  });

  it('keeps when a stale record was read, from the input through the accepted reply', async () => {
    const stale = byStatus('stale');
    const { input, result } = await replay(stale, stale.acceptedReply);
    const night = evidenceOf(input, stale.feedRecordIds[0]);
    expect(night.readAt).toBe('2025-12-06T14:10:00.000Z');
    expect(night.measurements).toEqual([{ name: 'asleep', value: 400, unit: 'min' }]);
    // The stale span starts at the last read, so the unread nights are named, not silently absent.
    expect(gapOf(input, stale.feedGapId)).toMatchObject({ reason: 'stale', start: night.readAt });
    if (result.status !== 'accepted') throw new Error(`Expected an accepted reply, got ${JSON.stringify(result)}`);
    expect(result.sources.evidence.find(item => item.recordId === night.recordId)?.readAt).toBe(night.readAt);
  });
});
