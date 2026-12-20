// 실험실(Phase 3) 계산: 발표 시점을 지킨 조건 판정, 이후 변화 분포, 사건 병합 (SPECSHEET §8 의 웹 축소판)
// - 조건은 '첫 발표값'과 그 available_at 으로 판정 (당시 알 수 있던 값)
// - 결과는 신호 확정 이후 첫 관측일부터 측정 (이미 지난 구간을 결과로 세지 않음)
import type { SeriesRow } from './types'
import { addDays, onOrBefore, selectAsOf, type Point } from './compute'

export interface Release {
  date: string
  value: number
  availableAt: string
}

/** 관측일별 첫 발표값 (정정 전 값) */
export function firstReleases(rows: SeriesRow[], decisionAt: string): Release[] {
  const cutoff = new Date(decisionAt).getTime()
  const m = new Map<string, Release>()
  for (const [date, value, availableAt] of rows) {
    const t = new Date(availableAt).getTime()
    if (t > cutoff) continue
    const prev = m.get(date)
    if (!prev || t < new Date(prev.availableAt).getTime()) m.set(date, { date, value, availableAt })
  }
  return [...m.values()].sort((a, b) => a.date.localeCompare(b.date))
}

export type Direction = 'up' | 'down'

export interface ConditionSpec {
  indicatorId: string
  windowDays: number
  direction: Direction
  threshold: number
  diffUnit: string
}

export interface OutcomeSpec {
  indicatorId: string
  horizonDays: number
  diffUnit: string
}

export interface Signal {
  date: string
  availableAt: string
  change: number
}

function change(a: number, b: number, diffUnit: string): number | null {
  if (diffUnit === 'bp') return Math.round((b - a) * 100 * 1e4) / 1e4
  if (diffUnit === '%') return a === 0 ? null : Math.round((b / a - 1) * 100 * 1e4) / 1e4
  return Math.round((b - a) * 1e6) / 1e6
}

/** 각 관측일에서 windowDays 이전(이하 가장 가까운) 첫 발표값 대비 변화가 조건을 만족하는지 */
function conditionChanges(releases: Release[], spec: ConditionSpec): Signal[] {
  const out: Signal[] = []
  const pts: Point[] = releases.map((r) => ({ date: r.date, value: r.value, availableAt: r.availableAt, backfill: false, revised: false }))
  for (let i = 1; i < releases.length; i++) {
    const r = releases[i]
    const base = onOrBefore(pts, addDays(r.date, -spec.windowDays), i)
    if (!base) continue
    const c = change(base.value, r.value, spec.diffUnit)
    if (c === null) continue
    // 조건 판정 시각 = 두 값 중 늦게 공개된 시각
    const avail = new Date(base.availableAt).getTime() > new Date(r.availableAt).getTime() ? base.availableAt : r.availableAt
    out.push({ date: r.date, availableAt: avail, change: c })
  }
  return out
}

function meetsThreshold(s: Signal, spec: ConditionSpec): boolean {
  return spec.direction === 'up' ? s.change >= Math.abs(spec.threshold) : s.change <= -Math.abs(spec.threshold)
}

export function conditionSignals(releases: Release[], spec: ConditionSpec): Signal[] {
  return conditionChanges(releases, spec).filter((s) => meetsThreshold(s, spec))
}

/** KST 기준 날짜 문자열 */
export function kstDate(iso: string): string {
  return new Date(new Date(iso).getTime() + 9 * 3600_000).toISOString().slice(0, 10)
}

export interface Forward {
  start: string
  end: string
  change: number
}

/** 가린 채 다시 보기의 기준값과 각 시점의 관측값 */
export function replayValues(rows: SeriesRow[], cutoff: string, horizons: number[], decisionAt: string) {
  return [0, ...horizons].map((days) => {
    const target = addDays(cutoff, days)
    const asOf = `${target}T23:59:59+09:00`
    if (Date.parse(asOf) > Date.parse(decisionAt)) return null
    return onOrBefore(selectAsOf(rows, asOf), target)
  })
}

