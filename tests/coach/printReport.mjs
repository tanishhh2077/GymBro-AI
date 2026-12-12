// Prints the synthetic coach evaluation report (tests/coach/report.ts). Run from anywhere with Node 22:
//   node tests/coach/printReport.mjs           report on standard output
//   node tests/coach/printReport.mjs --write   report in test-results/coach-evaluation-report.md (ignored by Git)
// Vite loads the TypeScript module with the app's vite.config.ts, as Vitest does. No server port
// is opened, no model is called and nothing else is written. --write writes UTF-8 bytes directly,
// because shell redirection (Windows PowerShell 5.1 `>`) can re-encode the text.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const args = process.argv.slice(2);
if (args.length > 1 || (args.length === 1 && args[0] !== '--write')) {
  process.stderr.write('Usage: node tests/coach/printReport.mjs [--write]\n');
  process.exit(2);
}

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
  const { renderCoachEvaluationReport } = await server.ssrLoadModule('/tests/coach/report.ts');
  report = await renderCoachEvaluationReport();
} finally {
  await server.close();
}

if (args[0] === '--write') {
  const directory = join(root, 'test-results');
  const file = join(directory, 'coach-evaluation-report.md');
  mkdirSync(directory, { recursive: true });
  writeFileSync(file, report, 'utf8');
  process.stderr.write(`Wrote ${file}\n`);
} else {
  process.stdout.write(report);
}
