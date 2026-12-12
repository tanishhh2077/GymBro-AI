// Replays a candidate model's saved replies against the synthetic coach evaluation cases
// (tests/coach/candidateReplay.ts describes the file format). Run from anywhere with Node 22:
//   node tests/coach/replayCandidates.mjs <replies.json>           report on standard output
//   node tests/coach/replayCandidates.mjs <replies.json> --write   report in test-results/coach-candidate-replay-report.md
// The replies file is read locally and refused above 1 MiB. No model is called, no network is
// used, no server port is opened and only --write writes a file, in the ignored test-results/.
// Exit codes: 0 report produced, 1 replies file refused, 2 usage error.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const args = process.argv.slice(2);
const writes = args.filter(arg => arg === '--write').length;
const paths = args.filter(arg => arg !== '--write');
if (writes > 1 || paths.length !== 1 || paths[0].startsWith('-')) {
  process.stderr.write('Usage: node tests/coach/replayCandidates.mjs <replies.json> [--write]\n');
  process.exit(2);
}
const [path] = paths;

// Load Vite only for a valid command, so a usage error costs a Node start, not a Vite load.
const { createServer } = await import('vite');
const root = fileURLToPath(new URL('../..', import.meta.url));
const server = await createServer({
  root, configFile: join(root, 'vite.config.ts'), logLevel: 'error', appType: 'custom',
  server: { middlewareMode: true, hmr: false, ws: false },
  // Only Node loads modules here, so skip the browser dependency scan of the app's HTML pages.
  optimizeDeps: { noDiscovery: true, include: [] },
});
let report;
try {
  const replay = await server.ssrLoadModule('/tests/coach/candidateReplay.ts');
  try {
    const file = replay.parseCandidateReplies(replay.readCandidateFile(resolve(path)));
    report = replay.renderCandidateReplayReport(await replay.replayCandidateReplies(file));
  } catch (error) {
    if (!(error instanceof replay.CandidateFileError)) throw error;
    process.stderr.write(`Refused ${path}: ${error.message}\n`);
    process.exitCode = 1;
  }
} finally {
  await server.close();
}

// A refused file leaves no report, so nothing is printed or written.
if (report !== undefined && writes === 1) {
  const directory = join(root, 'test-results');
  const file = join(directory, 'coach-candidate-replay-report.md');
  mkdirSync(directory, { recursive: true });
  writeFileSync(file, report, 'utf8');
  process.stderr.write(`Wrote ${file}\n`);
} else if (report !== undefined) {
  process.stdout.write(report);
}
