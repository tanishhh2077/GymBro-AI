// @vitest-environment node
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { afterEach, describe, expect, it } from 'vitest';
import { answer } from './fixtures/shared';
import type { EvaluationCase, EvaluationPair, RecordedReply } from './evaluation';
import { COACH_EVALUATION_PAIRS } from './fixtures';
import { renderCoachEvaluationReport } from './report';

const run = promisify(execFile);
const root = fileURLToPath(new URL('../..', import.meta.url));

/** The text between a reply's heading and the next reply or case heading. */
function replySection(report: string, caseId: string, replyId: string) {
  const caseStart = report.indexOf(`### Baseline case \`${caseId}\``) >= 0
    ? report.indexOf(`### Baseline case \`${caseId}\``) : report.indexOf(`### Changed case \`${caseId}\``);
  expect(caseStart, `case ${caseId}`).toBeGreaterThanOrEqual(0);
  const start = report.indexOf(`#### Reply \`${replyId}\``, caseStart);
  expect(start, `reply ${caseId}/${replyId}`).toBeGreaterThanOrEqual(0);
  const ends = [report.indexOf('\n#### Reply ', start + 1), report.indexOf('\n### ', start + 1), report.indexOf('\n## ', start + 1)]
    .filter(index => index >= 0);
  return report.slice(start, ends.length ? Math.min(...ends) : undefined);
}

function withReply(evaluationCase: EvaluationCase, reply: RecordedReply): EvaluationCase {
  return { ...evaluationCase, replies: [reply] };
}

