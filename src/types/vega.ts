/** The fields the Endurance screen uses from Vega's athlete session. */
export interface VegaSession {
  id: number;
  email: string;
}

export interface VegaActivity {
  id: number;
  name: string;
  sport: string;
  started_at: string;
  source_filename: string;
  distance_m: number | null;
}

export interface VegaImportResult {
  file: string;
  status: 'imported' | 'duplicate' | 'failed';
  message: string | null;
  warnings: string[];
  activity: VegaActivity | null;
}

export interface VegaWeek {
  week_start: string;
  load: number;
  activity_count: number;
}

export interface VegaInsightResult {
  id: number;
  insight: {
    headline: string;
    observations: { text: string; metric_refs: string[] }[];
    likely_cause: string | null;
    suggestion: string;
    confidence: 'low' | 'medium' | 'high';
    thin_data: boolean;
  };
  data_used: { facts: Record<string, string | number>; model?: string | null; baseline_sessions?: number }[] | null;
  created_at: string;
}
