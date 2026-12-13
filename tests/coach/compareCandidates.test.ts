// @vitest-environment node
import { execFile } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { afterEach, describe, expect, it } from 'vitest';
import { compareCandidateFiles, renderCandidateComparisonReport } from './candidateComparison';
import { CANDIDATE_FILE_LIMIT_BYTES, parseCandidateReplies } from './candidateReplay';

const run = promisify(execFile);
const root = fileURLToPath(new URL('../..', import.meta.url));
const SCRIPT = 'tests/coach/compareCandidates.mjs';
const EXAMPLE_A = 'tests/coach/candidates/example-replies.json';
const EXAMPLE_B = 'tests/coach/candidates/example-replies-alt.json';
const USAGE = 'Usage: node tests/coach/compareCandidates.mjs <replies-a.json> <replies-b.json> [--write]';

describe('candidate comparison command', () => {
  let directory: string | undefined;
  afterEach(() => {
    if (directory !== undefined) rmSync(directory, { recursive: true, force: true });
    directory = undefined;
  });

  it('prints the same report as the module, from another directory and time zone', async () => {
    const expected = renderCandidateComparisonReport(await compareCandidateFiles(
      parseCandidateReplies(readFileSync(join(root, EXAMPLE_A))), parseCandidateReplies(readFileSync(join(root, EXAMPLE_B)))));
    const { stdout, stderr } = await run(process.execPath, [join(root, SCRIPT), join(root, EXAMPLE_A), join(root, EXAMPLE_B)], {
      cwd: tmpdir(), env: { ...process.env, TZ: 'Asia/Kathmandu', LANG: 'de_DE.UTF-8', LC_ALL: 'de_DE.UTF-8' },
      maxBuffer: 16 * 1024 * 1024,
    });
    expect(stderr).toBe('');
    expect(stdout).toBe(expected);
  }, 60_000);

  it('refuses the pair when either file is refused, naming each side and path, and prints no report', async () => {
    directory = mkdtempSync(join(tmpdir(), 'gymbro-comparison-'));
    const repeated = join(directory, 'repeated.json');
    writeFileSync(repeated, '{"format": "gymbro.coach-candidate-replies", "version": 1, "candidate": "c", '
      + '"replies": {"meal-timing-exact": "a", "meal-timing-exact": "b"}}');
    const big = join(directory, 'big.json');
    writeFileSync(big, new Uint8Array(CANDIDATE_FILE_LIMIT_BYTES + 1));
    const failure = await run(process.execPath, [SCRIPT, repeated, big], { cwd: root }).catch(error => error);
    expect(failure).toMatchObject({ code: 1, stdout: '' });
    expect(failure.stderr).toBe(`Refused file A (${repeated}): The key "meal-timing-exact" appears more than once in $.replies. `
      + 'JSON.parse would keep only the last copy, so the file is ambiguous; remove the repeat.\n'
      + `Refused file B (${big}): The replies file is ${CANDIDATE_FILE_LIMIT_BYTES + 1} bytes; `
      + `the limit is ${CANDIDATE_FILE_LIMIT_BYTES} bytes (1 MiB).\n`);

    const onlyB = await run(process.execPath, [SCRIPT, EXAMPLE_A, big], { cwd: root }).catch(error => error);
    expect(onlyB).toMatchObject({ code: 1, stdout: '' });
    expect(onlyB.stderr).toMatch(/^Refused file B \(.*big\.json\): The replies file is \d+ bytes; .*\n$/);
  }, 60_000);

  it.each([
    ['no file', []],
    ['one file', [EXAMPLE_A]],
    ['three files', [EXAMPLE_A, EXAMPLE_B, EXAMPLE_A]],
    ['an unknown option', [EXAMPLE_A, EXAMPLE_B, '--out', 'docs/report.md']],
    ['a repeated option', [EXAMPLE_A, EXAMPLE_B, '--write', '--write']],
    ['an option in place of a file', ['--stdin', EXAMPLE_B]],
  ])('refuses %s with the usage line before loading anything', async (_, args) => {
    await expect(run(process.execPath, [SCRIPT, ...args], { cwd: root }))
      .rejects.toMatchObject({ code: 2, stdout: '', stderr: `${USAGE}\n` });
  });
});
