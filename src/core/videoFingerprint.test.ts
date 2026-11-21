import { createHash } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { FINGERPRINT_CHUNK_BYTES, VideoFingerprintError, fingerprintVideo, fingerprintVideoUrl } from "./videoFingerprint";

const MiB = 1024 * 1024;

function bytes(length: number, seed: number): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(new ArrayBuffer(length));
  for (let i = 0; i < length; i++) out[i] = (i * 31 + seed) % 251;
  return out;
}

// Independent reference: SHA-256 over "<size>\n", then the first and last chunk
// (or the whole file once when it is no longer than two chunks).
function expected(data: Uint8Array): string {
  const h = createHash("sha256").update(`${data.length}\n`);
  if (data.length <= 2 * FINGERPRINT_CHUNK_BYTES) h.update(data);
  else h.update(data.subarray(0, FINGERPRINT_CHUNK_BYTES)).update(data.subarray(data.length - FINGERPRINT_CHUNK_BYTES));
  return `vid-${h.digest("hex").slice(0, 12)}`;
}

describe("fingerprintVideo", () => {
  it("uses 4 MiB chunks", () => {
    expect(FINGERPRINT_CHUNK_BYTES).toBe(4 * MiB);
  });

  it("hashes a small file whole and gives the same ID for the same bytes", async () => {
    const data = bytes(3000, 7);
    const id = await fingerprintVideo(new Blob([data]));
    expect(id).toBe(expected(data));
    expect(await fingerprintVideo(new Blob([data.slice()]))).toBe(id);
    expect(id).toMatch(/^vid-[0-9a-f]{12}$/);
  });

  it("gives a different ID when one byte or the length differs", async () => {
    const data = bytes(3000, 7);
    const changed = data.slice();
    changed[1500] ^= 1;
    const a = await fingerprintVideo(new Blob([data]));
    expect(await fingerprintVideo(new Blob([changed]))).not.toBe(a);
    expect(await fingerprintVideo(new Blob([data.subarray(0, 2999)]))).not.toBe(a);
  });

  it("reads only the first and last 4 MiB of a large file", async () => {
    const data = bytes(9 * MiB + 123, 3);
    const blob = new Blob([data]);
    const slice = vi.spyOn(blob, "slice");
    const id = await fingerprintVideo(blob);
    expect(id).toBe(expected(data));
    expect(slice.mock.calls).toEqual([[0, 4 * MiB], [blob.size - 4 * MiB, blob.size]]);
  });

  it("ignores the middle of a large file (the documented limit)", async () => {
    const data = bytes(9 * MiB, 5);
    const middle = data.slice();
    middle[Math.floor(data.length / 2)] ^= 1;
    expect(await fingerprintVideo(new Blob([middle]))).toBe(await fingerprintVideo(new Blob([data])));
  });

  it("refuses an empty file with a typed error", async () => {
    await expect(fingerprintVideo(new Blob([]))).rejects.toMatchObject({ name: "VideoFingerprintError", kind: "empty" });
    await expect(fingerprintVideo(new Blob([]))).rejects.toBeInstanceOf(VideoFingerprintError);
  });

  it("refuses a value that is not a file", async () => {
    await expect(fingerprintVideo("video.mp4" as unknown as Blob)).rejects.toMatchObject({ kind: "invalid" });
  });
});

describe("fingerprintVideoUrl", () => {
  it("reads the clip's local object URL into a Blob and fingerprints it", async () => {
    const data = bytes(2048, 9);
    // jsdom's Blob cannot back Node's Response, so only blob() is provided.
    const fetchImpl = vi.fn(async () => ({ blob: async () => new Blob([data]) }) as Response);
    expect(await fingerprintVideoUrl("blob:local/clip", fetchImpl)).toBe(expected(data));
    expect(fetchImpl).toHaveBeenCalledWith("blob:local/clip");
  });

  it("only reads local object URLs, never the network", async () => {
    const fetchImpl = vi.fn();
    await expect(fingerprintVideoUrl("https://example.com/v.mp4", fetchImpl)).rejects.toMatchObject({ kind: "invalid" });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("reports a failed read as a typed error", async () => {
    const fetchImpl = vi.fn(async () => { throw new TypeError("revoked"); });
    await expect(fingerprintVideoUrl("blob:local/gone", fetchImpl)).rejects.toMatchObject({ kind: "read" });
  });
});
