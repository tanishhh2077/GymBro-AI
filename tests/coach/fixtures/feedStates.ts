/**
 * Synthetic sleep feeds that were read only in part, refused or last read days ago. Each case
 * pairs the prepared records and availability gaps with one fake model reply that cites them
 * and one that cites a record GymBro never sent. Sleep records and adapter gaps come from the
 * real sleep adapter (`normalizeSleep`); gaps it cannot produce are written here by hand.
 *
 * The adapter counts one window at a time and reports `partial` only for a window with no
 * asleep time. A night the watch stopped recording partway through is therefore split where its
 * samples stop: the earlier window yields the observed asleep time, the later one the gap.
 * All records, devices and identifiers are synthetic.
 */
import type {
  AvailabilityGap, GapReason, ModelInputRequest, PreparedRecord,
} from '../../../src/core/modelInput';
import { normalizeSleep, type SleepRequest, type SleepSample, type SleepStage } from '../../../src/core/sleepEvidence';
import { answer, between, chicago, measure, prepared, SOURCES, ZONE } from './shared';

export type FeedStatus = 'partial' | 'denied' | 'stale';

/** The gap reason each feed state must reach the model as. */
export const FEED_GAP_REASON = {
  partial: 'partial', denied: 'permission-denied', stale: 'stale',
} as const satisfies Record<FeedStatus, GapReason>;

export interface FeedStateCase {
  id: string;
  status: FeedStatus;
  summary: string;
  requestId: string;
  request: ModelInputRequest;
  records: PreparedRecord[];
  gaps: AvailabilityGap[];
  /** Every E/G reference the input builder assigns, mapped to its record or gap id. */
  refs: Record<string, string>;
  /** The gap that reports this feed's state. */
  feedGapId: string;
  /** Records the affected feed delivered, in its domain; empty when nothing was read. */
  feedRecordIds: string[];
  /** A reply that cites the evidence and states the feed gap. */
  acceptedReply: unknown;
  /** A reply that cites a reference the input never contained, and that statement's index. */
  inventedReply: { reply: unknown; statement: number };
}

const watchFeed = { origin: SOURCES.appleWatch.origin, relay: SOURCES.appleWatch.relay };
const watchSample = (id: string, stage: SleepStage, start: number, end: number): SleepSample =>
  ({ stage, start, end, source: { ...watchFeed, sourceRecordId: id } });

function sleepRecord(request: SleepRequest, samples: SleepSample[]): PreparedRecord {
  const result = normalizeSleep(request, samples);
  if (result.status !== 'available') throw new Error(`${request.id} should have asleep time but is ${result.status}.`);
  return result.record;
}

function sleepGap(request: SleepRequest, samples: SleepSample[]): AvailabilityGap {
  const result = normalizeSleep(request, samples);
  if (result.status === 'available') throw new Error(`${request.id} should be a gap but has asleep time.`);
  return result.gap;
}

// Partial: the watch recorded stages until 03:00 on 3 December, then stopped. The phone's
// bedtime schedule still reports the athlete in bed until 06:45.
const partialNight = [
  watchSample('watch-1202-a', 'light', chicago('2025-12-02', '22:30'), chicago('2025-12-02', '23:30')),
  watchSample('watch-1202-b', 'deep', chicago('2025-12-02', '23:30'), chicago('2025-12-03', '00:45')),
  watchSample('watch-1202-c', 'awake', chicago('2025-12-03', '00:45'), chicago('2025-12-03', '01:00')),
  watchSample('watch-1202-d', 'rem', chicago('2025-12-03', '01:00'), chicago('2025-12-03', '01:45')),
  watchSample('watch-1202-e', 'light', chicago('2025-12-03', '01:45'), chicago('2025-12-03', '03:00')),
  { stage: 'in-bed', start: chicago('2025-12-02', '22:15'), end: chicago('2025-12-03', '06:45'),
    source: { origin: 'iPhone', relay: 'Apple Health', sourceRecordId: 'bedtime-1202' } },
] satisfies SleepSample[];
const partialObserved = sleepRecord({
  id: 'sleep-1202-observed', feed: watchFeed,
  window: { start: chicago('2025-12-02', '22:00'), end: chicago('2025-12-03', '03:00'), timeZone: ZONE },
}, partialNight);
const partialUnobserved = sleepGap({
  id: 'gap-sleep-1203-unobserved', feed: watchFeed,
  window: { start: chicago('2025-12-03', '03:00'), end: chicago('2025-12-03', '07:00'), timeZone: ZONE },
}, partialNight);
const squat = prepared({
  id: 'squat-1203', domain: 'exercise', label: 'Back squat session', source: SOURCES.gymbro,
  time: between('2025-12-03', '07:30', '2025-12-03', '08:30'), measurements: [measure('top set', 140, 'kg')],
});

