/**
 * A short ID derived from a video file's own bytes, so phones labeling the same
 * copied video suggest the same recording ID without anyone typing it.
 *
 * Only the size and the first and last 4 MiB are hashed, read as slices of the
 * selected file, so a long clip is never read whole into memory. Two different
 * files that share their size and both end chunks would get the same ID; a
 * re-encoded or trimmed copy (some messaging apps re-encode video) gets a
 * different one. Nothing is stored or sent.
 */

import { Sha256 } from "./sha256";

export const FINGERPRINT_CHUNK_BYTES = 4 * 1024 * 1024;

export type VideoFingerprintErrorKind = "invalid" | "empty" | "read" | "digest" | "aborted";

export class VideoFingerprintError extends Error {
  readonly kind: VideoFingerprintErrorKind;
  constructor(kind: VideoFingerprintErrorKind, message: string) {
    super(message);
    this.name = "VideoFingerprintError";
    this.kind = kind;
  }
}

function throwIfAborted(signal: AbortSignal | undefined): void {
  if (signal?.aborted) throw new VideoFingerprintError("aborted", "The fingerprint was cancelled.");
}

export async function fingerprintVideo(file: Blob, signal?: AbortSignal): Promise<string> {
  if (!(file instanceof Blob)) throw new VideoFingerprintError("invalid", "Expected a video file.");
  if (file.size === 0) throw new VideoFingerprintError("empty", "The video file is empty.");
  // A WebView whose page is not a secure context has no crypto.subtle; the
  // local worker then gives the same digest without blocking the UI thread.
  const subtle = globalThis.crypto?.subtle;
  throwIfAborted(signal);

  const parts: Blob[] = file.size <= 2 * FINGERPRINT_CHUNK_BYTES
    ? [file]
    : [file.slice(0, FINGERPRINT_CHUNK_BYTES), file.slice(file.size - FINGERPRINT_CHUNK_BYTES, file.size)];
  let buffers: ArrayBuffer[];
  try {
    buffers = await Promise.all(parts.map((p) => p.arrayBuffer()));
  } catch {
    throw new VideoFingerprintError("read", "The video file could not be read.");
  }
  throwIfAborted(signal);
  const header = new TextEncoder().encode(`${file.size}\n`);
  if (!subtle) {
    try {
      return idFrom(await fallbackDigest(header, buffers, signal));
    } catch (error) {
      if (!(error instanceof WorkerUnavailable)) throw error;
    }
    // The worker could not start or failed; its buffers may have been transferred
    // away, so re-read the same slices and hash them here (blocking, same ID).
    throwIfAborted(signal);
    const hash = new Sha256().update(header);
    try {
      for (const part of parts) hash.update(new Uint8Array(await part.arrayBuffer()));
    } catch {
      throw new VideoFingerprintError("read", "The video file could not be read.");
    }
    throwIfAborted(signal);
    return idFrom(hash.digest());
  }
  const input = new Uint8Array(header.length + buffers.reduce((n, b) => n + b.byteLength, 0));
  input.set(header, 0);
  let offset = header.length;
  for (const b of buffers) {
    input.set(new Uint8Array(b), offset);
    offset += b.byteLength;
  }
  let digest: Uint8Array;
  try {
    digest = new Uint8Array(await subtle.digest("SHA-256", input));
  } catch {
    throw new VideoFingerprintError("digest", "The video file's fingerprint could not be computed.");
  }
  throwIfAborted(signal);
  return idFrom(digest);
}

function idFrom(digest: Uint8Array): string {
  return `vid-${Array.from(digest.subarray(0, 6), (x) => x.toString(16).padStart(2, "0")).join("")}`;
}

// Internal signal that hashing must continue without a worker.
class WorkerUnavailable extends Error {}

// A worker owns this one hash. Termination can interrupt synchronous SHA-256;
// an abort message could not be handled until that hash had already finished.
function fallbackDigest(header: Uint8Array, buffers: ArrayBuffer[], signal?: AbortSignal): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    let worker: Worker | undefined;
    let settled = false;
    const finish = (result: Uint8Array | Error) => {
      if (settled) return;
      settled = true;
      signal?.removeEventListener("abort", abort);
      if (worker) {
        worker.onmessage = null;
        worker.onerror = null;
        worker.onmessageerror = null;
        worker.terminate();
      }
      if (result instanceof Error) reject(result);
      else resolve(result);
    };
    const abort = () => finish(new VideoFingerprintError("aborted", "The fingerprint was cancelled."));
    const fail = () => finish(new VideoFingerprintError("digest", "The video file's fingerprint could not be computed."));
    const unavailable = () => finish(new WorkerUnavailable());
    if (signal?.aborted) { abort(); return; }
    try {
      worker = new Worker(new URL("./videoFingerprint.worker.ts", import.meta.url), { type: "module" });
      worker.onmessage = (event: MessageEvent<unknown>) => {
        if (event.data instanceof Uint8Array && event.data.length === 32) finish(event.data);
        else fail();
      };
      worker.onerror = unavailable;
      worker.onmessageerror = fail;
      signal?.addEventListener("abort", abort, { once: true });
      // Transfer the bounded slices instead of copying another 8 MiB to the worker.
      worker.postMessage({ header, buffers }, buffers);
    } catch {
      unavailable();
    }
  });
}
