import type { FullConfig } from '@playwright/test';
import { setTimeout as sleep } from 'node:timers/promises';

// Playwright's webServer check passes as soon as Vite answers `/`, but Vite
// compiles each module only when it is first requested. With Vitest and busy
// loops loading the PC, the first page.goto('/') (116 requests) took 23 s
// beside 8 loops and passed its 30 s limit beside 14, so the first spec
// timed out. This setup requests every module once, lazy screens included,
// so no test's own timeout pays that one-time compile.
const importedPath = /(?:\bfrom|\bimport)\s*\(?\s*(["'])([^"'\s]+)\1/g;
const scriptSource = /<script\b[^>]*\bsrc=(["'])([^"'\s]+)\1/g;
// Vite rewrites every real import to an absolute path on this server, so a
// relative or other-host specifier is only text, such as React's warning
// `lazy(() => import('./MyComponent'))`. Proxied API paths are never followed.
// Pre-bundled dependency files (/node_modules/.vite/) are already built, so
// asking early compiles nothing. Asked for while Vite was still bundling
// them, Vite kept answering 504 for one chunk for minutes (3 of 5 loaded
// cold runs), so the browser asks for those files itself.
const modulePath = /^\/(?:src\/|@|node_modules\/(?!\.vite\/))/;
// Browsers open six connections per host; asking for more only queues in Vite.
const parallelRequests = 6;
// The crawl (159 modules) took 32-40 s beside Vitest and 14 busy loops with
// an empty node_modules/.vite cache. Past about four times that the PC is too
// busy for the suite's own timeouts, so fail here and say so, not in the
// first test.
const warmUpTimeoutMs = 180_000;

// Vite answers 504 for a module it dropped from its module graph while
// compiling it, which happens when a new dependency bundle makes it reload
// its pages. Start again from the page, as a browser reloads.
const outdatedDependency = 504;
const outdatedRetryMs = 1000;

class OutdatedDependency extends Error {}

/** Requests every module reachable from `/` and returns how many there were. */
export async function warmDevServer(baseURL: string, timeoutMs: number): Promise<number> {
  const origin = new URL(baseURL).origin;
  const signal = AbortSignal.timeout(timeoutMs);
  let outdated: OutdatedDependency | undefined;
  for (;;) {
    try {
      return await crawl(origin, signal, timeoutMs);
    } catch (error) {
      if (outdated && signal.aborted && error instanceof Error) {
        throw new Error(`${error.message} Last restart: ${outdated.message}`, { cause: error });
      }
      if (!(error instanceof OutdatedDependency)) throw error;
      outdated = error;
      console.info(`${error.message} Vite reloaded its dependency bundle; warm-up starts again.`);
      await sleep(outdatedRetryMs, undefined, { signal }).catch((cause: unknown) => {
        throw new Error(`Dev server warm-up did not finish within ${timeoutMs / 1000} s. `
          + `Last restart: ${error.message}`, { cause });
      });
    }
  }
}

async function crawl(origin: string, signal: AbortSignal, timeoutMs: number): Promise<number> {
  const seen = new Set<string>(['/']);
  const queue = ['/'];
  const pending = new Set<string>();

  async function request(path: string) {
    pending.add(path);
    const response = await fetch(origin + path, { signal });
    const body = await response.text();
    pending.delete(path);
    if (!response.ok) {
      const message = `Dev server warm-up: ${path} answered ${response.status}.`;
      throw response.status === outdatedDependency ? new OutdatedDependency(message) : new Error(message);
    }
    for (const pattern of path === '/' ? [scriptSource, importedPath] : [importedPath]) {
      for (const [, , specifier] of body.matchAll(pattern)) {
        if (modulePath.test(specifier) && !seen.has(specifier)) {
          seen.add(specifier);
          queue.push(specifier);
        }
      }
    }
  }

  try {
    // Start a request whenever one finishes, as a browser does: waiting for a
    // whole batch would leave connections idle behind one slow module.
    await new Promise<void>((resolve, reject) => {
      let active = 0;
      let failed = false;
      const pump = () => {
        while (!failed && active < parallelRequests && queue.length) {
          active++;
          request(queue.shift()!).then(() => {
            active--;
            if (active === 0 && queue.length === 0) resolve();
            else pump();
          }, (error: unknown) => {
            failed = true;
            reject(error);
          });
        }
      };
      pump();
    });
  } catch (error) {
    if (!signal.aborted) throw error;
    throw new Error(`Dev server warm-up did not finish within ${timeoutMs / 1000} s: `
      + `${seen.size - pending.size - queue.length} of ${seen.size} modules compiled, `
      + `waiting for ${[...pending].join(', ')}.`, { cause: error });
  }
  return seen.size;
}

export default async function setup(config: FullConfig): Promise<void> {
  const url = config.webServer?.url;
  if (!url) throw new Error('Dev server warm-up needs the webServer url in playwright.config.ts.');
  await warmDevServer(url, warmUpTimeoutMs);
}
