/**
 * A short ID derived from a video file's own bytes, so phones labeling the same
 * copied video suggest the same recording ID without anyone typing it.
 *
 * Only the size and the first and last 4 MiB are hashed, so a long clip is never
 * read whole into memory. Two different files that share their size and both
 * end chunks would get the same ID; a re-encoded or trimmed copy (some messaging
 * apps re-encode video) gets a different one. Nothing is stored or sent.
 */

export const FINGERPRINT_CHUNK_BYTES = 4 * 1024 * 1024;

export type VideoFingerprintErrorKind = "invalid" | "empty" | "read" | "unavailable";

export class VideoFingerprintError extends Error {
  readonly kind: VideoFingerprintErrorKind;
  constructor(kind: VideoFingerprintErrorKind, message: string) {
    super(message);
    this.name = "VideoFingerprintError";
    this.kind = kind;
  }
}

export async function fingerprintVideo(file: Blob): Promise<string> {
  if (!(file instanceof Blob)) throw new VideoFingerprintError("invalid", "Expected a video file.");
  if (file.size === 0) throw new VideoFingerprintError("empty", "The video file is empty.");
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) throw new VideoFingerprintError("unavailable", "This device cannot compute a file fingerprint here.");

  const parts: Blob[] = file.size <= 2 * FINGERPRINT_CHUNK_BYTES
    ? [file]
    : [file.slice(0, FINGERPRINT_CHUNK_BYTES), file.slice(file.size - FINGERPRINT_CHUNK_BYTES, file.size)];
  let buffers: ArrayBuffer[];
  try {
    buffers = await Promise.all(parts.map((p) => p.arrayBuffer()));
  } catch {
    throw new VideoFingerprintError("read", "The video file could not be read.");
  }
  const header = new TextEncoder().encode(`${file.size}\n`);
  const input = new Uint8Array(header.length + buffers.reduce((n, b) => n + b.byteLength, 0));
  input.set(header, 0);
  let offset = header.length;
  for (const b of buffers) {
    input.set(new Uint8Array(b), offset);
    offset += b.byteLength;
  }
  const digest = new Uint8Array(await subtle.digest("SHA-256", input));
  return `vid-${Array.from(digest.subarray(0, 6), (x) => x.toString(16).padStart(2, "0")).join("")}`;
}

/** Fingerprints a clip through its local object URL; never fetches a remote URL. */
export async function fingerprintVideoUrl(
  url: string,
  fetchImpl: (url: string) => Promise<Response> = (u) => fetch(u),
): Promise<string> {
  if (typeof url !== "string" || !url.startsWith("blob:")) {
    throw new VideoFingerprintError("invalid", "Only a local video can be fingerprinted.");
  }
  let blob: Blob;
  try {
    blob = await (await fetchImpl(url)).blob();
  } catch {
    throw new VideoFingerprintError("read", "The video file could not be read.");
  }
  return fingerprintVideo(blob);
}
