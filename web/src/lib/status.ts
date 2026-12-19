// 3축 상태 (data_validity · schedule_state · client_sync_state) 표시 규칙
import type { ClientSyncState, DataValidity, ScheduleState } from './types'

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

export const REASON_LABEL: Record<string, string> = {
  manual_entry_missing: '수동 입력 대기 — 아직 입력된 수치가 없습니다',
  no_data: '수집된 수치가 없습니다',
  fetch_failed: '이번 수집에 실패했습니다',
  local_source_not_configured: '개인 PC 심화 분석에서만 계산합니다',
  fewer_than_two_observations: '비교할 관측치가 부족합니다',
}

export function reasonLabel(reason?: string): string {
  if (!reason) return ''
  if (reason.startsWith('input_fetch_failed:')) return `입력 지표(${reason.split(':')[1]}) 수집 실패`
  return REASON_LABEL[reason] ?? reason
}
