// @vitest-environment node
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';

const root = fileURLToPath(new URL('../', import.meta.url));
const TEXT = /\.(ts|tsx|js|mjs|css|html|json|md)$/;

function* files(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) yield* files(path);
    else if (TEXT.test(entry.name)) yield path;
  }
}

// Vite serves source as UTF-8. A byte saved in a Windows code page (for example
// 0x85 for "…") reaches the phone as a replacement character in visible text.
// Reading about 460 files waits on the disk and the virus scanner, which other
// processes also load: 0.06-0.94 s alone and 0.19-4.84 s in loaded full runs
// (the slowest was the first full run in a fresh worktree), hence 15 s.
it('keeps every app source file valid UTF-8', () => {
  const decoder = new TextDecoder('utf-8', { fatal: true });
  const invalid = [];
  for (const dir of ['src', 'scripts', 'tests', 'index.html'].map((p) => join(root, p))) {
    const list = dir.endsWith('.html') ? [dir] : files(dir);
    for (const path of list) {
      try {
        decoder.decode(readFileSync(path));
      } catch {
        invalid.push(relative(root, path));
      }
    }
  }
  expect(invalid).toEqual([]);
}, 15_000);