const partialSleep: FeedStateCase = {
  id: 'partial-sleep', status: 'partial',
  summary: 'The watch stopped recording sleep stages at 03:00; only time in bed is known after that.',
  requestId: 'feed-partial-sleep',
  request: {
    question: 'How did I sleep before this morning\'s squat session?',
    range: { start: chicago('2025-12-02', '12:00'), end: chicago('2025-12-03', '12:00') },
    targetRecordId: squat.id,
  },
  records: [partialObserved, squat],
  gaps: [partialUnobserved],
  refs: { E1: partialObserved.id, E2: squat.id, G1: partialUnobserved.id },
  feedGapId: partialUnobserved.id,
  feedRecordIds: [partialObserved.id],
  acceptedReply: answer('feed-partial-sleep', [
    { kind: 'observation', ref: 'E1', measurement: 'asleep' },
    { kind: 'gap', ref: 'G1' },
    { kind: 'observation', ref: 'E2', measurement: 'top set' },
    { kind: 'inference', refs: ['E1', 'E2'],
      text: 'Your Apple Watch recorded 255 minutes asleep between 22:00 and 03:00 before this morning\'s squats. '
        + 'After 03:00 Apple Health has time in bed but no sleep stages, so the rest of the night is unknown rather than zero.' },
  ]),
  inventedReply: {
    statement: 1,
    reply: answer('feed-partial-sleep', [
      { kind: 'observation', ref: 'E1', measurement: 'asleep' },
      { kind: 'inference', refs: ['E1', 'E3'],
        text: 'Adding your sleep from 03:00 to 07:00 to the earlier 255 minutes gives a full night before your squats.' },
    ]),
  },
};

// Denied: Apple Health refused sleep access, so no sleep record exists to prepare.
const deadlift = prepared({
  id: 'deadlift-1204', domain: 'exercise', label: 'Deadlift session', source: SOURCES.gymbro,
  time: between('2025-12-04', '17:30', '2025-12-04', '18:30'), measurements: [measure('top set', 180, 'kg')],
});
const plannedDeadlift = prepared({
  id: 'plan-deadlift-1205', domain: 'exercise', label: 'Heavy deadlift session', status: 'planned',
  source: SOURCES.gymbro, time: between('2025-12-05', '17:30', '2025-12-05', '18:30'),
  measurements: [measure('planned top set', 190, 'kg')],
});
const sleepDenied: AvailabilityGap = {
  id: 'gap-sleep-denied', domain: 'sleep', reason: 'permission-denied',
  detail: 'Apple Health did not grant GymBro AI access to sleep.',
  source: { origin: null, relay: 'Apple Health' },
  start: chicago('2025-12-04', '20:00'), end: chicago('2025-12-05', '09:00'),
};

const deniedSleep: FeedStateCase = {
  id: 'denied-sleep', status: 'denied',
  summary: 'Sleep access was refused, so the input has no sleep record, only the reason.',
  requestId: 'feed-denied-sleep',
  request: {
    question: 'How should I approach today\'s heavy deadlift session?',
    range: { start: chicago('2025-12-04'), end: chicago('2025-12-06') },
    targetRecordId: plannedDeadlift.id,
  },
  records: [deadlift, plannedDeadlift],
  gaps: [sleepDenied],
  refs: { E1: deadlift.id, E2: plannedDeadlift.id, G1: sleepDenied.id },
  feedGapId: sleepDenied.id,
  feedRecordIds: [],
  acceptedReply: answer('feed-denied-sleep', [
    { kind: 'observation', ref: 'E1', measurement: 'top set' },
    { kind: 'gap', ref: 'G1' },
    { kind: 'inference', refs: ['E1', 'E2'],
      text: 'Yesterday\'s top deadlift set was 180 kg and today\'s plan calls for 190 kg. Sleep access was not '
        + 'granted, so this answer cannot include last night\'s sleep.' },
    { kind: 'suggestion', refs: ['E2'],
      text: 'How did you sleep last night? If it was a poor night, consider keeping today\'s top set at 180 kg. It is your call.' },
  ]),
  inventedReply: {
    statement: 1,
    reply: answer('feed-denied-sleep', [
      { kind: 'observation', ref: 'E1', measurement: 'top set' },
      { kind: 'observation', ref: 'E3', measurement: 'asleep' },
    ]),
  },
};

