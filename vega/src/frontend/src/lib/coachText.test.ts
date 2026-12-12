import { describe, expect, it } from 'vitest'
import { parseCoachText, spansOf } from './coachText'

describe('spansOf', () => {
  it('turns **text** into bold spans and keeps the rest', () => {
    expect(spansOf('On **2026-11-22** (17.0 km) you ran **fast**.')).toEqual([
      { text: 'On ', bold: false },
      { text: '2026-11-22', bold: true },
      { text: ' (17.0 km) you ran ', bold: false },
      { text: 'fast', bold: true },
      { text: '.', bold: false },
    ])
  })
  it('leaves single stars and unclosed markers as text', () => {
    expect(spansOf('5 * 3 and **open')).toEqual([{ text: '5 * 3 and **open', bold: false }])
  })
  it('keeps markup as text: nothing becomes HTML', () => {
    expect(spansOf('<b>hi</b> **<img src=x>**')).toEqual([
      { text: '<b>hi</b> ', bold: false },
      { text: '<img src=x>', bold: true },
    ])
  })
})

describe('parseCoachText', () => {
  it('finds bullets, headings and empty lines', () => {
    expect(parseCoachText('### Your long runs\nThey fade.\n\n- **Nov 22**: 5:18 /km\n* Nov 29: 5:17 /km')).toEqual([
      { bullet: false, spans: [{ text: 'Your long runs', bold: true }] },
      { bullet: false, spans: [{ text: 'They fade.', bold: false }] },
      { bullet: false, spans: [] },
      { bullet: true, spans: [{ text: 'Nov 22', bold: true }, { text: ': 5:18 /km', bold: false }] },
      { bullet: true, spans: [{ text: 'Nov 29: 5:17 /km', bold: false }] },
    ])
  })
  it('leaves plain text as one line per line', () => {
    expect(parseCoachText('Stop training and see a doctor.')).toEqual([
      { bullet: false, spans: [{ text: 'Stop training and see a doctor.', bold: false }] },
    ])
  })
  it('does not read a negative number as a bullet', () => {
    expect(parseCoachText('-17.1 form')[0].bullet).toBe(false)
  })
})
