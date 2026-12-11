import { describe, expect, it } from 'vitest'
import {
  EMPTY,
  formatClock,
  formatDistance,
  formatDuration,
  formatMinutes,
  formatPaceOrSpeed,
  formatSplitPace,
  parseDay,
  sportLabel,
} from './format'

describe('formatDistance', () => {
  it('shows metres under 1 km and kilometres with one decimal above', () => {
    expect(formatDistance(850)).toBe('850 m')
    expect(formatDistance(16100)).toBe('16.1 km')
    expect(formatDistance(100_400)).toBe('100 km')
  })
  it('keeps swims in metres', () => {
    expect(formatDistance(1500, 'swim')).toBe('1,500 m')
  })
  it('shows a dash for a missing value', () => {
    expect(formatDistance(null)).toBe(EMPTY)
    expect(formatDistance(undefined)).toBe(EMPTY)
    expect(formatDistance(Number.NaN)).toBe(EMPTY)
  })
})

describe('formatDuration', () => {
  it('uses h:mm:ss from an hour on and m:ss below', () => {
    expect(formatDuration(5718)).toBe('1:35:18')
    expect(formatDuration(2525)).toBe('42:05')
    expect(formatDuration(59.6)).toBe('1:00')
  })
  it('shows a dash for missing or negative values', () => {
    expect(formatDuration(null)).toBe(EMPTY)
    expect(formatDuration(-1)).toBe(EMPTY)
  })
})

describe('formatMinutes', () => {
  it('formats planned minutes', () => {
    expect(formatMinutes(45)).toBe('45 min')
    expect(formatMinutes(60)).toBe('1 h')
    expect(formatMinutes(95)).toBe('1 h 35 min')
  })
})

describe('pace and speed', () => {
  it('formats a pace clock', () => {
    expect(formatClock(355)).toBe('5:55')
    expect(formatClock(0)).toBe(EMPTY)
  })
  it('formats a split in its own unit', () => {
    expect(formatSplitPace(332, 's/km')).toBe('5:32 /km')
    expect(formatSplitPace(112, 's/100m')).toBe('1:52 /100 m')
  })
  it('uses pace for runs, per 100 m for swims and km/h for rides', () => {
    expect(formatPaceOrSpeed('run', 10_000, 3000)).toBe('5:00 /km')
    expect(formatPaceOrSpeed('swim', 1500, 1680)).toBe('1:52 /100 m')
    expect(formatPaceOrSpeed('ride', 36_000, 3600)).toBe('36.0 km/h')
  })
  it('shows a dash without distance or time', () => {
    expect(formatPaceOrSpeed('run', null, 3000)).toBe(EMPTY)
    expect(formatPaceOrSpeed('run', 0, 3000)).toBe(EMPTY)
    expect(formatPaceOrSpeed('run', 1000, null)).toBe(EMPTY)
  })
})

describe('parseDay', () => {
  it('reads a calendar day in the local time zone, never the day before', () => {
    const date = parseDay('2026-11-30')
    expect([date.getFullYear(), date.getMonth(), date.getDate()]).toEqual([2026, 10, 30])
  })
})

describe('sportLabel', () => {
  it('names each sport and a rest day', () => {
    expect(sportLabel('ride')).toBe('Ride')
    expect(sportLabel('general')).toBe('General fitness')
    expect(sportLabel(null)).toBe('Rest')
    expect(sportLabel('rowing')).toBe('Rowing')
  })
})
