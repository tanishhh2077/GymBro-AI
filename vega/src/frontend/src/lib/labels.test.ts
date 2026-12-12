import { describe, expect, it } from 'vitest'
import { checkLabel, factLabel, flagKindLabel, flagReasonLabel, toolLabel } from './labels'

describe('factLabel', () => {
  it('groups insight facts by their prefix and names them', () => {
    expect(factLabel('activity.avg_hr')).toEqual({ group: 'This activity', name: 'Average heart rate' })
    expect(factLabel('baseline.pace')).toEqual({ group: 'Your last 4 weeks (baseline)', name: 'Pace' })
    expect(factLabel('delta.load')).toEqual({ group: 'Compared with your baseline', name: 'Training load' })
    expect(factLabel('activity.zone3_pct')).toEqual({ group: 'This activity', name: 'Time in zone 3' })
  })
  it('still shows a key it does not know', () => {
    expect(factLabel('weird.new_value')).toEqual({ group: 'Other', name: 'New value' })
    expect(factLabel('plain')).toEqual({ group: 'Other', name: 'Plain' })
  })
})

describe('labels', () => {
  it('names every plan check the backend runs', () => {
    for (const name of [
      'dates',
      'rest_shape',
      'available_days',
      'rest_days',
      'load_cap',
      'hard_back_to_back',
      'long_session',
      'max_session',
      'goal_sport',
    ]) {
      expect(checkLabel(name)).not.toMatch(/_/)
    }
  })
  it('names flags, tools and review reasons', () => {
    expect(flagKindLabel('load_spike')).toBe('Load spike')
    expect(toolLabel('get_activities')).toBe('Looked up activities')
    expect(toolLabel('get_new_thing')).toBe('Get new thing')
    expect(flagReasonLabel('not_right')).toMatch(/Not right/)
  })
})
