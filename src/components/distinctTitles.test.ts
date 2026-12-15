import { expect, it, vi } from 'vitest';
import { distinctTitles, reuseLastTitles } from './distinctTitles';

it('leaves titles that are already unique unchanged', () => {
  expect(distinctTitles([{ title: 'A', details: ['x'] }, { title: 'B', details: ['x'] }])).toEqual(['A', 'B']);
});

it('adds the fewest leading details that tell titles sharing a base apart', () => {
  expect(distinctTitles([
    { title: 'Body conflict · Dec 1, 2026', details: ['80 kg', 'Waist: 82 cm'] },
    { title: 'Body conflict · Dec 1, 2026', details: ['80 kg', 'Waist: 84 cm'] },
    { title: 'Body conflict · Dec 2, 2026', details: ['80 kg'] },
  ])).toEqual(['Body conflict · Dec 1, 2026 · 80 kg · Waist: 82 cm', 'Body conflict · Dec 1, 2026 · 80 kg · Waist: 84 cm',
    'Body conflict · Dec 2, 2026']);
});

it('gives every title in a colliding group the same number of details', () => {
  expect(distinctTitles([{ title: 'T', details: ['1 kg', 'a'] }, { title: 'T', details: ['2 kg', 'a'] }, { title: 'T', details: ['1 kg', 'b'] }]))
    .toEqual(['T · 1 kg · a', 'T · 2 kg · a', 'T · 1 kg · b']);
});

it('uses every detail when even all of them cannot tell two records apart', () => {
  expect(distinctTitles([{ title: 'T', details: ['1 kg'] }, { title: 'T', details: ['1 kg'] }, { title: 'T', details: [] }]))
    .toEqual(['T · 1 kg', 'T · 1 kg', 'T']);
});

it('reuses the last titles while the conflicts hold the same records, and rebuilds them when one changes', () => {
  const build = vi.fn((conflicts: readonly { key: string; device: object | null; cloud: object | null }[]) => conflicts.map(item => item.key));
  const titlesFor = reuseLastTitles(build);
  const mine = {}, theirs = {};
  const first = titlesFor([{ key: 'workout/a', device: mine, cloud: theirs }]);
  // A choice re-runs the merge, which lists the same records in new conflict objects.
  expect(titlesFor([{ key: 'workout/a', device: mine, cloud: theirs }])).toBe(first);
  expect(build).toHaveBeenCalledTimes(1);
  // A preview after an edit lists a new record object, a different conflict or another number of conflicts.
  titlesFor([{ key: 'workout/a', device: { ...mine }, cloud: theirs }]);
  titlesFor([{ key: 'workout/b', device: { ...mine }, cloud: theirs }]);
  titlesFor([{ key: 'workout/b', device: { ...mine }, cloud: theirs }, { key: 'workout/c', device: null, cloud: theirs }]);
  expect(build).toHaveBeenCalledTimes(4);
});
