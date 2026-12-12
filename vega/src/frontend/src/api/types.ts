// TypeScript copies of the backend's response models (src/backend/app/routers/*.py
// and app/training_log.py). Dates are ISO strings: "YYYY-MM-DD" for a day and a
// full timestamp with a time zone for a moment.

export type Role = 'athlete' | 'admin'

export type User = {
  id: number
  email: string
  display_name: string | null
  sex: 'female' | 'male' | null
  birth_year: number | null
  max_hr: number | null
  role: Role
}

export type Health = { status: string; db: string; coach: 'on' | 'mock' | 'off' | string }

export type GoalSport = 'run' | 'ride' | 'swim' | 'triathlon' | 'general'
export type Weekday = 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat' | 'sun'

export type Goal = {
  id: number
  sport: GoalSport
  name: string
  event_date: string | null
  target: string | null
  days_per_week: number
  available_days: Weekday[] | null
  notes: string | null
  is_main: boolean
  created_at: string
}

export type GoalInput = {
  sport: GoalSport
  name: string
  event_date: string | null
  target: string | null
  days_per_week: number
  available_days: Weekday[]
  notes: string | null
  is_main: boolean
}

export type Activity = {
  id: number
  sport: string // run ride swim strength other
  name: string
  started_at: string
  elapsed_s: number
  moving_s: number | null
  distance_m: number | null
  elevation_gain_m: number | null
  avg_hr: number | null
  max_hr: number | null
  avg_cadence: number | null
  avg_power_w: number | null
  training_load: number | null
  source_format: string
  source_filename: string
}

export type Split = {
  index: number
  distance_m: number
  elapsed_s: number
  pace_s: number
  pace_unit: 's/km' | 's/100m' | string
  avg_hr: number | null
  partial: boolean
}

export type ZoneTime = {
  zone: number
  name: string
  low_pct: number
  high_pct: number | null
  seconds: number
}

export type BestEffort = { distance_m: number; elapsed_s: number; start_t: number }

export type HrDrift = {
  drift_pct: number
  first_half_speed_ms: number
  second_half_speed_ms: number
  first_half_hr: number
  second_half_hr: number
  flagged: boolean
}

export type ActivityMetrics = {
  splits?: Split[]
  hr_zones?: ZoneTime[] | null
  best_efforts?: BestEffort[]
  load_method?: 'heart_rate' | 'duration' | string
  hr_drift?: HrDrift | null
}

export type ActivityDetail = Activity & { metrics: ActivityMetrics | null }

export type ActivityStream = {
  activity_id: number
  source_points: number
  max_points: number
  hidden_end_m: number
  samples: Record<string, (number | null)[]>
  laps: { start_t: number | null; elapsed_s: number | null; distance_m: number | null; strokes?: number | null }[]
}

export type ImportStatus = 'imported' | 'duplicate' | 'failed'

export type ImportResult = {
  file: string
  status: ImportStatus
  message: string | null
  warnings: string[]
  activity: Activity | null
}

export type ImportResponse = { results: ImportResult[] }
export type SampleImportResponse = ImportResponse & { athlete: string; recovery_days: number }

// --- Coach outputs ---------------------------------------------------------

export type Observation = { text: string; metric_refs: string[] }

export type Insight = {
  headline: string
  observations: Observation[]
  likely_cause?: string | null
  suggestion: string
  confidence: 'low' | 'medium' | 'high'
  thin_data: boolean
}

/** data_used[0] of an insight: what code sent to the model. */
export type InsightFacts = {
  source: 'insight_facts'
  facts: Record<string, string | number>
  thin_data: boolean
  baseline_sessions: number
  prompt_version?: string
  model?: string
  attempts?: number
  dropped?: unknown[]
}

export type InsightOut = {
  id: number
  insight: Insight
  data_used: InsightFacts[] | null
  created_at: string
}

export type ToolCall = {
  tool: string
  input: Record<string, unknown> | null
  result: unknown
  is_error?: boolean
}

