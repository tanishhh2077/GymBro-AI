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

  it.each(['onerror', 'onmessageerror'] as const)('maps %s to a typed error and releases resources', async (event) => {
    const { promise, worker } = await start();
    worker[event]?.(new Event('error'));
    await expect(promise).rejects.toMatchObject({ name: 'VideoFingerprintError', kind: 'digest' });
    expect(worker.terminate).toHaveBeenCalledOnce();
  });

  it('rejects malformed worker output', async () => {
    const { promise, worker } = await start();
    worker.onmessage?.(new MessageEvent('message', { data: new Uint8Array(2) }));
    await expect(promise).rejects.toMatchObject({ kind: 'digest' });
    expect(worker.terminate).toHaveBeenCalledOnce();
  });

  it('maps construction failure to a typed error', async () => {
    vi.stubGlobal('Worker', class { constructor() { throw new Error('unavailable'); } });
    await expect(fingerprintVideo(new Blob(['abc']))).rejects.toMatchObject({ kind: 'digest' });
  });

  it('maps transfer failure to a typed error and terminates', async () => {
    vi.stubGlobal('Worker', class extends ControlledWorker {
      postMessage = vi.fn(() => { throw new Error('DataCloneError'); });
    });
    await expect(fingerprintVideo(new Blob(['abc']))).rejects.toMatchObject({ kind: 'digest' });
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
