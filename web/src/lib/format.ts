// 표시 형식: 화면 시각은 KST, 색상과 함께 '증가 · 감소 · 미확인' 문구를 병기한다.

const KST_FMT = new Intl.DateTimeFormat('ko-KR', {
  timeZone: 'Asia/Seoul',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})

export function formatKst(iso: string | null | undefined): string {
  if (!iso) return '—'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return '—'
  const parts = Object.fromEntries(KST_FMT.formatToParts(d).map((p) => [p.type, p.value]))
  return `${parts.year}-${parts.month}-${parts.day} ${parts.hour}:${parts.minute} KST`
}

export function formatDate(d: string | null | undefined): string {
  return d ?? '—'
}

export function formatNumber(v: number | null | undefined, decimals = 2): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return '—'
  return v.toLocaleString('ko-KR', { minimumFractionDigits: decimals, maximumFractionDigits: decimals })
}

export function formatValue(v: number | null | undefined, unit: string, decimals = 2): string {
  if (v === null || v === undefined) return '—'
  const n = formatNumber(v, decimals)
  if (unit === '%' || unit === '%p') return `${n}${unit}`
  return `${n} ${unit}`
}

export type Direction = 'up' | 'down' | 'flat' | 'unknown'

export function direction(delta: number | null | undefined): Direction {
  if (delta === null || delta === undefined || !Number.isFinite(delta)) return 'unknown'
  if (Math.abs(delta) < 1e-9) return 'flat'
  return delta > 0 ? 'up' : 'down'
}

export const DIRECTION_LABEL: Record<Direction, string> = {
  up: '증가',
  down: '감소',
  flat: '변화 없음',
  unknown: '미확인',
}

export function deltaDecimals(diffUnit: string, fallback = 2): number {
  if (diffUnit === 'bp') return 0
  if (diffUnit === '%' || diffUnit === '%p') return 1
  if (diffUnit === 'pt') return 3
  // 셀 수 있는 단위·정수로 발표되는 금액은 소수점 없이
  if (['건', '계약', '명', '점', '백만 달러'].includes(diffUnit)) return 0
  return fallback
}

export function formatDelta(delta: number | null | undefined, diffUnit: string, decimals?: number): string {
  if (delta === null || delta === undefined || !Number.isFinite(delta)) return '미확인'
  const d = decimals ?? deltaDecimals(diffUnit)
  const abs = formatNumber(Math.abs(delta), d)
  const sign = delta > 0 ? '+' : delta < 0 ? '−' : '±'
  if (diffUnit === 'bp' || diffUnit === '%' || diffUnit === '%p') return `${sign}${abs}${diffUnit}`
  return `${sign}${abs} ${diffUnit}`
}

export const MEASUREMENT_LABEL: Record<string, string> = {
  price: '거래 가격',
  stock: '특정 시점의 잔액(Stock)',
  flow: '일정 기간의 흐름(Flow)',
  amount: '금액',
  volume: '물량',
  survey: '설문',
  estimate: '전망·추정',
  ratio: '비율·차이·지수',
  position: '포지션(계약 수)',
}

export const FREQUENCY_LABEL: Record<string, string> = {
  daily: '매일',
  weekly: '매주',
  monthly: '매월',
  quarterly: '분기',
  intramonth: '월중(10일·20일)',
}

export function relativeDays(fromIso: string, to = new Date()): number {
  return Math.round((to.getTime() - new Date(fromIso).getTime()) / 86400000)
}

export function todayKst(now = new Date()): string {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit' })
      .formatToParts(now)
      .map((p) => [p.type, p.value]),
  )
  return `${parts.year}-${parts.month}-${parts.day}`
}

export const CHANGE_TYPE_LABEL: Record<'new_release' | 'revision' | 'both' | 'none', string> = {
  new_release: '신규 발표',
  revision: '정정',
  both: '신규 발표 + 정정',
  none: '새 자료 없음',
}
