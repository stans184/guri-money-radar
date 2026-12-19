// 공개 질문 링크: 공개 질문 ID + 공개 snapshot_id + 선택 기간만 담는다 (개인 메모·답변 제외, AC-17).

const ALLOWED_PERIODS = new Set(['1w', '4w', '13w', '1m', '3m', '1y', '5y', 'example'])
const ID_RE = /^[a-z0-9_]{1,64}$/
const SNAP_RE = /^snap_\d{8}T\d{6}KST$/

export interface ShareParams {
  questionId: string
  snapshotId: string
  period: string
}

export function buildSharePath(p: ShareParams): string {
  if (!ID_RE.test(p.questionId)) throw new Error('invalid_question_id')
  if (!SNAP_RE.test(p.snapshotId)) throw new Error('invalid_snapshot_id')
  if (!ALLOWED_PERIODS.has(p.period)) throw new Error('invalid_period')
  const q = new URLSearchParams({ s: p.snapshotId, p: p.period })
  return `#/q/${p.questionId}?${q.toString()}`
}

export function buildShareUrl(p: ShareParams, origin = location.origin, base = import.meta.env.BASE_URL): string {
  return `${origin}${base}${buildSharePath(p)}`
}

export function parseShareParams(questionId: string | undefined, search: URLSearchParams): ShareParams | null {
  if (!questionId || !ID_RE.test(questionId)) return null
  const s = search.get('s') ?? ''
  const period = search.get('p') ?? '4w'
  if (!SNAP_RE.test(s)) return null
  return { questionId, snapshotId: s, period: ALLOWED_PERIODS.has(period) ? period : '4w' }
}
