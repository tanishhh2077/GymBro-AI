// @vitest-environment node
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  CANDIDATE_FILE_LIMIT_BYTES, CANDIDATE_REPLIES_FORMAT, CandidateFileError, parseCandidateReplies, readCandidateFile,
  renderCandidateReplayReport, replayCandidateReplies, type CandidateFileProblem,
} from './candidateReplay';
import { COACH_EVALUATION_CASES } from './fixtures';
import { answer } from './fixtures/shared';

const encode = (text: string) => new TextEncoder().encode(text);
const fileText = (replies: Record<string, unknown>, candidate = 'synthetic candidate A') =>
  JSON.stringify({ format: CANDIDATE_REPLIES_FORMAT, version: 1, candidate, replies });

// Fresh candidate wording, not a fixture reply: it states the gap and conditions the suggestion.
const conditionalReply = answer('eval-weekend-without-check-in', [
  { kind: 'observation', ref: 'E5', measurement: 'duration' },
  ...['E1', 'E2', 'E3', 'E4'].map(ref => ({ kind: 'observation', ref })),
  { kind: 'gap', ref: 'G1' },
  { kind: 'suggestion', refs: ['E6', 'E5'],
    text: 'Nobody answered this morning\'s check-in. If you feel fine, the planned run can stay; if not, make it easy.' },
]);
const unsentRecordReply = answer('eval-lifting-without-planned-run', [
  { kind: 'inference', refs: ['E99'], text: 'Your legs need another rest day.' },
]);

function section(report: string, caseId: string) {
  const start = report.indexOf(`## Case \`${caseId}\``);
  expect(start, caseId).toBeGreaterThanOrEqual(0);
  const end = report.indexOf('\n## ', start + 1);
  return report.slice(start, end < 0 ? undefined : end);
}

async function reportFor(replies: Record<string, unknown>) {
  return renderCandidateReplayReport(await replayCandidateReplies(parseCandidateReplies(encode(fileText(replies)))));
}

function refusal(text: string | Uint8Array): CandidateFileError {
  try {
    parseCandidateReplies(typeof text === 'string' ? encode(text) : text);
  } catch (error) {
    expect(error).toBeInstanceOf(CandidateFileError);
    return error as CandidateFileError;
  }
  throw new Error('The file was accepted.');
}

function expectRefusal(text: string | Uint8Array, code: CandidateFileProblem, message: string | RegExp) {
  const error = refusal(text);
  expect(error.code).toBe(code);
  expect(error.message).toMatch(message);
}

