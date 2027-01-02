// @vitest-environment node
// The parts of "Mistakes that must not come back" in AGENTS.md that a test can catch.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';

const root = fileURLToPath(new URL('../', import.meta.url));
// Every file in the repository, and new ones not committed yet; not build output.
const files = execFileSync('git', ['ls-files', '-co', '--exclude-standard', '-z'], { cwd: root, encoding: 'utf8', maxBuffer: 1 << 26 })
  .split('\0').filter(path => path && existsSync(root + path));
const read = path => readFileSync(root + path, 'utf8');
/** What people see: the app, its page and, once it exists, the landing page. Tests may name what they forbid. */
const shown = files.filter(path => /^(src|site)\/.*\.(ts|tsx|html)$|^index\.html$|^public\/manifest\.webmanifest$/.test(path)
  && !/\.test\.tsx?$/.test(path));
const findings = pattern => shown.flatMap(path => read(path).split('\n')
  .flatMap((line, i) => pattern.test(line) ? [`${path}:${i + 1} ${line.trim().slice(0, 120)}`] : []));

it('looks at the app', () => expect(shown.length).toBeGreaterThan(100));

it('ships only body files that were checked and listed in docs/BODY_FIGURE.md', () => {
  const list = read('docs/BODY_FIGURE.md'), bodies = files.filter(path => /\.(body|figure)$/.test(path));
  expect(bodies.length).toBeGreaterThan(0);
  const unlisted = bodies.filter(path => !list.includes(createHash('sha256').update(readFileSync(root + path)).digest('hex')));
  expect(unlisted, 'Follow "Changing or copying a figure" in docs/BODY_FIGURE.md, then list the new SHA-256').toEqual([]);
});

it('lights muscles red, not pale', () => {
  // The app and the landing page draw lit muscles with this one program.
  const look = read('src/body3d/muscleLook.ts'), reds = look.match(/vec3 flesh=mix\(vec3\(([\d.,]+)\),vec3\(([\d.,]+)\)/)?.slice(1).map(rgb => rgb.split(',').map(Number)) ?? [];
  expect(reds).toHaveLength(2);
  for (const [r, g, b] of reds) expect(r).toBeGreaterThan(3 * Math.max(g, b));
  // Tendons are a dull tan: white and cream ones were turned down.
  const tendon = look.match(/o\.red=mix\(flesh,vec3\(([\d.,]+)\)/)?.[1].split(',').map(Number) ?? [];
  expect(tendon).toHaveLength(3);
  expect(Math.max(...tendon)).toBeLessThan(.25);
});

it('uses no dropped names', () => expect(findings(/\b(narova|genki|vega|gymbro ai(?! app))\b/i).filter(line => !/^src\/core\/names\.ts:/.test(line))).toEqual([]));

it('repeats no line that was turned down for sounding like AI', () =>
  expect(findings(/lived in it your whole life|know your body|body keeps score|now you can read it|the friend who remembers|it learns you|your AI health coach/i)).toEqual([]));

it('is not a game', () => expect(findings(/\b(streaks?|leaderboards?|trophy|trophies|level(led)? up|achievements?)\b/i)).toEqual([]));
