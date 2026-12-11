// Calendar helpers. Days are "YYYY-MM-DD" strings in the athlete's local
// calendar, matching the backend's plain dates.

import type { Weekday } from '../api/types'
import { parseDay } from './format'

export const WEEKDAYS: readonly Weekday[] = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']

export const WEEKDAY_LABELS: Record<Weekday, string> = {
  mon: 'Mon',
  tue: 'Tue',
  wed: 'Wed',
  thu: 'Thu',
  fri: 'Fri',
  sat: 'Sat',
  sun: 'Sun',
}

/** "YYYY-MM-DD" of a local date. */
export function toDay(date: Date): string {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

export function today(): string {
  return toDay(new Date())
}

export function addDays(day: string, days: number): string {
  const date = parseDay(day)
  date.setDate(date.getDate() + days)
  return toDay(date)
}

/** The Monday of the week that holds this day. */
export function mondayOf(day: string): string {
  const date = parseDay(day)
  const offset = (date.getDay() + 6) % 7 // Monday 0 ... Sunday 6
  date.setDate(date.getDate() - offset)
  return toDay(date)
}

/** The seven days of the week that starts on this Monday. */
export function weekDays(monday: string): string[] {
  return Array.from({ length: 7 }, (_, i) => addDays(monday, i))
}

export function weekdayOf(day: string): Weekday {
  return WEEKDAYS[(parseDay(day).getDay() + 6) % 7]
}

/**
 * The path to go to after signing in, from the `next` query parameter. Only a
 * path on this site is allowed ("/log"), never another site ("//evil.example",
 * "https://...", "/\\evil.example"), so a link cannot send the athlete away.
 */
export function safeNext(next: string | null | undefined): string | null {
  if (!next || !next.startsWith('/') || next.startsWith('//') || next.startsWith('/\\')) return null
  return next
}
