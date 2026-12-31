type Moment = 'first' | 'after' | 'away' | 'night' | 'early' | 'morning' | 'afternoon' | 'evening';
const LINES: Record<Moment | 'any', readonly string[]> = {
  first: ['Welcome, {n}'],
  after: ['Good work today, {n}', 'That’s today done, {n}', 'Rest up, {n}'],
  away: ['Welcome back, {n}', 'Good to see you, {n}'],
  early: ['Early start, {n}', 'Morning, {n}'],
  morning: ['Good morning, {n}', 'Morning, {n}'],
  afternoon: ['Good afternoon, {n}', 'Afternoon, {n}'],
  evening: ['Good evening, {n}', 'Evening, {n}'],
  night: ['Up late, {n}?', 'Hello, {n}'],
  any: ['Hi {n}', 'Hey {n}', 'Good to see you, {n}', 'Ready, {n}?'],
};
const AWAY_DAYS = 4;

/** A short hello that suits the moment and is never the same twice in a row. */
export function greeting({ name, now, lastFinishedAt, first = false, before = '', random = Math.random }: {
  name?: string; now: number; lastFinishedAt?: number; first?: boolean; /** The greeting shown last time. */ before?: string; random?: () => number;
}): string {
  const time = new Date(now), hour = time.getHours();
  const last = lastFinishedAt === undefined ? null : new Date(lastFinishedAt);
  const moment: Moment = first ? 'first' : last && last.toDateString() === time.toDateString() ? 'after' : last && now - last.getTime() > AWAY_DAYS * 86_400_000 ? 'away'
    : hour < 5 || hour >= 22 ? 'night' : hour < 7 ? 'early' : hour < 12 ? 'morning' : hour < 17 ? 'afternoon' : 'evening';
  const called = name?.trim().split(/\s+/)[0] ?? '';
  const lines = (['first', 'after', 'away'].includes(moment) ? LINES[moment] : [...LINES[moment], ...LINES.any])
    .map(line => called ? line.replace('{n}', () => called) : line.replace(/,? \{n\}/, ''));
  const fresh = lines.filter(line => line !== before), from = fresh.length ? fresh : lines;
  return from[Math.min(from.length - 1, Math.floor(random() * from.length))];
}
