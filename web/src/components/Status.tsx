import type { ReactNode } from 'react'
import type { CardState, ClientSyncState, IndicatorCard, ReferenceGauge, SourceLinkCard } from '../lib/types'
import { reasonLabel, scheduleOf, SCHEDULE_LABEL, SYNC_LABEL, VALIDITY_LABEL, type ReleaseLike } from '../lib/status'
import { DIRECTION_LABEL, direction, formatDelta, formatKst, formatNumber, formatValue } from '../lib/format'
import { Badge, cx, ExternalLink } from './ui'

export function SyncBadge({ state }: { state: ClientSyncState | 'loading' }) {
  if (state === 'loading') return <Badge>불러오는 중</Badge>
  const tone = state === 'online_fresh' ? 'ok' : state === 'no_cache' ? 'danger' : 'warn'
  return <Badge tone={tone}>{SYNC_LABEL[state]}</Badge>
}

/** 3축 상태를 각각 독립 표시: 관측 유효성 · 발표 일정 (기기 연결 상태는 상단 배지) */
export function StateBadges({ card, now, compact, release }: { card: IndicatorCard; now: Date; compact?: boolean; release?: ReleaseLike }) {
  const st: CardState = card.state
  const sched = scheduleOf(card, now, release)
  return (
    <span className="inline-flex flex-wrap gap-1">
      {st.data_validity !== 'valid' && (
        <Badge tone={st.data_validity === 'restricted_link_only' ? 'link' : st.reason === 'manual_entry_missing' ? 'warn' : 'danger'}>{validityLabel(card)}</Badge>
      )}
      {sched !== 'on_schedule' && <Badge tone={sched === 'overdue' ? 'danger' : 'warn'}>{SCHEDULE_LABEL[sched]}</Badge>}
      {!compact && st.data_validity === 'valid' && sched === 'on_schedule' && <Badge tone="ok">관측치 유효 · 일정대로</Badge>}
    </span>
  )
}

/** 수치 유무에 따라 '마지막 정상 값' 문구를 붙인다 (값이 없으면 대체 값이 있는 것처럼 보이지 않게) */
export function validityLabel(card: IndicatorCard): string {
  const st = card.state
  if (st.data_validity === 'fetch_failed') {
    if (st.reason === 'manual_entry_missing') return '수동 입력 대기'
    const hasValue = ('current_value' in card && card.current_value !== undefined) || ('windows' in card && card.windows.length > 0)
    return hasValue ? VALIDITY_LABEL.fetch_failed : '갱신 실패 — 표시할 값 없음'
  }
  return VALIDITY_LABEL[st.data_validity]
}

/** 출처 링크 카드 — 수치 누락(오류) 카드와 시각적으로 명확히 구별 (점선 테두리, 파란 계열) */
export function SourceLinkCardView({ card }: { card: SourceLinkCard }) {
  return (
    <div className="rounded-[var(--radius-card)] border-2 border-dashed border-accent/40 bg-link-soft p-4">
      <div className="mb-1 flex flex-wrap items-center gap-2">
        <Badge tone="link">출처 링크 카드</Badge>
        <span className="text-xs text-muted">공개본은 권리 제한으로 수치를 싣지 않습니다 — 오류가 아닙니다</span>
      </div>
      <div className="font-bold">{card.name}</div>
      <div className="mt-1 text-sm text-muted">
        {card.source.provider} · <span className="num">{card.source.series_id}</span>
      </div>
      {card.source.rights_label && <div className="mt-1 text-xs text-muted">권리: {card.source.rights_label}</div>}
      {(card.last_checked_at || card.next_expected_at) && (
        <div className="mt-1 text-xs text-muted">
          마지막 확인 {formatKst(card.last_checked_at)} · 다음 확인 예정 {formatKst(card.next_expected_at)}
        </div>
      )}
      <div className="mt-2">
        <ExternalLink href={card.source.url}>원문에서 직접 확인</ExternalLink>
      </div>
    </div>
  )
}

/** 수치 누락·갱신 실패 오류 카드 (실선, 붉은 계열) */
export function ErrorCardView({ name, state, children }: { name: string; state: CardState; children?: ReactNode }) {
  return (
    <div className="rounded-[var(--radius-card)] border-2 border-danger/40 bg-danger-soft p-4">
      <div className="mb-1 flex flex-wrap items-center gap-2">
        <Badge tone="danger">수치 없음</Badge>
        <span className="text-xs text-danger">{state.reason === 'manual_entry_missing' ? '수동 입력 대기' : VALIDITY_LABEL[state.data_validity]}</span>
      </div>
      <div className="font-bold">{name}</div>
      {state.reason && <div className="mt-1 text-sm text-danger">{reasonLabel(state.reason)}</div>}
      {children}
    </div>
  )
}

export function DeltaText({ delta, diffUnit, className, decimals }: { delta: number | null | undefined; diffUnit: string; className?: string; decimals?: number }) {
  const dir = direction(delta)
  const color = dir === 'up' ? 'text-up' : dir === 'down' ? 'text-down' : 'text-muted'
  const arrow = dir === 'up' ? '▲' : dir === 'down' ? '▼' : dir === 'flat' ? '＝' : '?'
  return (
    <span className={cx('num font-semibold', color, className)}>
      <span aria-hidden>{arrow} </span>
      {DIRECTION_LABEL[dir]} {dir !== 'unknown' && formatDelta(delta, diffUnit, decimals)}
    </span>
  )
}

