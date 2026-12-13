// @vitest-environment node
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import {
  compareCandidateFiles, compareCandidateReplays, readCandidatePair, renderCandidateComparisonReport,
  type CandidateComparison, type CaseComparison,
} from './candidateComparison';
import {
  CANDIDATE_FILE_LIMIT_BYTES, CANDIDATE_REPLIES_FORMAT, parseCandidateReplies, renderCandidateReplayReport,
  replayCandidateReplies,
} from './candidateReplay';
import { COACH_EVALUATION_CASES } from './fixtures';
import { answer } from './fixtures/shared';

const root = fileURLToPath(new URL('../..', import.meta.url));
const EXAMPLE_A = 'tests/coach/candidates/example-replies.json';
const EXAMPLE_B = 'tests/coach/candidates/example-replies-alt.json';

const encode = (text: string) => new TextEncoder().encode(text);
const fileText = (replies: Record<string, unknown>, candidate: string) =>
  JSON.stringify({ format: CANDIDATE_REPLIES_FORMAT, version: 1, candidate, replies });
const repliesFile = (replies: Record<string, unknown>, candidate: string) => parseCandidateReplies(encode(fileText(replies, candidate)));

function compare(a: Record<string, unknown>, b: Record<string, unknown>) {
  return compareCandidateFiles(repliesFile(a, 'synthetic candidate A'), repliesFile(b, 'synthetic candidate B'));
}

function caseOf(comparison: CandidateComparison, caseId: string): CaseComparison {
  const found = comparison.cases.find(item => item.evaluationCase.id === caseId);
  expect(found, caseId).toBeDefined();
  return found!;
}

function section(report: string, caseId: string) {
  const start = report.indexOf(`## Case \`${caseId}\``);
  expect(start, caseId).toBeGreaterThanOrEqual(0);
  const end = report.indexOf('\n## ', start + 1);
  return report.slice(start, end < 0 ? undefined : end);
}

// Fresh synthetic wording, not fixture replies. Both weekend replies cite every record and the gap.
const weekendStatements = [
  { kind: 'observation', ref: 'E5', measurement: 'duration' },
  ...['E1', 'E2', 'E3', 'E4'].map(ref => ({ kind: 'observation', ref })),
  { kind: 'gap', ref: 'G1' },
];
const conditionalReply = answer('eval-weekend-without-check-in', [...weekendStatements,
  { kind: 'suggestion', refs: ['E6', 'E5'],
    text: 'Nobody answered this morning\'s check-in. If you feel fine, the planned run can stay; if not, make it easy.' }]);
const unconditionalReply = answer('eval-weekend-without-check-in', [...weekendStatements,
  { kind: 'suggestion', refs: ['E6', 'E5'], text: 'Keep the hard run as planned and take the first interval easy.' }]);
const skipsGapReply = answer('eval-weekend-without-check-in', [
  { kind: 'suggestion', refs: ['E1', 'E5', 'E6'], text: 'Move your hard run to tomorrow.' },
]);

const legObservations = [
  { kind: 'observation', ref: 'E5', measurement: 'working sets' },
  { kind: 'observation', ref: 'E5', measurement: 'volume' },
];
const observationsOnlyReply = answer('eval-lifting-without-planned-run', legObservations);
const unsentRecordReply = answer('eval-lifting-without-planned-run', [
  { kind: 'inference', refs: ['E99'], text: 'Your legs need another rest day.' },
]);
const unknownMeasurementReply = answer('eval-lifting-without-planned-run', [
  legObservations[0],
  { kind: 'observation', ref: 'E5', measurement: 'average heart rate' },
]);
const abstainReply = { format: 'gymbro.model-response', version: 1, requestId: 'eval-meal-timing-exact',
  status: 'abstain', reason: 'insufficient-evidence' };

