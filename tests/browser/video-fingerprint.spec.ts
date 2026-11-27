import { createHash } from 'node:crypto';
import { test, expect } from '@playwright/test';

test('real worker matches Web Crypto and Node SHA-256 with bounded slice reads', async ({ page }) => {
  await page.goto('/');
  const sizes = [1, 3000, 8 * 1024 * 1024, 9 * 1024 * 1024 + 17];
  const result = await page.evaluate(async (lengths) => {
    const path = '/src/core/videoFingerprint.ts';
    const { fingerprintVideo } = await import(path) as typeof import('../../src/core/videoFingerprint');
    const results = [];
    const originalCrypto = globalThis.crypto;
    for (const length of lengths) {
      const data = new Uint8Array(length);
      for (let i = 0; i < length; i++) data[i] = (i * 31 + 9) % 251;
      const blob = new Blob([data]);
      Object.defineProperty(globalThis, 'crypto', { value: originalCrypto, configurable: true });
      const native = await fingerprintVideo(blob);
      Object.defineProperty(globalThis, 'crypto', { value: {}, configurable: true });
      const slices: (number | undefined)[][] = [];
      if (length > 8 * 1024 * 1024) {
        blob.arrayBuffer = async () => { throw new Error('whole-file read'); };
        const slice = blob.slice.bind(blob);
        blob.slice = (start, end) => { slices.push([start, end]); return slice(start, end); };
      }
      results.push({ native, fallback: await fingerprintVideo(blob), slices });
    }
    return results;
  }, sizes);
  for (const [index, length] of sizes.entries()) {
    const data = new Uint8Array(length);
    for (let i = 0; i < length; i++) data[i] = (i * 31 + 9) % 251;
    const hash = createHash('sha256').update(`${length}\n`);
    if (length <= 8 * 1024 * 1024) hash.update(data);
    else hash.update(data.subarray(0, 4 * 1024 * 1024)).update(data.subarray(length - 4 * 1024 * 1024));
    const digest = hash.digest('hex').slice(0, 12);
    expect(result[index].native).toBe(`vid-${digest}`);
    expect(result[index].fallback).toBe(`vid-${digest}`);
  }
  expect(result[3].slices).toEqual([[0, 4 * 1024 * 1024], [sizes[3] - 4 * 1024 * 1024, sizes[3]]]);
});

test('fallback hashes locally without blocking timers and cancels during hashing', async ({ page }) => {
  await page.goto('/');
  const result = await page.evaluate(async () => {
    const path = '/src/core/videoFingerprint.ts';
    const { fingerprintVideo } = await import(path) as typeof import('../../src/core/videoFingerprint');
    Object.defineProperty(globalThis, 'crypto', { value: {}, configurable: true });
    const small = await fingerprintVideo(new Blob([new Uint8Array([1, 2, 3])]));
    const data = new Uint8Array(8 * 1024 * 1024).fill(42);
    const blob = new Blob([data]);
    // Eliminate asynchronous disk reads: the timer must run during hashing.
    blob.arrayBuffer = async () => data.buffer.slice(0);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 0);
    let kind: string | undefined;
    try {
      await fingerprintVideo(blob, controller.signal);
    } catch (error) {
      kind = (error as { kind: string }).kind;
    } finally {
      clearTimeout(timer);
    }
    return { small, kind };
  });
  const digest = createHash('sha256').update('3\n').update(new Uint8Array([1, 2, 3])).digest('hex').slice(0, 12);
  expect(result.small).toBe(`vid-${digest}`);
  expect(result.kind).toBe('aborted');
});