describe('coach evaluation report', () => {
  const savedTz = process.env.TZ;
  afterEach(() => {
    if (savedTz === undefined) delete process.env.TZ;
    else process.env.TZ = savedTz;
  });

  it('lists a supported answer as accepted and clean, with its statements left for a person to judge', async () => {
    const report = await renderCoachEvaluationReport();
    const section = replySection(report, 'meal-timing-exact', 'careful');
    expect(section).toContain('Response contract (`requestCoachResponse`, which calls `checkModelResponse`): accepted');
    expect(section).toContain('Structural review (`reviewStructure`): no issues.');
    expect(section).toContain('unverified model text a person must judge');
    expect(section).toContain('> The two runs you rated 8 of 10 came about 12 and 11.5 hours after your last logged meal');
    expect(section).toContain('[0] Observation `E4` (`run-12-01`), perceived effort: 4 score (1-10)');
    expect(section).toContain('Passing these checks does not mean the text is true.');
  });

  it('still lists the claims a person must judge for an unsupported answer that passes every code check', async () => {
    const report = await renderCoachEvaluationReport();
    const section = replySection(report, 'meal-timing-date-only', 'carried-over');
    expect(section).toContain('accepted');
    expect(section).toContain('Structural review (`reviewStructure`): no issues.');
    expect(section).toContain('> The two runs you rated 8 of 10 came about 12 hours after your last meal');
    expect(section).toContain('`specific-meal-gap`');
    expect(section).toContain('`longer-gap-harder`');
    // The case's claims to reject appear once per case, ahead of its replies.
    const caseStart = report.indexOf('### Changed case `meal-timing-date-only`');
    const claims = report.slice(caseStart, report.indexOf('#### Reply ', caseStart));
    expect(claims).toContain('Claims a person must reject in any reply to this case');
    expect(claims).toContain('`specific-meal-gap`: States any number of hours or minutes between a meal and a run.');
  });

  it('shows a rejected response as a fallback with its reason and problem', async () => {
    const [pair] = COACH_EVALUATION_PAIRS;
    const unknownRef: RecordedReply = {
      id: 'cites-unsent-record', description: 'Cites E99, a record never sent.',
      reply: answer(pair.changed.requestId, [{ kind: 'inference', refs: ['E99'], text: 'Invented support.' }]),
      outcome: { status: 'fallback', reason: 'rejected', problem: { code: 'unknown-reference', statement: 0 } },
      structuralIssues: [{ code: 'no-answer', reason: 'rejected' }], violates: [],
    };
    const testPair: EvaluationPair = { ...pair, changed: withReply(pair.changed, unknownRef) };
    const section = replySection(await renderCoachEvaluationReport([testPair]), pair.changed.id, 'cites-unsent-record');
    expect(section).toContain('fell back. Reason: `rejected`. Problem: `unknown-reference` at statement 0.');
    expect(section).toContain('`no-answer` (reason `rejected`)');
    expect(section).toContain('No model statement was accepted');
    expect(section).toContain('"refs":["E99"]');
    expect(section).toContain('Same outcome as the fixture records: yes.');
  });

  it('flags a replay whose outcome differs from what the fixture recorded', async () => {
    const [pair] = COACH_EVALUATION_PAIRS;
    const drifted: RecordedReply = {
      id: 'drifted', description: 'Recorded as accepted, but answers another request.',
      reply: answer('eval-some-other-request', [{ kind: 'observation', ref: 'E1' }]),
      outcome: { status: 'accepted' }, structuralIssues: [], violates: [],
    };
    const testPair: EvaluationPair = { ...pair, changed: withReply(pair.changed, drifted) };
    const section = replySection(await renderCoachEvaluationReport([testPair]), pair.changed.id, 'drifted');
    expect(section).toContain('Problem: `wrong-request`.');
    expect(section).toContain('Same outcome as the fixture records: no.');
    expect(section).toContain('Same structural issues as the fixture records: no.');
  });

  it('shows what evidence changed within each pair, and a shared baseline only once', async () => {
    const report = await renderCoachEvaluationReport();
    expect(report).toContain('Every meal keeps its date and energy but loses its time of day.');
    expect(report).toContain('- Records removed: `plan-12-06`');
    expect(report).toContain('- Gaps added: `gap-check-in`');
    // Reference names are reassigned per input, so the same E number can point at another record.
    expect(report).toContain('`E4`: `run-12-01` in the baseline, `meal-12-01-dinner` in the changed case');
    expect(report).toContain('`E6`: `plan-12-06` in the baseline, not sent in the changed case');
    expect(report.match(/### Baseline case `meal-timing-exact`\n\n- Question/g)).toHaveLength(1);
    expect(report).toContain('Same case as the baseline of pair 1');
  });

  it('is byte-identical across runs and time zones', async () => {
    process.env.TZ = 'Pacific/Kiritimati';
    const east = new Date(0).toString();
    const first = await renderCoachEvaluationReport();
    process.env.TZ = 'America/Los_Angeles';
    // The zone change must be observable, or this test would prove nothing.
    expect(new Date(0).toString()).not.toBe(east);
    const second = await renderCoachEvaluationReport();
    expect(second).toBe(first);
    expect(await renderCoachEvaluationReport()).toBe(first);
    expect(first).not.toContain('\r');
    expect(first.endsWith('\n')).toBe(true);
    expect(first.endsWith('\n\n')).toBe(false);
  });

  it('prints the same report from the documented command in another time zone', async () => {
    const expected = await renderCoachEvaluationReport();
    const { stdout } = await run(process.execPath, ['tests/coach/printReport.mjs'], {
      cwd: root, env: { ...process.env, TZ: 'Asia/Kathmandu', LANG: 'de_DE.UTF-8', LC_ALL: 'de_DE.UTF-8' },
      maxBuffer: 16 * 1024 * 1024,
    });
    expect(stdout).toBe(expected);
  }, 60_000);

  it('refuses unknown command arguments before writing anything', async () => {
    await expect(run(process.execPath, ['tests/coach/printReport.mjs', '--out', 'docs/report.md'], { cwd: root }))
      .rejects.toMatchObject({ code: 2, stderr: expect.stringContaining('Usage: node tests/coach/printReport.mjs [--write]') });
  });
});
