// 공개 데이터 스키마 (pipeline/src/guri_pipeline/snapshot.py 와 동일)

export type DataValidity = 'valid' | 'fetch_failed' | 'insufficient_history' | 'restricted_link_only'
export type ScheduleState = 'on_schedule' | 'pending_release' | 'overdue'
export type ClientSyncState = 'online_fresh' | 'offline_cached' | 'refresh_failed' | 'no_cache'
export type MeasurementType = 'price' | 'stock' | 'flow' | 'amount' | 'volume' | 'survey' | 'estimate' | 'ratio' | 'position'
export type RiskDirection = 'higher_is_riskier' | 'lower_is_riskier' | 'two_sided' | 'context_dependent'
export type Frequency = 'daily' | 'weekly' | 'monthly' | 'quarterly' | 'intramonth'

export interface CardState {
  data_validity: DataValidity
  schedule_state: ScheduleState
  reason?: string
}

export interface ComparisonJson {
  label: string
  target_date: string
  compare_date: string | null
  prev_value: number | null
  delta: number | null
  diff_unit: string
  delta_bp?: number | null
  reason?: string
}

export interface PercentileJson {
  value: number
  window: string
  n: number
}

export interface VelocityJson {
  window: string
  horizon: string
  unit: string
  sample_size: number
  excludes_current: boolean
  zscore: number | null
  current_change: number | null
  reason?: string
}

export interface SourceJson {
  provider: string
  series_id: string
  url: string
  rights_url?: string
  rights_label?: string
  citation?: string
}

export interface RevisionJson {
  observation_date: string
  versions: { value: number; available_at: string }[]
}

export interface DataCard {
  id: string
  name: string
  short_name?: string
  topic?: string
  phase?: number
  frequency: Frequency
  unit: string
  diff_unit: string
  value_decimals: number
  risk_direction?: RiskDirection
  measurement_type?: MeasurementType
  publication_policy: 'public_series' | 'link_only'
  card_kind: 'data'
  state: CardState
  period_start?: string
  observation_date?: string
  current_value?: number
  released_at?: string | null
  released_at_precision?: 'timestamp' | 'date_only' | 'unknown'
  first_seen_at?: string
  scheduled_at?: string | null
  available_at?: string
  next_expected_at?: string | null
  vintage_id?: string
  backfill?: boolean
  comparisons?: Record<string, ComparisonJson>
  percentiles?: Record<string, PercentileJson | null | string>
  velocity?: VelocityJson | null
  recent?: [string, number][]
  revisions_recent?: RevisionJson[]
  derived?: {
    formula_spec: string
    inputs: string[]
    inputs_available_at?: string | null
    derived_published_at?: string | null
    available_at_rule: string
  }
}

export interface SourceLinkCard {
  id: string
  name: string
  short_name?: string
  topic?: string
  frequency?: Frequency
  publication_policy: 'link_only'
  card_kind: 'source_link'
  state: CardState
  source: SourceJson
  checked_at?: string
  last_checked_at?: string
  next_expected_at?: string
  note?: string
  cadence?: string
}

export interface PartialWindowRow {
  period: string
  window: string
  value: number
  working_days: number | null
  prior_period: string
  prior_value: number | null
  yoy_pct: number | null
  per_working_day_yoy_pct: number | null
  reason: string | null
}

export interface PartialCard {
  id: string
  name: string
  short_name?: string
  topic?: string
  frequency: Frequency
  unit: string
  diff_unit: string
  value_decimals: number
  publication_policy: 'public_series'
  card_kind: 'partial_windows'
  state: CardState
  next_expected_at?: string
  last_checked_at?: string
  windows: PartialWindowRow[]
  rule?: string
}

export type IndicatorCard = DataCard | SourceLinkCard | PartialCard

export interface DiffChange {
  indicator_id: string
  change_type: 'new_release' | 'revision' | 'both' | 'initial'
  from_date?: string | null
  from_value?: number | null
  to_date?: string
  to_value?: number
  delta?: number | null
  diff_unit?: string
  revisions?: { observation_date: string; old_value: number | null; new_value: number }[]
  score?: number
  question_id?: string | null
  basis?: string
}

export interface ChecksJson {
  volatility: Record<string, { state: 'observed' | 'not_observed' | 'unavailable'; direction_rule: string }>
  co_deterioration: {
    domains: Record<string, { state: 'deteriorating' | 'not_deteriorating' | 'unconfirmed'; label: string; reason?: string; indicator_id?: string; rule?: string }>
    causal_conclusion: null
    notice: string
  }
  alert: {
    status: 'active' | 'cleared' | 'held'
    shown_status: 'active' | 'cleared' | 'unknown'
    reasons: string[]
    previous_valid: { status: string; snapshot_id?: string; decision_at?: string } | null
    name: string
    inputs: string[]
  }
}