/** 주식 앱처럼 채운 알약 모양의 변화 표시 (색 + ▲▼ + 증가·감소 문구를 함께) */
export function DeltaPill({ delta, diffUnit, className, decimals }: { delta: number | null | undefined; diffUnit: string; className?: string; decimals?: number }) {
  const dir = direction(delta)
  const tone = dir === 'up' ? 'bg-up-fill text-white' : dir === 'down' ? 'bg-down-fill text-white' : 'bg-fill text-muted'
  const arrow = dir === 'up' ? '▲' : dir === 'down' ? '▼' : dir === 'flat' ? '＝' : '?'
  return (
    <span className={cx('num inline-flex items-center gap-1 rounded-[7px] px-2 py-[3px] text-[0.8125rem] font-semibold leading-tight', tone, className)}>
      <span aria-hidden>{arrow}</span>
      {DIRECTION_LABEL[dir]} {dir !== 'unknown' && formatDelta(delta, diffUnit, decimals)}
    </span>
  )
}

export function ValueText({ value, unit, decimals, className }: { value: number | null | undefined; unit: string; decimals?: number; className?: string }) {
  return <span className={cx('num font-bold', className)}>{formatValue(value, unit, decimals)}</span>
}

/** 큰 숫자: 숫자는 한 덩어리로, 단위는 작게 붙이되 좁은 화면에선 다음 줄로 (단위·부호는 항상 보존) */
export function BigValue({ value, unit, decimals, className }: { value: number | null | undefined; unit: string; decimals?: number; className?: string }) {
  if (value === null || value === undefined) return <span className={cx('num font-bold', className)}>—</span>
  const n = formatNumber(value, decimals ?? 2)
  const tight = unit === '%' || unit === '%p'
  return (
    <span className={cx('font-bold leading-tight tracking-tight', className)}>
      <span className="num">
        {n}
        {tight ? unit : ''}
      </span>
      {!tight && (
        <>
          {' '}
          <span className="whitespace-nowrap text-[0.6em] font-semibold">{unit}</span>
        </>
      )}
    </span>
  )
}

export function Sparkline({ points, className }: { points: [string, number][]; className?: string }) {
  if (points.length < 2) return null
  const vals = points.map((p) => p[1])
  const min = Math.min(...vals)
  const max = Math.max(...vals)
  const w = 120
  const h = 32
  const span = max - min || 1
  const d = points.map((p, i) => `${i === 0 ? 'M' : 'L'}${((i / (points.length - 1)) * w).toFixed(1)},${(h - ((p[1] - min) / span) * h).toFixed(1)}`).join(' ')
  return (
    <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" className={cx('overflow-visible', /\bw-/.test(className ?? '') ? '' : 'h-8 w-28', className)} aria-hidden>
      <path d={d} fill="none" stroke="currentColor" strokeWidth="1.8" vectorEffect="non-scaling-stroke" />
    </svg>
  )
}

function clampPct(value: number, min: number, max: number): number {
  if (max <= min) return 0
  return Math.max(0, Math.min(100, ((value - min) / (max - min)) * 100))
}

/** 참고 눈금 게이지 — 장기 범위와 참고 기준선을 한눈에 보여준다 (매매 기준 아님). */
export function GaugeBar({
  value,
  gauge,
  unit,
  decimals = 2,
  compact,
  className,
}: {
  value: number | null | undefined
  gauge: ReferenceGauge
  unit: string
  decimals?: number
  compact?: boolean
  className?: string
}) {
  const hasVal = value !== null && value !== undefined && Number.isFinite(value)
  const pos = hasVal ? clampPct(value, gauge.min, gauge.max) : null
  const outOfRange = hasVal && (value < gauge.min || value > gauge.max)
  const tickSummary = gauge.ticks.map((t) => t.label).join(' · ')
  return (
    <div
      role="meter"
      aria-valuemin={gauge.min}
      aria-valuemax={gauge.max}
      aria-valuenow={hasVal ? value : undefined}
      aria-label={`참고 눈금 ${gauge.min}~${gauge.max}, 현재 ${hasVal ? formatValue(value, unit, decimals) : '미확인'}${tickSummary ? `, 참고선 ${tickSummary}` : ''}`}
      className={cx('flex flex-col gap-1', className)}
    >
      <div className="relative my-1 h-1.5 w-full rounded-full bg-fill">
        {gauge.ticks.map((t) => {
          const left = clampPct(t.at, gauge.min, gauge.max)
          return <span key={`${t.at}-${t.label}`} aria-hidden className="absolute -top-0.5 h-2.5 w-[1.5px] -translate-x-1/2 rounded-full bg-muted/75" style={{ left: `${left}%` }} />
        })}
        {pos !== null && (
          <span
            aria-hidden
            className={cx('absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-surface', outOfRange ? 'bg-warn' : 'bg-accent')}
            style={{ left: `${pos}%` }}
          />
        )}
      </div>
      <div className="flex items-baseline justify-between gap-1 text-[0.6875rem] leading-tight text-muted">
        <span className="num">{formatNumber(gauge.min, gauge.min % 1 === 0 ? 0 : 1)}</span>
        {tickSummary && <span className="num truncate text-center">기준 {tickSummary}</span>}
        <span className="num">{formatNumber(gauge.max, gauge.max % 1 === 0 ? 0 : 1)}</span>
      </div>
      {!compact && gauge.note && (
        <p className="text-xs leading-relaxed text-muted">
          {gauge.note}
          {outOfRange && ' 현재 값은 참고 눈금 범위 밖에 있습니다.'}
        </p>
      )}
    </div>
  )
}