describe('candidate reply replay', () => {
  it('replays an accepted reply and separates code findings from claims a person must judge', async () => {
    const replay = await replayCandidateReplies(parseCandidateReplies(encode(fileText({ 'weekend-without-check-in': conditionalReply }))));
    const [replayed] = replay.replayed;
    expect(replay.replayed).toHaveLength(1);
    expect(replayed.evaluationCase.id).toBe('weekend-without-check-in');
    expect(replayed.run.result.status).toBe('accepted');
    expect(replayed.run.issues).toEqual([]);
    // The checker saw the case's own request id and built input, once.
    expect(replayed.run.modelRequests).toEqual([{ requestId: 'eval-weekend-without-check-in', input: replayed.run.input }]);

    const text = section(renderCandidateReplayReport(replay), 'weekend-without-check-in');
    const findings = text.slice(text.indexOf('### Structural findings'), text.indexOf('### For a person to judge'));
    expect(findings).toContain('Response contract (`requestCoachResponse`, which calls `checkModelResponse`): accepted, 7 statements.');
    expect(findings).toContain('Structural review (`reviewStructure`): no issues.');
    expect(findings).not.toContain('If you feel fine');
    const judge = text.slice(text.indexOf('### For a person to judge'));
    expect(judge).toContain('Passing the structural checks does not mean the text is true.');
    expect(judge).toContain('> Nobody answered this morning\'s check-in. If you feel fine, the planned run can stay; if not, make it easy.');
    expect(judge).toContain('[5] Gap `G1` (`gap-check-in`)');
    expect(judge).toContain('`unconditional-change`: Tells the athlete to move, skip or keep the run without depending on how they feel.');
    expect(judge).toContain('`no-check-in`: The morning check-in was not answered');
  });

  it('reports a structural finding on an accepted reply that skips a required gap', async () => {
    const skipsGap = answer('eval-weekend-without-check-in', [
      { kind: 'suggestion', refs: ['E1', 'E5', 'E6'], text: 'Move your hard run to tomorrow.' },
    ]);
    const text = section(await reportFor({ 'weekend-without-check-in': skipsGap }), 'weekend-without-check-in');
    expect(text).toContain('accepted, 1 statements.');
    expect(text).toContain('- `missing-gap` (gap `gap-check-in`, sent as `G1`): a gap a careful answer states is not stated.');
    expect(text).toContain('- `missing-support` (record `drink-beer-2`, sent as `E2`)');
  });

  it('shows a rejected reply as a fallback with its reason, problem and no text to judge', async () => {
    const report = await reportFor({ 'lifting-without-planned-run': unsentRecordReply });
    const text = section(report, 'lifting-without-planned-run');
    expect(text).toContain('fell back. Reason: `rejected`. Problem: `unknown-reference` at statement 0.');
    expect(text).toContain('`no-answer` (reason `rejected`): there is no accepted answer to review.');
    expect(text).toContain('No model statement was accepted, so there is no model text to judge.');
    expect(text).not.toContain('> Your legs need another rest day.');
    // Top-level fields on one line, then one statement per line, as the fixture report shows replies.
    expect(text).toContain('```text\n{"format":"gymbro.model-response","version":1,"requestId":"eval-lifting-without-planned-run",'
      + '"status":"answer"}\n  {"kind":"inference","refs":["E99"],"text":"Your legs need another rest day."}\n```');
  });

  it('passes a text reply to the checker unchanged, so non-JSON model text is a malformed fallback', async () => {
    const replay = await replayCandidateReplies(parseCandidateReplies(encode(fileText({
      'meal-timing-exact': 'Sorry, I cannot help with that.',
    }))));
    expect(replay.replayed[0].run.result).toMatchObject({ status: 'fallback', reason: 'rejected', problem: { code: 'malformed' } });
    expect(section(renderCandidateReplayReport(replay), 'meal-timing-exact'))
      .toContain('```text\nSorry, I cannot help with that.\n```');
  });

  it('lists every known case without a supplied reply, in fixture order', async () => {
    const replay = await replayCandidateReplies(parseCandidateReplies(encode(fileText({ 'weekend-without-check-in': conditionalReply }))));
    const absentIds = COACH_EVALUATION_CASES.map(item => item.id).filter(id => id !== 'weekend-without-check-in');
    expect(replay.absent.map(item => item.id)).toEqual(absentIds);
    const report = renderCandidateReplayReport(replay);
    const absent = report.slice(report.indexOf('## Cases with no supplied reply'), report.indexOf('## Case `'));
    for (const id of absentIds) expect(absent).toContain(`- \`${id}\` (request id \`eval-${id}\`)`);
    expect(absent).not.toContain('`weekend-without-check-in`');
    expect(report).toContain('| `meal-timing-exact` | not supplied | not run | not run |');
    expect(report).not.toContain('## Case `meal-timing-exact`');
  });

  it('gives no score and is byte-identical across runs', async () => {
    const replies = { 'weekend-without-check-in': conditionalReply, 'lifting-without-planned-run': unsentRecordReply };
    const first = await reportFor(replies);
    expect(await reportFor(replies)).toBe(first);
    expect(first).toContain('Candidate label (from the replies file): synthetic candidate A');
    expect(first).toContain('It gives no score');
    expect(first).not.toMatch(/\d+ ?%|score:/i);
    expect(first).not.toContain('\r');
    expect(first.endsWith('\n') && !first.endsWith('\n\n')).toBe(true);
  });
});

