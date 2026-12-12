import { describe, expect, it } from 'vitest'
import { addDays, mondayOf, safeNext, weekDays, weekdayOf } from './week'

describe('weeks', () => {
  it('finds the Monday of any day, Sunday included', () => {
    expect(mondayOf('2026-11-29')).toBe('2026-11-23') // a Sunday
    expect(mondayOf('2026-11-30')).toBe('2026-11-30') // a Monday
    expect(mondayOf('2026-12-03')).toBe('2026-11-30')
  })
  it('lists the seven days of a week across a month end', () => {
    expect(weekDays('2026-11-30')).toEqual([
      '2026-11-30',
      '2026-12-01',
      '2026-12-02',
      '2026-12-03',
      '2026-12-04',
      '2026-12-05',
      '2026-12-06',
    ])
  })
  it('adds days and names the weekday', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
    expect(weekdayOf('2026-12-06')).toBe('sun')
    expect(weekdayOf('2026-12-07')).toBe('mon')
  })
})

describe('safeNext', () => {
  it('allows a path on this site', () => {
    expect(safeNext('/log')).toBe('/log')
    expect(safeNext('/activities/3?tab=map')).toBe('/activities/3?tab=map')
  })
  it('refuses anything that could leave the site', () => {
    expect(safeNext('//evil.example')).toBeNull()
    expect(safeNext('/\\evil.example')).toBeNull()
    expect(safeNext('https://evil.example')).toBeNull()
    expect(safeNext('javascript:alert(1)')).toBeNull()
    expect(safeNext('')).toBeNull()
    expect(safeNext(null)).toBeNull()
  })
})
