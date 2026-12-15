import { act } from 'react';

/**
 * Waits until `done()` is true, checking first and then every 10 ms. Each
 * pause is its own act() scope because React commits updates, including
 * unmounts, only when a scope ends. When the condition still fails after
 * `timeoutMs` it throws naming `what`, so the test fails with that reason
 * and no polling outlives it. The default stays below Vitest's 5 s test
 * limit; files with a longer limit can wait longer. The clock is
 * performance.now(), which tests that fake Date leave running.
 */
export async function waitUntil(done: () => boolean, what: string, timeoutMs = 4000): Promise<void> {
  const deadline = performance.now() + timeoutMs;
  while (!done()) {
    if (performance.now() > deadline) throw new Error(`Still waiting after ${timeoutMs} ms until ${what}`);
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 10)); });
  }
}