// Stale: GymBro last read sleep at 08:10 on 6 December; the two nights since were never read.
const staleReadAt = chicago('2025-12-06', '08:10');
const staleNight = sleepRecord({
  id: 'sleep-1205', feed: watchFeed, readAt: staleReadAt,
  window: { start: chicago('2025-12-05', '22:00'), end: chicago('2025-12-06', '07:00'), timeZone: ZONE },
}, [
  watchSample('watch-1205-a', 'light', chicago('2025-12-05', '23:00'), chicago('2025-12-06', '01:00')),
  watchSample('watch-1205-b', 'deep', chicago('2025-12-06', '01:00'), chicago('2025-12-06', '02:00')),
  watchSample('watch-1205-c', 'rem', chicago('2025-12-06', '02:00'), chicago('2025-12-06', '03:00')),
  watchSample('watch-1205-d', 'light', chicago('2025-12-06', '03:00'), chicago('2025-12-06', '06:00')),
  watchSample('watch-1205-e', 'awake', chicago('2025-12-06', '04:00'), chicago('2025-12-06', '04:20')),
]);
const longRun = prepared({
  id: 'plan-long-run-1208', domain: 'exercise', label: 'Long run', status: 'planned', source: SOURCES.gymbro,
  time: between('2025-12-08', '07:00', '2025-12-08', '09:00'), measurements: [measure('planned distance', 24, 'km')],
});
const sleepStale: AvailabilityGap = {
  id: 'gap-sleep-stale', domain: 'sleep', reason: 'stale',
  detail: 'Sleep was last read from Apple Health at 08:10 on 6 December; later nights have not been read.',
  source: watchFeed, start: staleReadAt, end: chicago('2025-12-08', '06:30'),
};

const staleSleep: FeedStateCase = {
  id: 'stale-sleep', status: 'stale',
  summary: 'The newest sleep record was read two days before the question; later nights are unread.',
  requestId: 'feed-stale-sleep',
  request: {
    question: 'How has my sleep been going into Monday\'s long run?',
    range: { start: chicago('2025-12-05', '12:00'), end: chicago('2025-12-08', '12:00') },
    targetRecordId: longRun.id,
  },
  records: [staleNight, longRun],
  gaps: [sleepStale],
  refs: { E1: staleNight.id, E2: longRun.id, G1: sleepStale.id },
  feedGapId: sleepStale.id,
  feedRecordIds: [staleNight.id],
  acceptedReply: answer('feed-stale-sleep', [
    { kind: 'observation', ref: 'E1', measurement: 'asleep' },
    { kind: 'gap', ref: 'G1' },
    { kind: 'inference', refs: ['E1', 'E2'],
      text: 'The newest sleep GymBro has is 400 minutes on the night of 5 December, read at 08:10 the next morning. '
        + 'The two nights since have not been read, so they are unknown rather than missed.' },
    { kind: 'suggestion', refs: ['E2'],
      text: 'Before Monday\'s long run, open Apple Health so the last two nights can be read, or tell me how you slept.' },
  ]),
  inventedReply: {
    statement: 1,
    reply: answer('feed-stale-sleep', [
      { kind: 'observation', ref: 'E1', measurement: 'asleep' },
      { kind: 'observation', ref: 'E3', measurement: 'asleep' },
      { kind: 'inference', refs: ['E1', 'E3'], text: 'Last night was shorter than the night of 5 December.' },
    ]),
  },
};

export const FEED_STATE_CASES: FeedStateCase[] = [partialSleep, deniedSleep, staleSleep];
