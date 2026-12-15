/**
 * Titles for a list of records in which two records can share a title, such as two body log entries from one day.
 * A title that is already unique stays short; titles that share one base get the fewest leading details that tell
 * them apart, the same number for each so the group reads alike. Records whose details are all equal keep every
 * detail and still match, because nothing shown can separate them.
 */
export function distinctTitles(items: readonly { readonly title: string; readonly details: readonly string[] }[]): string[] {
  const join = (item: (typeof items)[number], count: number) => [item.title, ...item.details.slice(0, count)].join(' · ');
  const groups = new Map<string, (typeof items)[number][]>();
  for (const item of items) groups.set(item.title, [...(groups.get(item.title) ?? []), item]);
  const counts = new Map<string, number>();
  for (const [title, group] of groups) {
    if (group.length === 1) { counts.set(title, 0); continue; }
    const most = Math.max(...group.map(item => item.details.length));
    let count = 1;
    while (count < most && new Set(group.map(item => join(item, count))).size < group.length) count++;
    counts.set(title, count);
  }
  return items.map(item => join(item, counts.get(item.title)!));
}
