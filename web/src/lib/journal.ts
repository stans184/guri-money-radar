// 해석 일지의 최소 단위 (SPECSHEET §3.3)
// 관찰(observation)은 앱이 자동 첨부하고 불변. 첫 생각은 첫 복기 이후 수정 불가(원본 보존).
// 복기(reviews[])는 시간순 Append. 정정(revision)과 신규 발표(new_release)를 구분.
import type { DataCard, IndicatorCard, SourceJson, Summary } from './types'
import { exactValue, periodChange, type Point } from './compute'

export const JOURNAL_SCHEMA_VERSION = 1

export interface EvidenceIndicator {
  id: string
  name: string
  unit: string
  diff_unit: string
  value_decimals: number
  publication_policy: 'public_series' | 'link_only'
  observation_date?: string
  current_value?: number
  available_at?: string
  vintage_id?: string
  backfill?: boolean
  data_validity: string
  compare: { start_date: string | null; start_value: number | null; end_date: string; end_value: number; delta: number | null } | null
  /** 표시 가능한 최소 근거: 비교 기간 내 관측치 (최대 70개) */
  values?: [string, number][]
  source?: SourceJson
}

export interface Observation {
  snapshot_id: string
  decision_at: string
  indicator_ids: string[]
  period: string
  compare_dates: string[]
  sources: SourceJson[]
  rule_version: string
  evidence_snapshot: {
    indicators: EvidenceIndicator[]
    decomposition?: { total: string; parts: string[]; total_delta: number | null; part_deltas: (number | null)[]; residual: number | null; unit: string }
    case_example?: { label: string; notice: string }
  }
  reproduction_limited: boolean
  attached_at: string
}

export interface InitialThought {
  question_id: string | null
  custom_question: string | null
  question_text: string
  text: string
  is_unsure: boolean
  open_questions: string[]
  written_at: string
}

export interface HypothesisItem {
  text: string
  evidence: string
}

export interface ReviewTrigger {
  type: 'date' | 'release' | 'none'
  date?: string
  indicator_id?: string
  label?: string
}

export interface Hypotheses {
  explanation_a: HypothesisItem
  alternative_b: HypothesisItem
  distinguishing_observation: string
  missing_data: string
  judgement: 'open' | 'hold'
  review_trigger: ReviewTrigger
  updated_at: string
}

export type ChangeType = 'new_release' | 'revision' | 'both' | 'none'
export type DecisionUpdate = 'keep' | 'revise' | 'retract' | 'hold'

export interface Review {
  id: string
  reviewed_at: string
  new_snapshot_id: string
  new_decision_at: string
  change_type: ChangeType
  what_changed: string
  decision_update: DecisionUpdate
  market_outcome_note: string
  explanation_evidence_note: string
  reason: string
  remaining_questions: string
  blind_sentence?: string
  revisions_detected: { indicator_id: string; date: string; old_value: number; new_value: number }[]
  new_evidence: EvidenceIndicator[]
}

export interface JournalEntry {
  id: string
  schema_version: number
  kind: 'case' | 'indicator' | 'custom'
  case_id: string | null
  created_at: string
  updated_at: string
  observation: Observation
  initial_thought: InitialThought
  hypotheses: Hypotheses
  reviews: Review[]
  /** 사례별 보조 기록 (예: 사례 B 경쟁 설명별 근거 상태, 결론 문장) */
  extra?: Record<string, string>
}

export interface SelfCheck {
  id: string
  label: string
  case_text: string
  created_at: string
  answers: { measurement: string; facts_vs_inference: string; alternatives: string; revision: string }
}

export const DECISION_LABEL: Record<DecisionUpdate, string> = {
  keep: '유지',
  revise: '수정',
  retract: '철회',
  hold: '보류',
}

export const CHANGE_TYPE_LABEL: Record<ChangeType, string> = {
  new_release: '신규 발표',
  revision: '정정',
  both: '신규 발표 + 정정',
  none: '새 자료 없음',
}

