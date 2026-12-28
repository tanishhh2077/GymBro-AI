/**
 * Opens deflate-compressed data (RFC 1951). Safari has this built in from 16.4, and the app supports iOS 15, so
 * older phones use the reader below. Both give the same bytes.
 */
export async function inflate(packed: Uint8Array<ArrayBuffer>, size: number): Promise<Uint8Array> {
  if (typeof DecompressionStream === 'function') {
    let stream: DecompressionStream | undefined;
    // Some versions have the class without the raw format.
    try { stream = new DecompressionStream('deflate-raw'); } catch { stream = undefined; }
    if (stream) {
      const bytes = new Uint8Array(await new Response(new Blob([packed]).stream().pipeThrough(stream)).arrayBuffer());
      if (bytes.length !== size) throw new Error('The packed data is incomplete.');
      return bytes;
    }
  }
  return inflateHere(packed, size);
}

const CODE_ORDER = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];

interface CodeTable { entries: Uint16Array; mask: number; longest: number }

/** One lookup table for a set of code lengths; an entry holds the symbol and how many bits its code used. */
function codeTable(lengths: ArrayLike<number>): CodeTable {
  const counts = new Uint16Array(17), next = new Uint16Array(17);
  let longest = 1;
  for (let i = 0; i < lengths.length; i++) if (lengths[i]) { counts[lengths[i]]++; longest = Math.max(longest, lengths[i]); }
  for (let l = 1; l < 16; l++) next[l + 1] = (next[l] + counts[l]) << 1;
  const entries = new Uint16Array(1 << longest);
  for (let symbol = 0; symbol < lengths.length; symbol++) {
    const length = lengths[symbol];
    if (!length) continue;
    const code = next[length]++;
    let reversed = 0;
    for (let i = 0; i < length; i++) reversed |= ((code >> i) & 1) << (length - 1 - i);
    for (; reversed < entries.length; reversed += 1 << length) entries[reversed] = (symbol << 4) | length;
  }
  return { entries, mask: (1 << longest) - 1, longest };
}

/** Base value and extra bits for each length or distance code. */
function ranges(first: number, group: number) {
  const base: number[] = [], extra: number[] = [];
  for (let code = 0, value = first; code < 30; code++) {
    const bits = Math.max(0, (code >> group) - 1);
    base.push(value); extra.push(bits); value += 1 << bits;
  }
  return { base, extra };
}

export function inflateHere(packed: Uint8Array, size: number): Uint8Array {
  const out = new Uint8Array(size);
  let at = 0, input = 0, buffer = 0, held = 0;
  const bits = (count: number) => {
    while (held < count) {
      if (input >= packed.length) throw new Error('The packed data is incomplete.');
      buffer |= packed[input++] << held; held += 8;
    }
    const value = buffer & ((1 << count) - 1);
    buffer >>>= count; held -= count;
    return value;
  };
  const symbol = (table: CodeTable) => {
    while (held < table.longest && input < packed.length) { buffer |= packed[input++] << held; held += 8; }
    const entry = table.entries[buffer & table.mask], length = entry & 15;
    if (!length || length > held) throw new Error('The packed data is damaged.');
    buffer >>>= length; held -= length;
    return entry >> 4;
  };
  const lengths = ranges(3, 2), distances = ranges(1, 1);
  lengths.base[28] = 258; lengths.extra[28] = 0;
  for (let last = 0; !last;) {
    last = bits(1);
    const kind = bits(2);
    if (kind === 3) throw new Error('The packed data is damaged.');
    if (kind === 0) {
      input -= held >> 3; buffer = held = 0;
      const count = packed[input] | (packed[input + 1] << 8);
      input += 4;
      if (input + count > packed.length || at + count > size) throw new Error('The packed data is incomplete.');
      out.set(packed.subarray(input, input + count), at); input += count; at += count;
      continue;
    }
    let literals: CodeTable, copies: CodeTable;
    if (kind === 1) {
      literals = codeTable([...Array<number>(144).fill(8), ...Array<number>(112).fill(9), ...Array<number>(24).fill(7), ...Array<number>(8).fill(8)]);
      copies = codeTable(Array<number>(30).fill(5));
    } else {
      const literalCount = bits(5) + 257, copyCount = bits(5) + 1, codeCount = bits(4) + 4, codes = new Uint8Array(19);
      for (let i = 0; i < codeCount; i++) codes[CODE_ORDER[i]] = bits(3);
      const table = codeTable(codes), all = new Uint8Array(literalCount + copyCount);
      for (let i = 0; i < all.length;) {
        const value = symbol(table);
        if (value < 16) { all[i++] = value; continue; }
        const repeat = value === 16 ? 3 + bits(2) : value === 17 ? 3 + bits(3) : 11 + bits(7);
        all.fill(value === 16 ? all[i - 1] : 0, i, i + repeat); i += repeat;
      }
      literals = codeTable(all.subarray(0, literalCount)); copies = codeTable(all.subarray(literalCount));
    }
    for (;;) {
      const value = symbol(literals);
      if (value === 256) break;
      if (value < 256) { if (at >= size) throw new Error('The packed data is damaged.'); out[at++] = value; continue; }
      const length = lengths.base[value - 257] + bits(lengths.extra[value - 257]);
      const code = symbol(copies), distance = distances.base[code] + bits(distances.extra[code]);
      if (distance > at || at + length > size) throw new Error('The packed data is damaged.');
      for (let i = 0; i < length; i++, at++) out[at] = out[at - distance];
    }
  }
  if (at !== size) throw new Error('The packed data is incomplete.');
  return out;
}
