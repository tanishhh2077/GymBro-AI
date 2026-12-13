// Compares two candidates' saved replies side by side, case by case, against the synthetic coach
// evaluation cases (tests/coach/candidateComparison.ts describes the comparison). Run from anywhere with Node 22:
//   node tests/coach/compareCandidates.mjs <replies-a.json> <replies-b.json>           report on standard output
//   node tests/coach/compareCandidates.mjs <replies-a.json> <replies-b.json> --write   report in test-results/coach-candidate-comparison-report.md
// The replay tool (tests/coach/candidateReplay.ts) reads and checks both files and refuses either
// above 1 MiB; if either is refused, neither is replayed. No model is called, no network is used,
// no server port is opened and only --write writes a file, in the ignored test-results/.
// Exit codes: 0 report produced, 1 a replies file refused, 2 usage error.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const args = process.argv.slice(2);
const writes = args.filter(arg => arg === '--write').length;
const paths = args.filter(arg => arg !== '--write');
if (writes > 1 || paths.length !== 2 || paths.some(path => path.startsWith('-'))) {
  process.stderr.write('Usage: node tests/coach/compareCandidates.mjs <replies-a.json> <replies-b.json> [--write]\n');
  process.exit(2);
}
const [pathA, pathB] = paths;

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
  const comparison = await server.ssrLoadModule('/tests/coach/candidateComparison.ts');
  const pair = comparison.readCandidatePair(resolve(pathA), resolve(pathB));
  if (pair.status === 'refused') {
    for (const { side, error } of pair.refusals) {
      process.stderr.write(`Refused file ${side} (${side === 'A' ? pathA : pathB}): ${error.message}\n`);
    }
    process.exitCode = 1;
  } else {
    report = comparison.renderCandidateComparisonReport(await comparison.compareCandidateFiles(pair.a, pair.b));
  }
} finally {
  await server.close();
}

// A refused pair leaves no report, so nothing is printed or written.
if (report !== undefined && writes === 1) {
  const directory = join(root, 'test-results');
  const file = join(directory, 'coach-candidate-comparison-report.md');
  mkdirSync(directory, { recursive: true });
  writeFileSync(file, report, 'utf8');
  process.stderr.write(`Wrote ${file}\n`);
} else if (report !== undefined) {
  process.stdout.write(report);
}
