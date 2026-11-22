import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { Sha256 } from './sha256';

const hex = (bytes: Uint8Array) => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
const ascii = (text: string) => new TextEncoder().encode(text);

// FIPS 180-4 / NIST CAVP example vectors.
describe('Sha256', () => {
  it.each([
    ['', 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855'],
    ['abc', 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'],
    ['abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq',
      '248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1'],
  ])('hashes %j to the NIST value', (text, expected) => {
    expect(hex(new Sha256().update(ascii(text)).digest())).toBe(expected);
  });

  it('hashes one million "a" fed in uneven chunks to the NIST value', () => {
    const hash = new Sha256();
    const chunk = new Uint8Array(997).fill(0x61);
    let left = 1_000_000;
    while (left > 0) {
      const n = Math.min(left, chunk.length);
      hash.update(chunk.subarray(0, n));
      left -= n;
    }
    expect(hex(hash.digest())).toBe('cdc76e5c9914fb9281a1c7e284d73e67f1809a48a497200e046d39ccc7112cd0');
  });

  it('gives the same digest however the input is split, including at block edges', () => {
    const data = new Uint8Array(300).map((_, i) => (i * 37) & 0xff);
    const whole = hex(new Sha256().update(data).digest());
    for (const cut of [1, 55, 56, 63, 64, 65, 128, 299]) {
      expect(hex(new Sha256().update(data.subarray(0, cut)).update(data.subarray(cut)).digest())).toBe(whole);
    }
  });

  // Every padding case (55, 56, 63, 64 bytes and beyond) against an independent implementation.
  it('matches Node crypto for every length from 0 to 130 bytes', () => {
    const data = new Uint8Array(130).map((_, i) => (i * 101 + 7) & 0xff);
    for (let n = 0; n <= data.length; n++) {
      const part = data.subarray(0, n);
      expect(hex(new Sha256().update(part).digest())).toBe(createHash('sha256').update(part).digest('hex'));
    }
  });

  it('refuses more input after the digest', () => {
    const hash = new Sha256();
    hash.digest();
    expect(() => hash.update(ascii('x'))).toThrow();
  });
});