export interface Summary {
  schema_version: string
  snapshot_id: string
  decision_at: string
  rule_version: string
  generated_at: string
  build_mode: 'public' | 'fixture' | 'local'
  indicators: IndicatorCard[]
  series_ids: string[]
  diff_since_previous: {
    previous_snapshot_id: string | null
    previous_decision_at: string | null
    headline: DiffChange | null
    changes: DiffChange[]
  }
  checks: ChecksJson
  pipeline: { run_id: string | null; scheduled_at: string | null; validation_warnings: string[] }
}

export interface Latest {
  schema_version: string
  rule_version: string
  snapshot_id: string
  decision_at: string
  generated_at: string
  build_mode: string
  summary: string
  series_ids: string[]
}

export interface SnapshotIndex {
  schema_version: string
  retention_days: number
  snapshots: { snapshot_id: string; decision_at: string }[]
}

/** [observation_date, value, available_at_utc, flags(1=backfill)] */
export type SeriesRow = [string, number, string, number]

export interface SeriesFile {
  schema_version: string
  indicator_id: string
  snapshot_id: string
  decision_at: string
  unit: string
  diff_unit: string
  frequency: Frequency
  window_start: string
  rows: SeriesRow[]
}

/** 지표별 '왜 보나' 배경 설명 (data/reference/indicator_background.json) */
export interface IndicatorBackground {
  why: string
  key_points: string[]
  episodes?: string[]
  refs: { label: string; url: string }[]
}

export interface ReferenceGaugeTick {
  at: number
  label: string
}

export interface ReferenceGauge {
  min: number
  max: number
  ticks: ReferenceGaugeTick[]
  note?: string
}

export interface CatalogIndicator {
  id: string
  name: string
  short_name?: string
  topic: string
  phase: number
  frequency: Frequency
  publication_policy: 'public_series' | 'link_only'
  publication_scope?: { raw: boolean; derived: boolean; chart: boolean }
  checked_at?: string
  history_start?: string | null
  history_note?: string
  history_window_years?: number
  vintage_support?: string
  measurement_type: MeasurementType
  measures_what: string
  background?: IndicatorBackground
  plain_summary: string
  unit_example?: string
  interpretation_limits: string[]
  common_misreadings: string[]
  pair_with_indicators: string[]
  unit: string
  diff_unit: string
  value_decimals?: number
  formula_spec?: string | null
  risk_direction: RiskDirection
  reference_bands?: string[]
  reference_gauge?: ReferenceGauge
  derived_from?: string[]
  release_example?: string
  source: SourceJson
  release: { kind: string; local_time?: string; tz?: string; pending_window_hours?: number; grace_hours?: number }
}

export interface Catalog {
  schema_version: string
  rule_version: string
  checked_at: string
  topics: { id: string; name: string; area: 'macro' | 'semis_ai' | 'crypto'; order: number }[]
  indicators: CatalogIndicator[]
}

export interface CaseRow {
  indicator_id: string
  label: string
  values: number[]
  delta_bp: number
}

export interface CompetingExplanation {
  id: string
  explanation: string
  next_evidence: string
  weakening_observation: string
}

export interface LearningCase {
  id: string
  phase: number
  title: string
  short_title: string
  topic: string
  perspectives: string[]
  initial_indicators: string[]
  reveal_indicators: string[]
  first_prompt: string
  unsure_label: string
  decomposition?: { kind: 'additive'; total: string; parts: string[]; unit: string; explain: string }
  default_period: string
  periods: string[]
  review_example?: {
    label: string
    notice: string
    compare_dates: [string, string]
    source: string
    rows: CaseRow[]
    steps: { kind: string; label: string; text: string }[]
  }
  baseline?: {
    label: string
    source_url: string
    source: string
    rows: { id: string; label: string; measurement_type: string; unit: string; prev: number | null; curr: number | null; change_pct: number; change_label: string }[]
  }
  competing_explanations?: CompetingExplanation[]
  valid_conclusion_without_volume?: string
  forbidden_calculations?: { id: string; label: string; reason: string }[]
  review_assignment?: { blind_first: boolean; text: string; transfer_prompt: string }
  boundary_rules: string[]
  suggested_alternatives?: string[]
  suggested_distinguishing?: string[]
  next_questions?: string[]
  review_trigger_default: { type: 'release' | 'date'; indicator_id?: string; label: string }
}

export interface LearningCases {
  schema_version: string
  cases: LearningCase[]
  indicator_questions: { id: string; indicator_id: string; text: string; case_id: string | null }[]
}

export interface CrisisWindows {
  usage: string
  notice: string
  reference_index: string
  windows: { id: string; name: string; peak_date: string; trough_date: string; tags: string[]; data_availability_note: string }[]
}