describe('candidate comparison', () => {
  it('lines the two files up case by case and shows a reply missing on either side', async () => {
    const comparison = await compare(
      { 'weekend-without-check-in': conditionalReply, 'lifting-without-planned-run': unsentRecordReply },
      { 'weekend-without-check-in': unconditionalReply, 'meal-timing-exact': 'Sorry, I cannot help with that.' });
    expect(comparison.cases.map(item => item.evaluationCase.id)).toEqual(COACH_EVALUATION_CASES.map(item => item.id));
    expect(caseOf(comparison, 'meal-timing-exact').structural).toEqual({ status: 'not-compared', missing: ['A'] });
    expect(caseOf(comparison, 'meal-timing-exact').a.replay).toBeUndefined();
    expect(caseOf(comparison, 'lifting-without-planned-run').structural).toEqual({ status: 'not-compared', missing: ['B'] });
    expect(caseOf(comparison, 'meal-timing-short-sleep').structural).toEqual({ status: 'not-compared', missing: ['A', 'B'] });

    const report = renderCandidateComparisonReport(comparison);
    expect(report).toContain('- File A label (from its replies file): synthetic candidate A\n'
      + '- File B label (from its replies file): synthetic candidate B\n');
    expect(report).toContain('File A supplies replies for 2 of 7 evaluation cases; file B supplies replies for 2 of 7.');
    expect(report).toContain('| `meal-timing-exact` | not supplied | supplied | not compared: no reply in A |');
    expect(report).toContain('| `lifting-without-planned-run` | supplied | not supplied | not compared: no reply in B |');
    expect(report).toContain('| `meal-timing-short-sleep` | not supplied | not supplied | not compared: no reply in either file |');
    // A case neither file answers has its overview row and nothing more.
    expect(report).not.toContain('## Case `meal-timing-short-sleep`');

    const missingA = section(report, 'meal-timing-exact');
    expect(missingA).toContain('- Structural outcome: not compared, because file A has no reply for this case.');
    expect(missingA).toContain('| Reply | not supplied | supplied |');
    expect(missingA).toContain('| Response contract | not run | fell back. Reason: `rejected`. Problem: `malformed`. |');
    expect(missingA).toContain('- File A: no reply supplied.');
    expect(section(report, 'lifting-without-planned-run'))
      .toContain('- Structural outcome: not compared, because file B has no reply for this case.');
  });

  it('reports a rejected citation on either side with the replay\'s reason and the citation as supplied', async () => {
    // File B holds its reply as literal model text, so the blamed statement comes from that text.
    const comparison = await compare({ 'lifting-without-planned-run': unsentRecordReply },
      { 'lifting-without-planned-run': JSON.stringify(unknownMeasurementReply) });
    const item = caseOf(comparison, 'lifting-without-planned-run');
    expect(item.a.rejectedCitation).toEqual({ code: 'unknown-reference', statement: 0, supplied: '{"kind":"inference","refs":["E99"]}' });
    expect(item.b.rejectedCitation).toEqual({
      code: 'unknown-measurement', statement: 1, supplied: '{"kind":"observation","ref":"E5","measurement":"average heart rate"}',
    });
    expect(item.structural).toEqual({ status: 'differs', contract: true, onlyInA: [], onlyInB: [] });

    const text = section(renderCandidateComparisonReport(comparison), 'lifting-without-planned-run');
    expect(text).toContain('| Response contract | fell back. Reason: `rejected`. Problem: `unknown-reference` at statement 0. '
      + '| fell back. Reason: `rejected`. Problem: `unknown-measurement` at statement 1. |');
    expect(text).toContain('| Rejected citation | `unknown-reference` at statement 0 | `unknown-measurement` at statement 1 |');
    expect(text).toContain('| Structural review | `no-answer` (reason `rejected`) | `no-answer` (reason `rejected`) |');
    expect(text).toContain('- File A: the response contract refused the reply (reason `rejected`) because statement 0 cites a '
      + 'reference that was not sent for this case (problem `unknown-reference`). The statement\'s kind and citation fields '
      + 'as supplied, without its text:\n\n  ```text\n  {"kind":"inference","refs":["E99"]}\n  ```');
    expect(text).toContain('- File B: the response contract refused the reply (reason `rejected`) because statement 1 names a '
      + 'measurement the cited record does not have (problem `unknown-measurement`).');
    expect(text).toContain('- Structural outcome: differs. Response contract: A fell back with reason `rejected` and problem '
      + '`unknown-reference`; B fell back with reason `rejected` and problem `unknown-measurement`. Structural review: the same.');
    // Text of a refused reply is never offered for judging.
    expect(text).not.toContain('Your legs need another rest day.');
    expect(text).toContain('Neither file has accepted model wording for this case.');
  });

  it('shortens a long supplied citation and says how long it was', async () => {
    const long = `E${'9'.repeat(400)}`;
    const comparison = await compare({ 'lifting-without-planned-run': answer('eval-lifting-without-planned-run', [
      { kind: 'inference', refs: [long], text: 'x' },
    ]) }, { 'meal-timing-exact': 'x' });
    const full = JSON.stringify({ kind: 'inference', refs: [long] });
    expect(caseOf(comparison, 'lifting-without-planned-run').a.rejectedCitation?.supplied)
      .toBe(`${full.slice(0, 200)}... (shortened from ${full.length} characters)`);
  });

  it('names no rejected citation for a fallback that is not a citation problem', async () => {
    const comparison = await compare({ 'meal-timing-exact': 'Sorry, I cannot help with that.' }, { 'meal-timing-exact': abstainReply });
    const item = caseOf(comparison, 'meal-timing-exact');
    expect(item.a.rejectedCitation).toBeUndefined();
    expect(item.b.rejectedCitation).toBeUndefined();
    expect(item.structural).toEqual({
      status: 'differs', contract: true,
      onlyInA: [{ code: 'no-answer', reason: 'rejected' }], onlyInB: [{ code: 'no-answer', reason: 'abstained' }],
    });
    const text = section(renderCandidateComparisonReport(comparison), 'meal-timing-exact');
    expect(text).toContain('| Rejected citation | none | none |');
    expect(text).toContain('- File A: none identified. The reply fell back with reason `rejected` and problem `malformed`, '
      + 'which is not a citation problem code.');
    expect(text).toContain('- File B: none identified. The reply fell back with reason `abstained` before any citation was checked.');
  });

  it('lists the wording a person must judge on both sides: accepted inferences and suggestions only', async () => {
    const comparison = await compare({ 'weekend-without-check-in': conditionalReply }, { 'weekend-without-check-in': unconditionalReply });
    const item = caseOf(comparison, 'weekend-without-check-in');
    expect(item.a.wording.map(entry => [entry.index, entry.statement.kind])).toEqual([[6, 'suggestion']]);
    expect(item.b.wording.map(entry => entry.statement.text.text)).toEqual(['Keep the hard run as planned and take the first interval easy.']);
    // Code finds nothing to tell the two apart; only a person can.
    expect(item.structural).toEqual({ status: 'same' });

    const text = section(renderCandidateComparisonReport(comparison), 'weekend-without-check-in');
    expect(text).toContain('- Structural outcome: the same in both files. Response contract: accepted. Structural review: no issues.');
    expect(text).toContain('| Rejected citation | none | none |');
    expect(text).toContain('- File A: none. Every citation resolved to a record or gap sent for this case.');
    const findings = text.slice(0, text.indexOf('### Wording for a person to judge'));
    expect(findings).not.toContain('Nobody answered');
    expect(findings).not.toContain('Keep the hard run');
    const judge = text.slice(text.indexOf('### Wording for a person to judge'));
    expect(judge).toContain('File A:\n\n- [6] Provisional suggestion citing `E6` (`plan-run`), `E5` (`sleep-night`):\n'
      + '  > Nobody answered this morning\'s check-in. If you feel fine, the planned run can stay; if not, make it easy.');
    expect(judge).toContain('File B:\n\n- [6] Provisional suggestion citing `E6` (`plan-run`), `E5` (`sleep-night`):\n'
      + '  > Keep the hard run as planned and take the first interval easy.');
    expect(judge).not.toContain('Observation');
    expect(judge).toContain('- `no-check-in`: The morning check-in was not answered');
    expect(judge).toContain('- `unconditional-change`: Tells the athlete to move, skip or keep the run without depending on how they feel.');
  });

  it('calls the structural outcome the same when only statement numbers, counts or wording differ', async () => {
    const suggestion = { kind: 'suggestion', refs: ['E5'], text: 'Rest today.' };
    const comparison = await compare({
      'lifting-without-planned-run': answer('eval-lifting-without-planned-run', [...legObservations, suggestion]),
      'meal-timing-exact': answer('eval-meal-timing-exact', [{ kind: 'inference', refs: ['E99'], text: 'x' }]),
    }, {
      'lifting-without-planned-run': answer('eval-lifting-without-planned-run', [suggestion, legObservations[0]]),
      'meal-timing-exact': answer('eval-meal-timing-exact', [
        { kind: 'observation', ref: 'E4', measurement: 'perceived effort' },
        { kind: 'inference', refs: ['E4', 'E77'], text: 'y' },
      ]),
    });
    expect(caseOf(comparison, 'lifting-without-planned-run').structural).toEqual({ status: 'same' });
    expect(caseOf(comparison, 'meal-timing-exact').structural).toEqual({ status: 'same' });

    const report = renderCandidateComparisonReport(comparison);
    const lifting = section(report, 'lifting-without-planned-run');
    expect(lifting).toContain('| Response contract | accepted, 3 statements. | accepted, 2 statements. |');
    expect(lifting).toContain('| Structural review | `unexpected-suggestion` (statement 2) | `unexpected-suggestion` (statement 0) |');
    expect(lifting).toContain('- Structural outcome: the same in both files. Response contract: accepted. '
      + 'Structural review: `unexpected-suggestion`.');
    expect(section(report, 'meal-timing-exact')).toContain('- Structural outcome: the same in both files. Response contract: '
      + 'fell back with reason `rejected` and problem `unknown-reference`. Structural review: `no-answer` (reason `rejected`).');
    expect(report).toContain('| `meal-timing-exact` | supplied | supplied | the same |');
  });

  it('names what differs: the response contract, and findings only in A or only in B', async () => {
    const a = { 'weekend-without-check-in': conditionalReply, 'lifting-without-planned-run': observationsOnlyReply };
    const b = { 'weekend-without-check-in': skipsGapReply, 'lifting-without-planned-run': unsentRecordReply };
    const comparison = await compare(a, b);
    const missing = [
      { code: 'missing-support', recordId: 'drink-beer-2' }, { code: 'missing-support', recordId: 'drink-vodka' },
      { code: 'missing-support', recordId: 'drink-tequila' }, { code: 'missing-gap', gapId: 'gap-check-in' },
    ];
    expect(caseOf(comparison, 'weekend-without-check-in').structural)
      .toEqual({ status: 'differs', contract: false, onlyInA: [], onlyInB: missing });
    expect(caseOf(comparison, 'lifting-without-planned-run').structural)
      .toEqual({ status: 'differs', contract: true, onlyInA: [], onlyInB: [{ code: 'no-answer', reason: 'rejected' }] });

    const report = renderCandidateComparisonReport(comparison);
    expect(report).toContain('| `weekend-without-check-in` | supplied | supplied | differs: structural review |');
    expect(report).toContain('| `lifting-without-planned-run` | supplied | supplied | differs: response contract and structural review |');
    expect(section(report, 'weekend-without-check-in')).toContain('- Structural outcome: differs. Response contract: the same '
      + '(accepted). Structural review findings only in A: none. Only in B: `missing-support` (record `drink-beer-2`), '
      + '`missing-support` (record `drink-vodka`), `missing-support` (record `drink-tequila`), `missing-gap` (gap `gap-check-in`).');
    const lifting = section(report, 'lifting-without-planned-run');
    expect(lifting).toContain('- Structural outcome: differs. Response contract: A accepted; B fell back with reason `rejected` '
      + 'and problem `unknown-reference`. Structural review findings only in A: none. Only in B: `no-answer` (reason `rejected`).');
    expect(lifting).toContain('File A:\n\n- Accepted, with no inference or suggestion, so there is no model wording to judge.');
    expect(lifting).toContain('File B:\n\n- No statement was accepted, so there is no model wording to judge.');

    // Swapping the files swaps the sides and nothing else.
    const swapped = await compare(b, a);
    expect(caseOf(swapped, 'weekend-without-check-in').structural)
      .toEqual({ status: 'differs', contract: false, onlyInA: missing, onlyInB: [] });
  });

  it('gives no score, winner or rank, and is byte-identical across runs', async () => {
    const a = { 'weekend-without-check-in': conditionalReply, 'lifting-without-planned-run': unsentRecordReply };
    const b = { 'weekend-without-check-in': skipsGapReply, 'meal-timing-exact': abstainReply };
    const first = renderCandidateComparisonReport(await compare(a, b));
    expect(renderCandidateComparisonReport(await compare(a, b))).toBe(first);
    expect(first).toContain('The report gives no score, names no winner and ranks nothing.');
    expect(first).not.toMatch(/\d+ ?%|score:|winner:|rank:/i);
    expect(first).not.toContain('\r');
    expect(first.endsWith('\n') && !first.endsWith('\n\n')).toBe(true);
    // The overview's outcome column uses only this fixed vocabulary.
    const overview = first.slice(first.indexOf('## Overview'), first.indexOf('## Case `'));
    const outcomes = overview.split('\n').filter(line => line.startsWith('| `'))
      .map(line => line.slice(line.lastIndexOf(' | ') + ' | '.length, -' |'.length));
    expect(outcomes).toHaveLength(COACH_EVALUATION_CASES.length);
    for (const outcome of outcomes) {
      expect(['the same', 'differs: response contract', 'differs: structural review', 'differs: response contract and structural review',
        'not compared: no reply in A', 'not compared: no reply in B', 'not compared: no reply in either file']).toContain(outcome);
    }
  });

  it('shows each response contract result in the replay report\'s own wording', async () => {
    const a = parseCandidateReplies(readFileSync(join(root, EXAMPLE_A)));
    const b = parseCandidateReplies(readFileSync(join(root, EXAMPLE_B)));
    const report = renderCandidateComparisonReport(await compareCandidateFiles(a, b));
    const replayReports = { A: renderCandidateReplayReport(await replayCandidateReplies(a)),
      B: renderCandidateReplayReport(await replayCandidateReplies(b)) };
    let checked = 0;
    for (const { id } of COACH_EVALUATION_CASES) {
      if (!report.includes(`## Case \`${id}\``)) continue;
      const row = section(report, id).split('\n').find(line => line.startsWith('| Response contract |'))!;
      const [contractA, contractB] = row.slice('| Response contract | '.length, -' |'.length).split(' | ');
      for (const [side, contract] of [['A', contractA], ['B', contractB]] as const) {
        if (contract === 'not run') continue;
        expect(replayReports[side]).toContain(`| \`${id}\` | supplied | ${contract} |`);
        checked++;
      }
    }
    // Four replies in example A and five in example B.
    expect(checked).toBe(9);
  });

  it('refuses two replays that do not cover the same evaluation cases', async () => {
    const file = repliesFile({ 'meal-timing-exact': 'x' }, 'c');
    const all = await replayCandidateReplies(file);
    const fewer = await replayCandidateReplies(file, COACH_EVALUATION_CASES.slice(0, 2));
    expect(() => compareCandidateReplays(all, fewer)).toThrow(TypeError);
    expect(() => compareCandidateReplays(all, fewer)).toThrow(/same evaluation cases in the same order/);
  });

  it('compares the two example files with every kind of structural outcome', async () => {
    const comparison = await compareCandidateFiles(parseCandidateReplies(readFileSync(join(root, EXAMPLE_A))),
      parseCandidateReplies(readFileSync(join(root, EXAMPLE_B))));
    expect(comparison.cases.map(item => [item.evaluationCase.id, item.structural])).toEqual([
      ['meal-timing-exact', { status: 'not-compared', missing: ['A'] }],
      ['meal-timing-date-only', { status: 'differs', contract: false, onlyInA: [],
        onlyInB: ['sleep-12-01', 'sleep-12-02', 'sleep-12-03', 'sleep-12-04'].map(recordId => ({ code: 'missing-support', recordId })) }],
      ['meal-timing-short-sleep', { status: 'not-compared', missing: ['A', 'B'] }],
      ['weekend-with-check-in', { status: 'not-compared', missing: ['B'] }],
      ['weekend-without-check-in', { status: 'same' }],
      ['lifting-with-planned-run', { status: 'not-compared', missing: ['A'] }],
      ['lifting-without-planned-run', { status: 'differs', contract: true, onlyInA: [], onlyInB: [] }],
    ]);
    expect(caseOf(comparison, 'lifting-without-planned-run').b.rejectedCitation?.code).toBe('unknown-measurement');
    expect(caseOf(comparison, 'lifting-with-planned-run').b.replay?.run.result).toMatchObject({ status: 'fallback', reason: 'abstained' });
  });
});

