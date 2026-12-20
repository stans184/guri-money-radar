// 3축 상태 (data_validity · schedule_state · client_sync_state) 표시 규칙
import type { CatalogIndicator, ChecksJson, ClientSyncState, DataValidity, IndicatorCard, RiskDirection, ScheduleState, Summary } from './types'

export type ReleaseLike = { pending_window_hours?: number; grace_hours?: number } | undefined

export function scheduleOf(card: IndicatorCard, now: Date, release?: ReleaseLike): ScheduleState {
  if (!card.next_expected_at) return card.state.schedule_state
  const pending = release?.pending_window_hours ?? (card.frequency === 'daily' ? 3 : 24)
  return recomputeSchedule(card.next_expected_at, now, pending, release?.grace_hours)
}

/** 스냅샷 생성 후 기기에서 유예 시간이 지난 경우에도 마지막 유효 판정을 유지한다. */
export function checksAt(summary: Summary, catalog: Map<string, CatalogIndicator>, now: Date): ChecksJson {
  const checks = summary.checks
  const { alert, co_deterioration: co } = checks
  const overdue = new Set(summary.indicators
    .filter((c) => scheduleOf(c, now, catalog.get(c.id)?.release) === 'overdue')
    .map((c) => c.id))
  if (!overdue.size) return checks
  const domains = { ...co.domains }
  for (const [role, domain] of Object.entries(domains)) {
    if (domain.indicator_id && overdue.has(domain.indicator_id) && (domain.state !== 'unconfirmed' || domain.reason === 'next_release_pending_release')) {
      domains[role] = { ...domain, state: 'unconfirmed', label: '아직 확인되지 않음', reason: 'next_release_overdue' }
    }
  }
  const result = { ...checks, co_deterioration: { ...co, domains } }
  const expired = alert.inputs.filter((id) => overdue.has(id))
  if (!expired.length) return result
  const reasons = [...new Set([...alert.reasons, ...expired.map((id) => `${id}:overdue`)])]
  result.alert = {
    ...alert, status: 'held', reasons,
    previous_valid: alert.status === 'held' ? alert.previous_valid : {
      status: alert.status, decision_at: summary.decision_at, snapshot_id: summary.snapshot_id,
    },
  }
  return result
}

/** 프론트엔드 자가 경고: Actions 예약 지연·누락 시에도 현재 시각과 next_expected_at 을 비교한다. */
export function recomputeSchedule(
  nextExpectedAt: string | null | undefined,
  now: Date,
  pendingWindowHours = 24,
  graceHours = 36,
): ScheduleState {
  if (!nextExpectedAt) return 'on_schedule'
  const t = new Date(nextExpectedAt).getTime()
  const n = now.getTime()
  if (n > t + graceHours * 3600_000) return 'overdue'
  if (n >= t - pendingWindowHours * 3600_000) return 'pending_release'
  return 'on_schedule'
}

export const VALIDITY_LABEL: Record<DataValidity, string> = {
  valid: '관측치 유효',
  fetch_failed: '갱신 실패 — 마지막 정상 값',
  insufficient_history: '이력 부족',
  restricted_link_only: '출처 링크 전용',
}

export const SCHEDULE_LABEL: Record<ScheduleState, string> = {
  on_schedule: '일정대로',
  pending_release: '확인 대기 (발표 예정)',
  overdue: '갱신 누락 (예정 시각 초과)',
}

export const SYNC_LABEL: Record<ClientSyncState, string> = {
  online_fresh: '최신 공개 자료',
  offline_cached: '오프라인 — 저장된 자료',
  refresh_failed: '갱신 실패 — 마지막 정상 자료',
  no_cache: '자료 없음',
}

export const DOMAIN_LABEL: Record<string, string> = {
  credit: '신용',
  employment: '고용',
  earnings: '실적',
}

export const RISK_DIRECTION_LABEL: Record<RiskDirection, string> = {
  higher_is_riskier: '값이 높아질수록 위험 방향',
  lower_is_riskier: '값이 낮아질수록 위험 방향',
  two_sided: '양방향 급변 주의',
  context_dependent: '맥락에 따라 달라짐',
}

export const PRECISION_LABEL: Record<string, string> = {
  timestamp: '시각 기준',
  date_only: '날짜 기준',
  unknown: '정밀도 미상',
}

export const REASON_LABEL: Record<string, string> = {
  manual_entry_missing: '수동 입력 대기 — 아직 입력된 수치가 없습니다',
  no_data: '수집된 수치가 없습니다',
  fetch_failed: '이번 수집에 실패했습니다',
  local_source_not_configured: '개인 PC 심화 분석에서만 계산합니다',
  fewer_than_two_observations: '비교할 관측치가 부족합니다',
  link_only_public_build: '공개본 출처 링크 전용',
  next_release_pending_release: '다음 발표 대기 중',
  next_release_overdue: '다음 발표 예정 시각 초과',
  insufficient_comparison: '비교할 표본이 부족합니다',
  no_indicator: '연결된 지표가 없습니다',
  insufficient_history: '이력 부족',
  insufficient_samples: '표본 수 부족',
  zero_std: '과거 변화 표준편차가 0',
  no_current_change: '현재 구간 변화 없음',
  no_prior_year_same_window: '전년 동일 구간 자료 없음',
  no_observation_on_or_before_target: '비교 기준일 이전 자료 없음',
  overdue: '예정 시각 초과',
}

export function reasonLabel(reason?: string | null): string {
  if (!reason) return ''
  if (reason.startsWith('input_fetch_failed:')) return `입력 지표(${reason.split(':')[1]}) 수집 실패`
  const yr = /^insufficient_history_(\d+)y_only$/.exec(reason)
  if (yr) return `최근 ${yr[1]}년 이력만 제공`
  return REASON_LABEL[reason] ?? reason
}

export function formatAlertReason(raw: string, catalog?: Map<string, CatalogIndicator>): string {
  const idx = raw.indexOf(':')
  if (idx <= 0) return reasonLabel(raw)
  const id = raw.slice(0, idx)
  const code = raw.slice(idx + 1)
  const name = catalog?.get(id)?.short_name ?? catalog?.get(id)?.name ?? id
  return `${name}: ${reasonLabel(code)}`
}
