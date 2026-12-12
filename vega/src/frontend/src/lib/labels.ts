// Plain names for the keys the backend uses: insight facts, plan checks,
// training flags and coach tools.

import type { FlagKind } from '../api/types'

const FACT_GROUPS: Record<string, string> = {
  activity: 'This activity',
  baseline: 'Your last 4 weeks (baseline)',
  delta: 'Compared with your baseline',
  week: 'This week',
  flag: 'Training flags',
}

const FACT_NAMES: Record<string, string> = {
  distance_km: 'Distance',
  distance_m: 'Distance',
  moving_min: 'Moving time',
  pace: 'Pace',
  speed: 'Speed',
  pace_100m: 'Pace per 100 m',
  avg_hr: 'Average heart rate',
  max_hr: 'Max heart rate',
  load: 'Training load',
  hr_drift_pct: 'Heart-rate drift',
  hr_drift: 'Heart-rate drift check',
  first_third_pace: 'Pace in the first third',
  last_third_pace: 'Pace in the last third',
  fast_start: 'Fast start',
  sessions: 'Sessions in the baseline',
  cap: 'Weekly cap',
  load_spike: 'Load spike',
  plateau: 'Plateau',
  missed_recovery: 'Missed recovery',
}

function humanize(key: string): string {
  const zone = /^zone(\d)_pct$/.exec(key)
  if (zone) return `Time in zone ${zone[1]}`
  const text = key.replace(/_/g, ' ')
  return text.charAt(0).toUpperCase() + text.slice(1)
}

/** "activity.avg_hr" → { group: "This activity", name: "Average heart rate" }. */
export function factLabel(key: string): { group: string; name: string } {
  const dot = key.indexOf('.')
  const prefix = dot === -1 ? '' : key.slice(0, dot)
  const rest = dot === -1 ? key : key.slice(dot + 1)
  return {
    group: FACT_GROUPS[prefix] ?? 'Other',
    name: FACT_NAMES[rest] ?? humanize(rest),
  }
}

export const FACT_GROUP_ORDER = Object.values(FACT_GROUPS).concat('Other')

const CHECK_NAMES: Record<string, string> = {
  dates: 'The seven days of next week',
  rest_shape: 'Rest days are real rest',
  available_days: 'Only on your training days',
  rest_days: 'Enough rest days',
  load_cap: 'Load within the weekly cap',
  hard_back_to_back: 'No hard days back to back',
  long_session: 'Long session at most 35% of the week',
  max_session: 'No session far longer than recent ones',
  goal_sport: "Fits your goal's sport",
}

export function checkLabel(name: string): string {
  return CHECK_NAMES[name] ?? humanize(name)
}

const FLAG_KINDS: Record<FlagKind, string> = {
  load_spike: 'Load spike',
  hr_drift: 'Heart-rate drift',
  fast_start: 'Fast start',
  plateau: 'Plateau',
  missed_recovery: 'Missed recovery',
}

export function flagKindLabel(kind: string): string {
  return FLAG_KINDS[kind as FlagKind] ?? humanize(kind)
}

const TOOLS: Record<string, string> = {
  get_activities: 'Looked up activities',
  get_activity_detail: 'Opened one activity',
  get_training_load: 'Read the training load',
  get_goal: 'Read your goal',
  get_plan: "Read this week's plan",
  get_recovery: 'Read sleep, resting HR and HRV',
}

export function toolLabel(tool: string): string {
  return TOOLS[tool] ?? humanize(tool)
}

const FLAG_REASONS: Record<string, string> = {
  not_right: 'Athlete marked it "Not right"',
  insight_dropped_observation: 'An insight observation failed the number check',
  chat_unchecked_number: 'A chat answer had numbers that could not be checked',
  chat_prompt_leak: 'A chat answer repeated the instructions and was replaced',
  chat_symptom: 'A symptom question got the safety answer',
  plan_fallback: 'The plan was built by rules',
}

export function flagReasonLabel(reason: string): string {
  return FLAG_REASONS[reason] ?? humanize(reason)
}