export function uid(prefix = 'e'): string {
  const rnd = typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`
  return `${prefix}_${rnd}`
}

export function emptyHypotheses(trigger?: ReviewTrigger): Hypotheses {
  return {
    explanation_a: { text: '', evidence: '' },
    alternative_b: { text: '', evidence: '' },
    distinguishing_observation: '',
    missing_data: '',
    judgement: 'open',
    review_trigger: trigger ?? { type: 'none' },
    updated_at: new Date().toISOString(),
  }
}

export function isLocked(entry: JournalEntry): boolean {
  return entry.reviews.length > 0
}

/** 카드 + (선택) 시계열에서 표시 가능한 최소 근거를 만든다. link_only 는 수치 없이 출처만 → 재현 제한. */
export function evidenceFromCard(card: IndicatorCard, points: Point[] | null, period: string, compareDates?: [string, string]): EvidenceIndicator {
  if (card.card_kind !== 'data') {
    return {
      id: card.id,
      name: card.name,
      unit: 'unit' in card ? card.unit : '',
      diff_unit: 'diff_unit' in card ? card.diff_unit : '',
      value_decimals: 'value_decimals' in card ? card.value_decimals : 2,
      publication_policy: card.publication_policy,
      data_validity: card.state.data_validity,
      compare: null,
      source: 'source' in card ? card.source : undefined,
    }
  }
  const c = card as DataCard
  let compare: EvidenceIndicator['compare'] = null
  let values: [string, number][] | undefined
  if (points && points.length) {
    if (compareDates) {
      const a = exactValue(points, compareDates[0])
      const b = exactValue(points, compareDates[1])
      if (b) {
        compare = {
          start_date: a?.date ?? null,
          start_value: a?.value ?? null,
          end_date: b.date,
          end_value: b.value,
          delta: a ? deltaFor(c, b.value, a.value) : null,
        }
      }
      values = points.filter((p) => p.date >= compareDates[0] && p.date <= compareDates[1]).slice(-70).map((p) => [p.date, p.value])
    } else {
      const pc = periodChange(points, period, c.unit, c.diff_unit)
      if (pc) {
        compare = { start_date: pc.startDate, start_value: pc.startValue, end_date: pc.endDate, end_value: pc.endValue, delta: pc.delta }
        values = points.filter((p) => !pc.startDate || p.date >= pc.startDate).slice(-70).map((p) => [p.date, p.value])
      }
    }
  } else if (c.comparisons) {
    const key = c.frequency === 'daily' ? '28d' : c.frequency === 'weekly' ? '4w' : '1m'
    const cmp = c.comparisons[key]
    if (cmp && c.observation_date && c.current_value !== undefined) {
      compare = { start_date: cmp.compare_date, start_value: cmp.prev_value, end_date: c.observation_date, end_value: c.current_value, delta: cmp.delta }
    }
  }
  return {
    id: c.id,
    name: c.name,
    unit: c.unit,
    diff_unit: c.diff_unit,
    value_decimals: c.value_decimals,
    publication_policy: c.publication_policy,
    observation_date: c.observation_date,
    current_value: c.current_value,
    available_at: c.available_at,
    vintage_id: c.vintage_id,
    backfill: c.backfill,
    data_validity: c.state.data_validity,
    compare,
    values,
  }
}

function deltaFor(c: DataCard, end: number, start: number): number | null {
  if (c.diff_unit === 'bp') return Math.round((end - start) * 100 * 10000) / 10000
  if (c.diff_unit === '%') return start === 0 ? null : Math.round((end / start - 1) * 100 * 10000) / 10000
  return Math.round((end - start) * 1e6) / 1e6
}

export function buildObservation(args: {
  summary: Summary
  sources: SourceJson[]
  evidence: EvidenceIndicator[]
  period: string
  compareDates: string[]
  decomposition?: Observation['evidence_snapshot']['decomposition']
  caseExample?: Observation['evidence_snapshot']['case_example']
}): Observation {
  const reproduction_limited = args.evidence.some((e) => e.publication_policy === 'link_only' || e.data_validity === 'restricted_link_only')
  return {
    snapshot_id: args.summary.snapshot_id,
    decision_at: args.summary.decision_at,
    indicator_ids: args.evidence.map((e) => e.id),
    period: args.period,
    compare_dates: args.compareDates,
    sources: args.sources,
    rule_version: args.summary.rule_version,
    evidence_snapshot: { indicators: args.evidence, decomposition: args.decomposition, case_example: args.caseExample },
    reproduction_limited,
    attached_at: new Date().toISOString(),
  }
}

export function newEntry(args: {
  kind: JournalEntry['kind']
  caseId: string | null
  observation: Observation
  initial: Omit<InitialThought, 'written_at'>
  hypotheses?: Hypotheses
  extra?: Record<string, string>
}): JournalEntry {
  const now = new Date().toISOString()
  return {
    id: uid('entry'),
    schema_version: JOURNAL_SCHEMA_VERSION,
    kind: args.kind,
    case_id: args.caseId,
    created_at: now,
    updated_at: now,
    observation: args.observation,
    initial_thought: { ...args.initial, written_at: now },
    hypotheses: args.hypotheses ?? emptyHypotheses(),
    reviews: [],
    ...(args.extra && Object.keys(args.extra).length ? { extra: args.extra } : {}),
  }
}

/** 첫 생각·가설 수정은 첫 복기 전까지만 허용. 관찰은 항상 불변. */
export function updateBeforeReview(entry: JournalEntry, patch: { initial_thought?: Partial<InitialThought>; hypotheses?: Partial<Hypotheses> }): JournalEntry {
  if (isLocked(entry)) throw new Error('entry_locked_after_review')
  return {
    ...entry,
    initial_thought: patch.initial_thought ? { ...entry.initial_thought, ...patch.initial_thought } : entry.initial_thought,
    hypotheses: patch.hypotheses ? { ...entry.hypotheses, ...patch.hypotheses, updated_at: new Date().toISOString() } : entry.hypotheses,
    updated_at: new Date().toISOString(),
  }
}

/** 복기는 시간순 Append: 기존 관찰·첫 생각·이전 복기는 그대로 둔다. */
export function appendReview(entry: JournalEntry, review: Omit<Review, 'id' | 'reviewed_at'>): JournalEntry {
  const r: Review = { ...review, id: uid('review'), reviewed_at: new Date().toISOString() }
  return { ...entry, reviews: [...entry.reviews, r], updated_at: r.reviewed_at }
}

/**
 * 당시 근거와 새 스냅샷을 비교해 변화 유형을 판정한다.
 * - revision: 당시와 같은 관측일의 값이 달라짐 (정정)
 * - new_release: 당시 마지막 관측일 이후 새 관측치가 나옴
 */
export function detectChanges(
  evidence: EvidenceIndicator[],
  currentPoints: Record<string, Point[]>,
): { change_type: ChangeType; revisions: Review['revisions_detected']; newReleases: { indicator_id: string; from: string; to: string }[] } {
  const revisions: Review['revisions_detected'] = []
  const newReleases: { indicator_id: string; from: string; to: string }[] = []
  for (const ev of evidence) {
    const pts = currentPoints[ev.id]
    if (!pts || !pts.length) continue
    const known = new Map(pts.map((p) => [p.date, p.value]))
    for (const [d, v] of ev.values ?? []) {
      const now = known.get(d)
      if (now !== undefined && Math.abs(now - v) > 1e-9) revisions.push({ indicator_id: ev.id, date: d, old_value: v, new_value: now })
    }
    const lastOld = ev.observation_date ?? ev.compare?.end_date
    const lastNew = pts[pts.length - 1].date
    if (lastOld && lastNew > lastOld) newReleases.push({ indicator_id: ev.id, from: lastOld, to: lastNew })
  }
  const change_type: ChangeType = revisions.length && newReleases.length ? 'both' : revisions.length ? 'revision' : newReleases.length ? 'new_release' : 'none'
  return { change_type, revisions, newReleases }
}

/** 복기 대기: 다시 볼 날짜 도래 또는 지정 지표의 새 발표가 나온 기록 */
export function isReviewDue(entry: JournalEntry, summary: Summary | null, today: string): { due: boolean; why: string } {
  const t = entry.hypotheses.review_trigger
  const lastReviewAt = entry.reviews.length ? entry.reviews[entry.reviews.length - 1].reviewed_at : null
  if (t.type === 'date' && t.date) {
    if (t.date <= today && (!lastReviewAt || lastReviewAt.slice(0, 10) < t.date)) return { due: true, why: `다시 볼 날짜 ${t.date} 도래` }
    return { due: false, why: '' }
  }
  if (t.type === 'release' && t.indicator_id && summary) {
    const card = summary.indicators.find((c) => c.id === t.indicator_id)
    const baseSnapshotDecision = entry.reviews.length ? entry.reviews[entry.reviews.length - 1].new_decision_at : entry.observation.decision_at
    const ev = entry.reviews.length ? entry.reviews[entry.reviews.length - 1].new_evidence.find((e) => e.id === t.indicator_id) : entry.observation.evidence_snapshot.indicators.find((e) => e.id === t.indicator_id)
    if (card && card.card_kind === 'data' && card.observation_date) {
      const lastKnown = ev?.observation_date ?? ev?.compare?.end_date
      if (lastKnown && card.observation_date > lastKnown) return { due: true, why: `${card.short_name ?? card.name} 새 발표 (${card.observation_date})` }
      if (!lastKnown && new Date(summary.decision_at) > new Date(baseSnapshotDecision)) return { due: true, why: '새 공개 스냅샷' }
    }
  }
  return { due: false, why: '' }
}
