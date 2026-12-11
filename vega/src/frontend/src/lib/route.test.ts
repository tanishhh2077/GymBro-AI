import { describe, expect, it } from 'vitest'
import { routePoints } from './route'

describe('routePoints', () => {
  it('keeps only the points the API did not hide', () => {
    const samples = {
      lat: [null, 43.07, 43.08, null],
      lon: [null, -89.4, -89.41, null],
    }
    expect(routePoints(samples)).toEqual([
      [43.07, -89.4],
      [43.08, -89.41],
    ])
  })
  it('returns nothing without GPS', () => {
    expect(routePoints({ t: [0, 1, 2] })).toEqual([])
  })
})
