// 클라이언트 연산 규칙 (pipeline/src/guri_pipeline/compute.py 와 동일 규칙)
import type { SeriesFile, SeriesRow } from './types'

export interface Point {
  date: string
  value: number
  availableAt: string
  backfill: boolean
  revised: boolean
}

function round(x: number, nd: number): number {
  const f = 10 ** nd
  return Math.round((x + 0) * f) / f
}

/** Δbp = (현재 − 과거) × 100 */
export function deltaBp(current: number, previous: number): number {
  return round((current - previous) * 100, 4)
}

export function delta(current: number, previous: number, _unit: string, diffUnit: string): number | null {
  if (diffUnit === 'bp') return deltaBp(current, previous)
  if (diffUnit === '%') return previous === 0 ? null : round((current / previous - 1) * 100, 4)
  return round(current - previous, 6)
}

/**
 * Point-in-Time 선택: 관측일별로 available_at <= decision_at 인 마지막 버전.
 * 상세 시계열은 append-only 라서 과거 스냅샷의 decision_at 으로도 같은 값을 재현한다.
 */
export function selectAsOf(rows: SeriesRow[], decisionAt: string): Point[] {
  const cutoff = new Date(decisionAt).getTime()
  const chosen = new Map<string, { row: SeriesRow; t: number; count: number }>()
  for (const row of rows) {
    const t = new Date(row[2]).getTime()
    if (t > cutoff) continue
    const prev = chosen.get(row[0])
    if (!prev) chosen.set(row[0], { row, t, count: 1 })
    else if (t >= prev.t) chosen.set(row[0], { row, t, count: prev.count + 1 })
    else prev.count += 1
  }
  return [...chosen.keys()].sort().map((d) => {
    const { row, count } = chosen.get(d)!
    return { date: d, value: row[1], availableAt: row[2], backfill: row[3] === 1, revised: count > 1 }
  })
}

export function seriesAsOf(file: SeriesFile, decisionAt: string): Point[] {
  return selectAsOf(file.rows, decisionAt)
}

/** 관측일별 버전 목록 (수정 이력) */
export function versionsByDate(rows: SeriesRow[], decisionAt: string): Map<string, { value: number; availableAt: string }[]> {
  const cutoff = new Date(decisionAt).getTime()
  const m = new Map<string, { value: number; availableAt: string }[]>()
  for (const r of rows) {
    if (new Date(r[2]).getTime() > cutoff) continue
    const list = m.get(r[0]) ?? []
    list.push({ value: r[1], availableAt: r[2] })
    m.set(r[0], list)
  }
  for (const list of m.values()) list.sort((a, b) => a.availableAt.localeCompare(b.availableAt))
  return m
}

/** 목표일이 휴일이면 그 이전 가장 가까운 유효 관측치 */
export function onOrBefore(points: Point[], target: string, hi = points.length): Point | null {
  let lo = 0
  let top = hi - 1
  let found: Point | null = null
  while (lo <= top) {
    const mid = (lo + top) >> 1
    if (points[mid].date <= target) {
      found = points[mid]
      lo = mid + 1
    } else top = mid - 1
  }
  return found
}

export function addDays(date: string, days: number): string {
  const d = new Date(date + 'T00:00:00Z')
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}

export function addMonths(date: string, months: number): string {
  const [y, m, day] = date.split('-').map(Number)
  const curLast = new Date(Date.UTC(y, m, 0)).getUTCDate()
  const total = y * 12 + (m - 1) + months
  const ny = Math.floor(total / 12)
  const nm = (total % 12) + 1
  const last = new Date(Date.UTC(ny, nm, 0)).getUTCDate()
  // 말일 관측치(예: 11-30)는 대상 월의 말일(10-31)로 맞춘다 (pipeline/compute.py 와 동일 규칙)
  const targetDay = day === curLast ? last : Math.min(day, last)
  return `${ny}-${String(nm).padStart(2, '0')}-${String(targetDay).padStart(2, '0')}`
}

export const PERIODS: Record<string, { label: string; days?: number; months?: number }> = {
  '1w': { label: '1주', days: 7 },
  '4w': { label: '4주', days: 28 },
  '13w': { label: '13주', days: 91 },
  '1m': { label: '1개월', months: 1 },
  '3m': { label: '3개월', months: 3 },
  '1y': { label: '1년', months: 12 },
  '5y': { label: '5년', months: 60 },
}

export function periodStart(end: string, period: string): string {
  const p = PERIODS[period] ?? PERIODS['4w']
  return p.days ? addDays(end, -p.days) : addMonths(end, -(p.months ?? 1))
}

export interface PeriodChange {
  startDate: string | null
  endDate: string
  startValue: number | null
  endValue: number
  delta: number | null
}

/** 기간 누적 변화: 끝점은 마지막 관측치(또는 지정일), 시작점은 목표일 이전 가장 가까운 관측치 */
export function periodChange(points: Point[], period: string, unit: string, diffUnit: string, endDate?: string): PeriodChange | null {
  if (!points.length) return null
  const endIdx = endDate ? points.findIndex((p) => p.date === endDate) : points.length - 1
  if (endIdx < 0) return null
  const end = points[endIdx]
  const start = onOrBefore(points, periodStart(end.date, period), endIdx)
  return {
    startDate: start?.date ?? null,
    endDate: end.date,
    startValue: start?.value ?? null,
    endValue: end.value,
    delta: start ? delta(end.value, start.value, unit, diffUnit) : null,
  }
}

export function valueOn(points: Point[], date: string): Point | null {
  const p = onOrBefore(points, date)
  return p
}

export function exactValue(points: Point[], date: string): Point | null {
  return points.find((p) => p.date === date) ?? null
}

/** 사례 A: 명목 변화 = 실질 변화 + 차이 변화 (산술 분해, 반올림 오차 표시) */
export function additiveDecomposition(total: number | null, parts: (number | null)[]) {
  if (total === null || parts.some((p) => p === null)) return null
  const sum = parts.reduce<number>((a, b) => a + (b as number), 0)
  return { total, parts: parts as number[], sum: round(sum, 4), residual: round(total - sum, 4) }
}

/** 단순 이동평균(SMA). 관측치가 window 미만이면 빈 배열을 돌려준다 (추정·보간 없음). */
export function movingAverage(points: Point[], window: number): Point[] {
  if (window < 2 || points.length < window) return []
  const out: Point[] = []
  let sum = 0
  for (let i = 0; i < points.length; i++) {
    sum += points[i].value
    if (i >= window) sum -= points[i - window].value
    if (i >= window - 1) {
      out.push({ ...points[i], value: round(sum / window, 6), revised: false })
    }
  }
  return out
}

export function maPresetsFor(freq: string): { window: number; label: string }[] {
  if (freq === 'daily') return [{ window: 20, label: '20일선' }, { window: 200, label: '200일선' }]
  if (freq === 'weekly') return [{ window: 4, label: '4주선' }, { window: 20, label: '20주선' }]
  if (freq === 'monthly') return [{ window: 3, label: '3개월선' }, { window: 12, label: '12개월선' }]
  return []
}