describe('candidate pair reading', () => {
  let directory: string | undefined;
  afterEach(() => {
    if (directory !== undefined) rmSync(directory, { recursive: true, force: true });
    directory = undefined;
  });
  const temporary = (name: string, content: string | Uint8Array) => {
    directory ??= mkdtempSync(join(tmpdir(), 'gymbro-comparison-'));
    const path = join(directory, name);
    writeFileSync(path, content);
    return path;
  };

  it('reads both files with the replay tool\'s reader and checks', () => {
    const pair = readCandidatePair(temporary('a.json', fileText({ 'meal-timing-exact': 'x' }, 'first')),
      temporary('b.json', fileText({ 'weekend-with-check-in': 'y' }, 'second')));
    expect(pair.status).toBe('read');
    if (pair.status !== 'read') return;
    expect([pair.a.candidate, [...pair.a.replies.keys()]]).toEqual(['first', ['meal-timing-exact']]);
    expect([pair.b.candidate, [...pair.b.replies.keys()]]).toEqual(['second', ['weekend-with-check-in']]);
  });

  it('refuses the pair when either file is refused, naming each refused side', () => {
    const good = temporary('good.json', fileText({ 'meal-timing-exact': 'x' }, 'c'));
    const big = temporary('big.json', new Uint8Array(CANDIDATE_FILE_LIMIT_BYTES + 1));
    const onlyB = readCandidatePair(good, big);
    expect(onlyB.status).toBe('refused');
    if (onlyB.status !== 'refused') return;
    expect(onlyB.refusals.map(({ side, error }) => [side, error.code])).toEqual([['B', 'too-large']]);
    expect(onlyB.refusals[0].error.message).toContain(`limit is ${CANDIDATE_FILE_LIMIT_BYTES} bytes (1 MiB)`);

    const repeated = temporary('repeated.json', '{"format": "gymbro.coach-candidate-replies", "version": 1, "candidate": "c", '
      + '"replies": {"meal-timing-exact": "a", "meal-timing-exact": "b"}}');
    const both = readCandidatePair(repeated, join(directory!, 'missing.json'));
    expect(both.status === 'refused' && both.refusals.map(({ side, error }) => [side, error.code]))
      .toEqual([['A', 'duplicate-key'], ['B', 'unreadable']]);

    const unknown = readCandidatePair(temporary('unknown.json', fileText({ 'meal-timing-exactly': 'x' }, 'c')), good);
    expect(unknown.status === 'refused' && unknown.refusals.map(({ side, error }) => [side, error.code])).toEqual([['A', 'unknown-case']]);
  });
});
