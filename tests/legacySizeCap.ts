interface LegacyRecord {
  name: string;
  exercises: { name: string; sets: unknown[] }[];
}

/** Build a real legacy library without repeatedly serializing its growing history. */
export function fillLegacySizeCap<T extends { history: LegacyRecord[] }>(full: T, record: (index: number) => T['history'][number]) {
  let length = JSON.stringify(full).length;
  while (length < 1_000_000) {
    const added = record(full.history.length);
    length += JSON.stringify(added).length + (full.history.length ? 1 : 0);
    full.history.push(added);
  }
  const last = full.history[full.history.length - 1];
  while (length > 1_000_000) {
    const sets = last.exercises[0].sets;
    if (sets.length <= 1) throw new Error('Fixture cannot reach the cap by trimming the last record.');
    length -= JSON.stringify(sets.pop()).length + 1;
  }
  for (const target of [last, last.exercises[0]]) {
    const padding = Math.min(80 - target.name.length, 1_000_000 - length);
    target.name += 'x'.repeat(padding); length += padding;
  }
  if (length !== 1_000_000) throw new Error('Fixture names cannot fill the remaining size.');
  // Callers independently assert the actual serialized size before validation.
}
