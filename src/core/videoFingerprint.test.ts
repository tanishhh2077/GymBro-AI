import { createHash } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { FINGERPRINT_CHUNK_BYTES, VideoFingerprintError, fingerprintVideo } from "./videoFingerprint";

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

describe("fingerprintVideo reads, cancels and fails safely", () => {
  it("never reads a large file whole and never fetches", async () => {
    const data = bytes(9 * MiB, 11);
    const blob = new Blob([data]);
    const whole = vi.spyOn(blob, "arrayBuffer");
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(() => { throw new Error("no fetch"); });
    await fingerprintVideo(blob);
    expect(whole).not.toHaveBeenCalled();
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
  });

  it("stops before reading when already cancelled", async () => {
    const blob = new Blob([bytes(3000, 1)]);
    const slice = vi.spyOn(blob, "slice");
    const whole = vi.spyOn(blob, "arrayBuffer");
    await expect(fingerprintVideo(blob, AbortSignal.abort())).rejects.toMatchObject({ kind: "aborted" });
    expect(slice).not.toHaveBeenCalled();
    expect(whole).not.toHaveBeenCalled();
  });

  it("does not hash when cancelled while reading", async () => {
    const controller = new AbortController();
    const blob = new Blob([bytes(3000, 1)]);
    vi.spyOn(blob, "arrayBuffer").mockImplementation(async () => { controller.abort(); return new ArrayBuffer(3000); });
    const digest = vi.spyOn(globalThis.crypto.subtle, "digest");
    await expect(fingerprintVideo(blob, controller.signal)).rejects.toMatchObject({ kind: "aborted" });
    expect(digest).not.toHaveBeenCalled();
    digest.mockRestore();
  });

  it("gives the same ID without Web Crypto, as when crypto.subtle is missing in a WebView", async () => {
    const small = bytes(3000, 9);
    const large = bytes(9 * MiB + 17, 4);
    const withSubtle = [await fingerprintVideo(new Blob([small])), await fingerprintVideo(new Blob([large]))];
    vi.stubGlobal("crypto", {});
    try {
      const blob = new Blob([large]);
      const whole = vi.spyOn(blob, "arrayBuffer");
      expect(await fingerprintVideo(new Blob([small]))).toBe(withSubtle[0]);
      expect(await fingerprintVideo(blob)).toBe(withSubtle[1]);
      expect(withSubtle).toEqual([expected(small), expected(large)]);
      expect(whole).not.toHaveBeenCalled();
      const controller = new AbortController();
      const cancelled = new Blob([small]);
      vi.spyOn(cancelled, "arrayBuffer").mockImplementation(async () => { controller.abort(); return new ArrayBuffer(3000); });
      await expect(fingerprintVideo(cancelled, controller.signal)).rejects.toMatchObject({ kind: "aborted" });
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("reports a failed read and a failed hash as typed errors", async () => {
    const unreadable = new Blob([bytes(10, 1)]);
    vi.spyOn(unreadable, "arrayBuffer").mockRejectedValue(new Error("revoked"));
    await expect(fingerprintVideo(unreadable)).rejects.toMatchObject({ name: "VideoFingerprintError", kind: "read" });
    const digest = vi.spyOn(globalThis.crypto.subtle, "digest").mockRejectedValue(new Error("OperationError"));
    await expect(fingerprintVideo(new Blob([bytes(10, 1)]))).rejects.toMatchObject({ name: "VideoFingerprintError", kind: "digest" });
    digest.mockRestore();
  });
});
