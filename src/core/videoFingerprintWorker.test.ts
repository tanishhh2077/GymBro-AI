import { createHash } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fingerprintVideo } from './videoFingerprint';

// jsdom cannot start module workers. Control only the worker boundary here;
// the browser regression runs the actual worker and SHA-256 implementation.
class ControlledWorker {
  static instances: ControlledWorker[] = [];
  onmessage: ((event: MessageEvent) => void) | null = null;
  onerror: ((event: Event) => void) | null = null;
  onmessageerror: ((event: Event) => void) | null = null;
  postMessage = vi.fn();
  terminate = vi.fn();
  constructor() { ControlledWorker.instances.push(this); }
}

// What the in-thread fallback must return for the 3-byte test file.
const expectedId = (bytes: Uint8Array) =>
  `vid-${createHash('sha256').update(`${bytes.length}
`).update(bytes).digest('hex').slice(0, 12)}`;

async function start(signal?: AbortSignal) {
  const promise = fingerprintVideo(new Blob([new Uint8Array([1, 2, 3])]), signal);
  await vi.waitFor(() => expect(ControlledWorker.instances).toHaveLength(1));
  return { promise, worker: ControlledWorker.instances[0] };
}

beforeEach(() => {
  ControlledWorker.instances = [];
  vi.stubGlobal('crypto', {});
  vi.stubGlobal('Worker', ControlledWorker);
});
afterEach(() => vi.unstubAllGlobals());

describe('fallback worker lifecycle', () => {
  it('transfers only sampled buffers, accepts a digest and releases the worker', async () => {
    const { promise, worker } = await start();
    const [message, transfer] = worker.postMessage.mock.calls[0];
    expect(message.header).toEqual(new TextEncoder().encode('3\n'));
    expect(message.buffers.map((b: ArrayBuffer) => Array.from(new Uint8Array(b)))).toEqual([[1, 2, 3]]);
    expect(transfer).toEqual(message.buffers);
    worker.onmessage?.(new MessageEvent('message', { data: new Uint8Array(32).fill(0xab) }));
    await expect(promise).resolves.toBe('vid-abababababab');
    expect(worker.terminate).toHaveBeenCalledOnce();
    expect(worker.onmessage).toBeNull();
    expect(worker.onerror).toBeNull();
    expect(worker.onmessageerror).toBeNull();
  });

  it('terminates in-flight hashing on cancellation and ignores a queued result', async () => {
    const controller = new AbortController();
    const { promise, worker } = await start(controller.signal);
    const lateMessage = worker.onmessage;
    controller.abort();
    await expect(promise).rejects.toMatchObject({ name: 'VideoFingerprintError', kind: 'aborted' });
    lateMessage?.(new MessageEvent('message', { data: new Uint8Array(32) }));
    expect(worker.terminate).toHaveBeenCalledOnce();
  });

  // A worker that fails to load or crashes must not cost the ID: the same bytes
  // are re-read (the first copies were transferred) and hashed in-thread.
  it('falls back to in-thread hashing when the worker errors, and releases it', async () => {
    const { promise, worker } = await start();
    worker.onerror?.(new Event('error'));
    await expect(promise).resolves.toBe(expectedId(new Uint8Array([1, 2, 3])));
    expect(worker.terminate).toHaveBeenCalledOnce();
  });

  it('maps onmessageerror to a typed error and releases resources', async () => {
    const { promise, worker } = await start();
    worker.onmessageerror?.(new Event('messageerror'));
    await expect(promise).rejects.toMatchObject({ name: 'VideoFingerprintError', kind: 'digest' });
    expect(worker.terminate).toHaveBeenCalledOnce();
  });

  it('still honours cancellation during the in-thread fallback', async () => {
    const controller = new AbortController();
    const { promise, worker } = await start(controller.signal);
    controller.abort();
    worker.onerror?.(new Event('error'));
    await expect(promise).rejects.toMatchObject({ kind: 'aborted' });
  });

  it('rejects malformed worker output', async () => {
    const { promise, worker } = await start();
    worker.onmessage?.(new MessageEvent('message', { data: new Uint8Array(2) }));
    await expect(promise).rejects.toMatchObject({ kind: 'digest' });
    expect(worker.terminate).toHaveBeenCalledOnce();
  });

  it('hashes in-thread when no worker can be constructed', async () => {
    vi.stubGlobal('Worker', class { constructor() { throw new Error('unavailable'); } });
    await expect(fingerprintVideo(new Blob(['abc']))).resolves.toBe(expectedId(new TextEncoder().encode('abc')));
  });

  it('hashes in-thread when Worker does not exist at all', async () => {
    vi.stubGlobal('Worker', undefined);
    await expect(fingerprintVideo(new Blob(['abc']))).resolves.toBe(expectedId(new TextEncoder().encode('abc')));
  });

  it('hashes in-thread after a transfer failure and terminates the worker', async () => {
    vi.stubGlobal('Worker', class extends ControlledWorker {
      postMessage = vi.fn(() => { throw new Error('DataCloneError'); });
    });
    await expect(fingerprintVideo(new Blob(['abc']))).resolves.toBe(expectedId(new TextEncoder().encode('abc')));
    expect(ControlledWorker.instances[0].terminate).toHaveBeenCalledOnce();
  });

  it('does not create a worker when already cancelled', async () => {
    await expect(fingerprintVideo(new Blob(['abc']), AbortSignal.abort())).rejects.toMatchObject({ kind: 'aborted' });
    expect(ControlledWorker.instances).toHaveLength(0);
  });

  it('does not create a worker when cancelled while reading', async () => {
    const controller = new AbortController();
    const blob = new Blob(['abc']);
    vi.spyOn(blob, 'arrayBuffer').mockImplementation(async () => {
      controller.abort();
      return new ArrayBuffer(3);
    });
    await expect(fingerprintVideo(blob, controller.signal)).rejects.toMatchObject({ kind: 'aborted' });
    expect(ControlledWorker.instances).toHaveLength(0);
  });
});
