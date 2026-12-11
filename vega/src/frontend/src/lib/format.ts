// Display formats for the numbers the backend computed. The screen never
// computes a training number itself; it only formats what the API sent.

export const EMPTY = '–'

function isNumber(value: number | null | undefined): value is number {
  return typeof value === 'number' && Number.isFinite(value)
}

const grouped = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 })

/** "850 m", "16.1 km"; swims stay in metres ("1,500 m"). */
export function formatDistance(meters: number | null | undefined, sport?: string): string {
  if (!isNumber(meters)) return EMPTY
  if (sport === 'swim' || meters < 1000) return `${grouped.format(Math.round(meters))} m`
  const km = meters / 1000
  return `${km >= 100 ? km.toFixed(0) : km.toFixed(1)} km`
}

/** "1:35:18" from an hour on, otherwise "42:05". */
export function formatDuration(seconds: number | null | undefined): string {
  if (!isNumber(seconds) || seconds < 0) return EMPTY
  const total = Math.round(seconds)
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  const ss = String(s).padStart(2, '0')
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`
}

/** "1 h 05 min" or "45 min", for planned workouts and totals. */
export function formatMinutes(minutes: number | null | undefined): string {
  if (!isNumber(minutes)) return EMPTY
  const total = Math.round(minutes)
  if (total < 60) return `${total} min`
  const h = Math.floor(total / 60)
  const m = total % 60
  return m === 0 ? `${h} h` : `${h} h ${String(m).padStart(2, '0')} min`
}

/** A pace in "m:ss" from seconds. */
export function formatClock(seconds: number | null | undefined): string {
  if (!isNumber(seconds) || seconds <= 0) return EMPTY
  const total = Math.round(seconds)
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`
}

/** A split's pace in its own unit: "5:32 /km" or "1:52 /100 m". */
export function formatSplitPace(paceSeconds: number | null | undefined, unit: string): string {
  if (!isNumber(paceSeconds)) return EMPTY
  return `${formatClock(paceSeconds)} ${unit === 's/100m' ? '/100 m' : '/km'}`
}

/**
 * How fast an activity was, in the unit athletes use for its sport: pace per km
 * for runs, per 100 m for swims, km/h for rides. Uses moving time when known.
 */
export function formatPaceOrSpeed(
  sport: string,
  distanceM: number | null | undefined,
  seconds: number | null | undefined,
): string {
  if (!isNumber(distanceM) || !isNumber(seconds) || distanceM <= 0 || seconds <= 0) return EMPTY
  if (sport === 'ride') return `${((distanceM / seconds) * 3.6).toFixed(1)} km/h`
  if (sport === 'swim') return `${formatClock((seconds / distanceM) * 100)} /100 m`
  return `${formatClock((seconds / distanceM) * 1000)} /km`
}

/** The label of formatPaceOrSpeed's value. */
export function paceLabel(sport: string): string {
  return sport === 'ride' ? 'Average speed' : 'Average pace'
}

export function formatNumber(value: number | null | undefined, digits = 0): string {
  if (!isNumber(value)) return EMPTY
  return value.toLocaleString('en-US', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  })
}

export function formatBpm(value: number | null | undefined): string {
  return isNumber(value) ? `${Math.round(value)} bpm` : EMPTY
}

/** A calendar day "YYYY-MM-DD" as a local date, without a time-zone shift. */
export function parseDay(day: string): Date {
  const [y, m, d] = day.slice(0, 10).split('-').map(Number)
  return new Date(y, m - 1, d)
}

/** "Sun, Nov 29, 2026" from a day or a timestamp. */
export function formatDate(value: string): string {
  const date = value.length <= 10 ? parseDay(value) : new Date(value)
  return date.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })
}

/** "Nov 29" from a day or a timestamp. */
export function formatShortDate(value: string): string {
  const date = value.length <= 10 ? parseDay(value) : new Date(value)
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
}

/** "Sun, Nov 29, 2026 · 7:42 AM" for a moment. */
export function formatDateTime(value: string): string {
  const date = new Date(value)
  const time = date.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
  return `${formatDate(value)} · ${time}`
}

const SPORTS: Record<string, string> = {
  run: 'Run',
  ride: 'Ride',
  swim: 'Swim',
  strength: 'Strength',
  other: 'Other',
  triathlon: 'Triathlon',
  general: 'General fitness',
}

export function sportLabel(sport: string | null | undefined): string {
  if (!sport) return 'Rest'
  return SPORTS[sport] ?? sport.charAt(0).toUpperCase() + sport.slice(1)
}

/** "Pay attention" style plural: plural(3, 'activity', 'activities'). */
export function plural(count: number, one: string, many = `${one}s`): string {
  return `${count} ${count === 1 ? one : many}`
}