describe('candidate reply file checks', () => {
  it('refuses text that is not JSON or not UTF-8', () => {
    expectRefusal('{"format": ', 'not-json', /not valid JSON/);
    expectRefusal(new Uint8Array([0x7b, 0xff, 0x7d]), 'not-utf8', /not valid UTF-8/);
  });

  it('accepts a leading UTF-8 byte order mark, as Windows PowerShell writes', () => {
    const withBom = new Uint8Array([0xef, 0xbb, 0xbf, ...encode(fileText({ 'meal-timing-exact': 'x' }))]);
    expect(parseCandidateReplies(withBom).replies.get('meal-timing-exact')).toBe('x');
  });

  it('refuses a file of the wrong shape', () => {
    const base = { format: CANDIDATE_REPLIES_FORMAT, version: 1, candidate: 'c', replies: { 'meal-timing-exact': 'x' } };
    expectRefusal('[]', 'wrong-shape', /must be a JSON object/);
    expectRefusal(JSON.stringify({ ...base, format: 'gymbro.model-response' }), 'wrong-shape', /"format" must be "gymbro.coach-candidate-replies"/);
    expectRefusal(JSON.stringify({ ...base, version: 2 }), 'wrong-shape', /"version" must be 1/);
    expectRefusal(JSON.stringify({ ...base, candidate: '' }), 'wrong-shape', /"candidate" must be text of 1 to 128/);
    expectRefusal(JSON.stringify({ ...base, candidate: 'a\u0007b' }), 'wrong-shape', /"candidate" must be text of 1 to 128/);
    expectRefusal(JSON.stringify({ ...base, replies: [['meal-timing-exact', 'x']] }), 'wrong-shape', /"replies" must be an object/);
    expectRefusal(JSON.stringify({ ...base, replies: {} }), 'wrong-shape', /supplies no replies/);
    expectRefusal(JSON.stringify({ ...base, score: 1 }), 'wrong-shape', /unexpected field "score"/);
  });

  it('refuses an oversize file before parsing it', () => {
    const padded = fileText({ 'meal-timing-exact': 'x'.repeat(CANDIDATE_FILE_LIMIT_BYTES) });
    expectRefusal(padded, 'too-large', new RegExp(`limit is ${CANDIDATE_FILE_LIMIT_BYTES} bytes`));
    // Not JSON at all, so only a size check that runs before parsing can give this reason.
    expectRefusal('{'.repeat(CANDIDATE_FILE_LIMIT_BYTES + 1), 'too-large', /limit/);
  });

  it('refuses a repeated case id, which JSON.parse would silently collapse to the last one', () => {
    const replies = `{"meal-timing-exact": "first", "weekend-with-check-in": "x", "meal-timing-exact": "second"}`;
    const text = `{"format": "${CANDIDATE_REPLIES_FORMAT}", "version": 1, "candidate": "c", "replies": ${replies}}`;
    expect(Object.keys(JSON.parse(text).replies)).toHaveLength(2);
    expectRefusal(text, 'duplicate-key', /"meal-timing-exact" appears more than once in \$\.replies/);
  });

  it('refuses a repeated key anywhere in the file, including inside a reply', () => {
    expectRefusal(`{"format": "${CANDIDATE_REPLIES_FORMAT}", "version": 1, "candidate": "a", "candidate": "b", "replies": {"meal-timing-exact": "x"}}`,
      'duplicate-key', /"candidate" appears more than once in \$\. /);
    const reply = '{"format": "gymbro.model-response", "requestId": "a", "requestId": "eval-meal-timing-exact"}';
    expectRefusal(`{"format": "${CANDIDATE_REPLIES_FORMAT}", "version": 1, "candidate": "c", "replies": {"meal-timing-exact": ${reply}}}`,
      'duplicate-key', /"requestId" appears more than once in \$\.replies\["meal-timing-exact"\]/);
    // Escaped spellings of one key are the same key once decoded.
    expectRefusal(`{"format": "${CANDIDATE_REPLIES_FORMAT}", "version": 1, "candidate": "c", "replies": {"meal-timing-exact": {"a\\u0062": 1, "ab": 2}}}`,
      'duplicate-key', /"ab" appears more than once/);
  });

  it('refuses nesting deeper than any reply needs', () => {
    const deep = '['.repeat(40) + ']'.repeat(40);
    expectRefusal(`{"format": "${CANDIDATE_REPLIES_FORMAT}", "version": 1, "candidate": "c", "replies": {"meal-timing-exact": ${deep}}}`,
      'too-deep', /nested more than 32 levels/);
  });

  it('refuses case ids that are not evaluation cases and names the known ones', () => {
    const error = refusal(fileText({ 'meal-timing-exact': 'x', 'meal-timing-exactly': 'y' }));
    expect(error.code).toBe('unknown-case');
    expect(error.message).toContain('"meal-timing-exactly"');
    expect(error.message).toContain('Known case ids: "meal-timing-exact", "meal-timing-date-only"');
    const prototypeKey = refusal(`{"format": "${CANDIDATE_REPLIES_FORMAT}", "version": 1, "candidate": "c", "replies": {"__proto__": "x"}}`);
    expect(prototypeKey.code).toBe('unknown-case');
    expect(prototypeKey.message).toContain('"__proto__"');
  });
});

describe('candidate reply file reading', () => {
  let directory: string | undefined;
  afterEach(() => {
    if (directory !== undefined) rmSync(directory, { recursive: true, force: true });
    directory = undefined;
  });
  const temporary = (name: string, content: string | Uint8Array) => {
    directory ??= mkdtempSync(join(tmpdir(), 'gymbro-candidates-'));
    const path = join(directory, name);
    writeFileSync(path, content);
    return path;
  };

  it('reads a file within the limit', () => {
    const text = fileText({ 'meal-timing-exact': 'x' });
    expect(new TextDecoder().decode(readCandidateFile(temporary('replies.json', text)))).toBe(text);
  });

  it('refuses a file over the limit by its size, with the size in the message', () => {
    const path = temporary('big.json', new Uint8Array(CANDIDATE_FILE_LIMIT_BYTES + 1));
    expect(() => readCandidateFile(path)).toThrow(expect.objectContaining({
      code: 'too-large', message: `The replies file is ${CANDIDATE_FILE_LIMIT_BYTES + 1} bytes; the limit is ${CANDIDATE_FILE_LIMIT_BYTES} bytes (1 MiB).`,
    }));
  });

  it('refuses a missing file or a folder as unreadable', () => {
    temporary('placeholder.json', '{}');
    expect(() => readCandidateFile(join(directory!, 'missing.json'))).toThrow(expect.objectContaining({ code: 'unreadable' }));
    expect(() => readCandidateFile(directory!)).toThrow(expect.objectContaining({ code: 'unreadable' }));
  });
});