/** 신호 확정 다음 날 이후 첫 관측일부터 horizonDays 뒤(이하 가장 가까운)까지의 변화. 미래 자료가 부족하면 null */
export function forwardChange(outcome: Point[], availableAt: string, spec: OutcomeSpec): Forward | null {
  const after = kstDate(availableAt)
  if (!outcome.length || after < outcome[0].date) return null
  let lo = 0
  let hi = outcome.length
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (outcome[mid].date <= after) lo = mid + 1
    else hi = mid
  }
  const start = outcome[lo]
  if (!start) return null
  const target = addDays(start.date, spec.horizonDays)
  const last = outcome[outcome.length - 1]
  if (!last || last.date < target) return null
  const end = onOrBefore(outcome, target)
  if (!end || end.date <= start.date) return null
  const c = change(start.value, end.value, spec.diffUnit)
  return c === null ? null : { start: start.date, end: end.date, change: c }
}

/** 관측일이 아니라 신호가 실제 확정된 KST 날짜 순으로 묶는다. */
export function mergeEvents(signals: Signal[], gapDays: number): Signal[][] {
  const events: Signal[][] = []
  for (const s of [...signals].sort((a, b) => Date.parse(a.availableAt) - Date.parse(b.availableAt))) {
    const cur = events[events.length - 1]
    if (cur && kstDate(s.availableAt) <= addDays(kstDate(cur[cur.length - 1].availableAt), gapDays)) cur.push(s)
    else events.push([s])
  }
  return events
}

export interface Distribution {
  n: number
  median: number | null
  p10: number | null
  p90: number | null
  shareUp: number | null
}

function quantile(sorted: number[], q: number): number | null {
  if (!sorted.length) return null
  const pos = (sorted.length - 1) * q
  const lo = Math.floor(pos)
  const hi = Math.ceil(pos)
  return Math.round((sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo)) * 1e4) / 1e4
}

export function distribution(values: number[]): Distribution {
  const s = [...values].sort((a, b) => a - b)
  return {
    n: s.length,
    median: quantile(s, 0.5),
    p10: quantile(s, 0.1),
    p90: quantile(s, 0.9),
    shareUp: s.length ? Math.round((s.filter((v) => v > 0).length / s.length) * 1000) / 10 : null,
  }
}

export const EVENT_GAP_DAYS = 14

export interface LabResult {
  signals: number
  events: { first: Signal; count: number; forward: Forward | null }[]
  conditional: Distribution
  baseline: Distribution
  commonStart: string | null
  commonEnd: string | null
}

/**
 * 조건부 분포(사건 단위: 각 사건의 첫 신호만 사용) vs 같은 공통 기간의 무조건 분포.
 */
export function runLab(condRows: SeriesRow[], outcome: Point[], cond: ConditionSpec, out: OutcomeSpec, decisionAt: string): LabResult {
  const releases = firstReleases(condRows, decisionAt)
  // 결과 지표 이력이 시작되기 전의 신호를 모두 첫 관측치에 연결하면 같은 경로를 여러 번 세게 된다.
  const eligible = conditionChanges(releases, cond).filter((s) => {
    const day = kstDate(s.availableAt)
    return outcome.length && day >= outcome[0].date && day <= outcome[outcome.length - 1].date
  })
  const days = eligible.map((s) => kstDate(s.availableAt)).sort()
  const commonStart = days[0] ?? null
  const commonEnd = days.at(-1) ?? null
  const signals = eligible.filter((s) => meetsThreshold(s, cond))
  // 연속 신호(직전 신호와 14일 이내)는 하나의 사건으로 병합
  const merged = mergeEvents(signals, EVENT_GAP_DAYS)
  const events = merged.map((ev) => ({ first: ev[0], count: ev.length, forward: forwardChange(outcome, ev[0].availableAt, out) }))
  const conditional = distribution(events.map((e) => e.forward?.change).filter((v): v is number => typeof v === 'number'))
  // 무조건 분포도 같은 발표 일정에서 출발한다. 한꺼번에 공개된 값은 결과 시작일별 한 번만 센다.
  const base = new Map<string, number>()
  for (const s of eligible) {
    const forward = forwardChange(outcome, s.availableAt, out)
    if (forward) base.set(forward.start, forward.change)
  }
  return { signals: signals.length, events, conditional, baseline: distribution([...base.values()]), commonStart, commonEnd }
}

/** 조건 사양 비교용 키 (사전 고정 vs 사후 변경 판정) */
export function specKey(c: ConditionSpec, o: OutcomeSpec): string {
  return JSON.stringify([c.indicatorId, c.windowDays, c.direction, c.threshold, o.indicatorId, o.horizonDays])
}