/** data_used[0] of a chat answer: the tool calls the server actually ran. */
export type ChatDataUsed = {
  source: 'chat_tools'
  tools: ToolCall[]
  unchecked_numbers?: unknown[]
  leak_blocked?: boolean
  prompt_version?: string
  model?: string
  calls?: number
}

export type ChatMessage = {
  id: number
  role: 'athlete' | 'coach'
  content: string
  data_used: ChatDataUsed[] | Record<string, unknown>[] | null
  safety_triggered: boolean
  feedback: 'helpful' | 'not_right' | null
  created_at: string
}

export type ChatExchange = { question: ChatMessage; answer: ChatMessage }

// --- Training log ----------------------------------------------------------

export type FlagKind = 'hr_drift' | 'fast_start' | 'load_spike' | 'plateau' | 'missed_recovery'

export type Week = {
  week_start: string
  load: number
  cap: number | null
  average_weekly_load: number | null
  weeks_used: number
  load_spike: boolean | null
  activity_count: number
  rest_days: number
}

export type Day = {
  date: string
  load: number | null
  fitness: number | null
  fatigue: number | null
  form: number | null
}

export type TrainingFlag = {
  kind: FlagKind
  week_start: string
  day: string | null
  sport: string | null
  message: string
  values: Record<string, string | number | boolean | null>
  activity_id: number | null
  activity_ids: number[]
}

export type TrainingCheck = {
  kind: FlagKind
  status: 'flagged' | 'clear' | 'not_enough_data'
  message: string
}

export type TrainingLog = {
  start: string
  end: string
  weeks: Week[]
  days: Day[]
  next_week: {
    week_start: string
    cap: number | null
    average_weekly_load: number | null
    weeks_used: number
    planned_load: number | null
  }
  flags: TrainingFlag[]
  checks: TrainingCheck[]
  review: {
    id: number
    content: string
    data_used: Record<string, unknown>[] | null
    created_at: string
    feedback: string | null
  } | null
}

// --- Weekly plan -----------------------------------------------------------

export type Intensity = 'rest' | 'easy' | 'moderate' | 'hard'

export type PlannedWorkout = {
  id: number
  date: string
  sport: string | null
  intensity: Intensity
  title: string
  details: string | null
  reason: string | null
  duration_min: number
  planned_load: number
  status: 'planned' | 'done' | 'skipped'
  moved_from: string | null
  completed_activity_id: number | null
}

export type PlanCheck = { name: string; passed: boolean; detail: string }

export type Plan = {
  id: number
  week_start: string
  source: 'coach' | 'fallback'
  fallback_reason: string | null
  summary: string | null
  planned_load: number
  load_cap: number
  checks: PlanCheck[] | null
  workouts: PlannedWorkout[]
  created_at: string
}

// --- Feedback and the review queue -----------------------------------------

export type Verdict = 'helpful' | 'not_right'

export type FeedbackOut = {
  message_id: number | null
  plan_id: number | null
  verdict: Verdict
  flagged: boolean
}

export type FlagStatus = 'open' | 'reviewed'

export type ReviewFlag = {
  id: number
  athlete: string
  source: 'athlete' | 'guardrail' | string
  reason: string
  comment: string | null
  status: FlagStatus
  admin_note: string | null
  created_at: string
  reviewed_at: string | null
  message: {
    id: number
    kind: 'chat' | 'insight' | 'review' | string
    content: string
    data_used: Record<string, unknown>[] | null
    safety_triggered: boolean
    created_at: string
    question: string | null
    activity: { id: number; sport: string; name: string; started_at: string } | null
  } | null
  plan: {
    id: number
    week_start: string
    summary: string | null
    source: string
    planned_load: number
    load_cap: number
    checks: PlanCheck[] | null
    created_at: string
    workouts: Omit<PlannedWorkout, 'id' | 'completed_activity_id'>[]
  } | null
}
