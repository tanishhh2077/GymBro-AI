import { defineConfig } from '@playwright/test';
import process from 'node:process';

// Pinned 1.64.1 supports this switch for automatic ARIA error snapshots.
// Recheck it on runner upgrades. This suite still permits only fixed patterns.
process.env.PLAYWRIGHT_NO_COPY_PROMPT = '1';

// npm names the running script in npm_lifecycle_event on every platform, so
// `npm run test:browser:webkit` opts in without a shell-specific VAR=1 prefix.
const webkit = process.env.npm_lifecycle_event === 'test:browser:webkit';

export default defineConfig({
  testDir: './tests/browser',
  testMatch: '**/*.spec.ts',
  // Fixture checksums first; then compile the app once, after the webServer
  // is up, so the first spec's 30 s page.goto does not pay a cold compile.
  globalSetup: ['./tests/browser/verify-fixtures.ts', './tests/browser/warm-dev-server.ts'],
  fullyParallel: false,
  workers: 1,
  retries: 0,
  forbidOnly: true,
  timeout: 360_000,
  // The whole suite takes 9 to over 15 minutes on GitHub, and longer on a machine with fewer cores.
  globalTimeout: 2_100_000,
  expect: { timeout: 10_000 },
  reporter: 'list',
  // Keep browser cleanup from deleting sibling Android reports.
  outputDir: './test-results/browser',
  preserveOutput: 'never',
  use: {
    actionTimeout: 10_000,
    navigationTimeout: 30_000,
    baseURL: 'http://127.0.0.1:4179',
    // Narrower than the laptop Home (src/desk), which has its own spec; the others test the phone's screens.
    viewport: { width: 1000, height: 800 },
    trace: 'off',
    video: 'off',
    screenshot: 'off',
    serviceWorkers: 'block',
  },
  projects: [
    { name: 'chromium', use: { browserName: 'chromium' } },
    // WebKit is the iPhone app's engine. Playwright's Windows WebKit build
    // cannot decode the H.264 fixtures, so tests tagged @h264 stay Chromium-only.
    ...(webkit ? [{ name: 'webkit', use: { browserName: 'webkit' as const }, grepInvert: /@h264/ }] : []),
  ],
  webServer: {
    command: 'npm run dev -- --host 127.0.0.1 --port 4179 --strictPort',
    url: 'http://127.0.0.1:4179',
    reuseExistingServer: false,
    // A one-time start, not a test: with the PC loaded, npm and Vite took
    // over 30 s to answer `/` in 1 of 5 runs. A server that never starts
    // still fails here.
    timeout: 120_000,
  },
});
