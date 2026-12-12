// @vitest-environment node
import { execFile } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { afterEach, describe, expect, it } from 'vitest';
import { parseCandidateReplies, renderCandidateReplayReport, replayCandidateReplies } from './candidateReplay';

const run = promisify(execFile);
const root = fileURLToPath(new URL('../..', import.meta.url));
const SCRIPT = 'tests/coach/replayCandidates.mjs';
const EXAMPLE = 'tests/coach/candidates/example-replies.json';
const USAGE = 'Usage: node tests/coach/replayCandidates.mjs <replies.json> [--write]';

describe('candidate replay command', () => {
  let directory: string | undefined;
  afterEach(() => {
    if (directory !== undefined) rmSync(directory, { recursive: true, force: true });
    directory = undefined;
  });

  it('replays the example file with every kind of outcome', async () => {
    const replay = await replayCandidateReplies(parseCandidateReplies(readFileSync(join(root, EXAMPLE))));
    expect(replay.replayed.map(item => [item.evaluationCase.id, item.run.result.status, item.run.issues.map(issue => issue.code)])).toEqual([
      ['meal-timing-date-only', 'accepted', []],
      ['weekend-with-check-in', 'fallback', ['no-answer']],
      ['weekend-without-check-in', 'accepted', []],
      ['lifting-without-planned-run', 'fallback', ['no-answer']],
    ]);
    expect(replay.absent.map(item => item.id)).toEqual(['meal-timing-exact', 'meal-timing-short-sleep', 'lifting-with-planned-run']);
  });

  it('prints the same report as the module, from another directory and time zone', async () => {
    const expected = renderCandidateReplayReport(
      await replayCandidateReplies(parseCandidateReplies(readFileSync(join(root, EXAMPLE)))));
    const { stdout, stderr } = await run(process.execPath, [join(root, SCRIPT), join(root, EXAMPLE)], {
      cwd: tmpdir(), env: { ...process.env, TZ: 'Asia/Kathmandu', LANG: 'de_DE.UTF-8', LC_ALL: 'de_DE.UTF-8' },
      maxBuffer: 16 * 1024 * 1024,
    });
    expect(stderr).toBe('');
    expect(stdout).toBe(expected);
  }, 60_000);

  it('refuses a bad replies file with its reason and prints no report', async () => {
    directory = mkdtempSync(join(tmpdir(), 'gymbro-candidates-'));
    const path = join(directory, 'duplicate.json');
    writeFileSync(path, '{"format": "gymbro.coach-candidate-replies", "version": 1, "candidate": "c", '
      + '"replies": {"meal-timing-exact": "a", "meal-timing-exact": "b"}}');
    const failure = await run(process.execPath, [SCRIPT, path], { cwd: root }).catch(error => error);
    expect(failure).toMatchObject({ code: 1, stdout: '' });
    expect(failure.stderr).toContain(`Refused ${path}: The key "meal-timing-exact" appears more than once in $.replies.`);
    expect(failure.stderr).not.toMatch(/\n\s+at /);
  }, 60_000);

  it.each([
    ['no file', []],
    ['two files', [EXAMPLE, EXAMPLE]],
    ['an unknown option', [EXAMPLE, '--out', 'docs/report.md']],
    ['a repeated option', [EXAMPLE, '--write', '--write']],
  ])('refuses %s with the usage line before loading anything', async (_, args) => {
    await expect(run(process.execPath, [SCRIPT, ...args], { cwd: root }))
      .rejects.toMatchObject({ code: 2, stdout: '', stderr: `${USAGE}\n` });
  });
});
