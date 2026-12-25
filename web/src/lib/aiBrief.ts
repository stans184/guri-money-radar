// 'AI로 더 알아보기': 지금 보고 있는 화면의 핵심 수치·기간·배경을 각자의 AI 에 붙여 넣을 글로 만든다.
// 앱은 어떤 AI 에도 직접 연결하지 않는다 (서버 LLM 없음, 전송·저장 없음). 순수 함수만 둔다.
// 로컬 빌드는 link_only 카드에도 값이 들어 있다. 복사·공유 직전에 공개 정책을 다시 확인한다.
import { delta as deltaOf, PERIODS, type Point } from './compute'
import { FREQUENCY_LABEL, formatDelta, formatKst, formatValue, MEASUREMENT_LABEL } from './format'
import { evaluateMacroChecklist, MACRO_PILLAR_IDS, MACRO_RESTRICTED_LINK_IDS } from './macroFrame'
import { checksAt, DOMAIN_LABEL, reasonLabel, scheduleOf, SCHEDULE_LABEL } from './status'
import type { Catalog, CatalogIndicator, DataCard, IndicatorCard, PartialCard, RiskDirection, Summary } from './types'

export type AiFocus = 'understand' | 'causes' | 'history' | 'perspectives'

export const FOCUS_LABEL: Record<AiFocus, string> = {
  understand: '흐름 이해',
  causes: '원인 찾기',
  history: '과거 비교',
  perspectives: '다중 관점',
}

const RISK_LABEL: Record<RiskDirection, string> = {
  higher_is_riskier: '값이 높아질수록 위험 신호로 보는 경우가 많음',
  lower_is_riskier: '값이 낮아질수록 위험 신호로 보는 경우가 많음',
  two_sided: '어느 방향이든 급변 자체를 주의해서 봄',
  context_dependent: '맥락에 따라 해석이 달라짐',
}

/** 모든 요청에 붙는 공통 조건 */
const GROUND_RULES = [
  '매수·매도 추천, 가격·금리 예측, 투자 판단은 하지 말아 주세요.',
  '원인을 단정하지 말고, 근거가 강한지 약한지 구분해 주세요. 확인되지 않은 것은 "미확인"으로 남겨 주세요.',
  '아래 수치가 알고 있는 값과 다르면 아래 수치를 기준으로 하되, 차이가 있다고 알려 주세요.',
  '뉴스·발표를 인용할 때는 날짜와 출처를 함께 적어 주세요. 검색할 수 없으면 그렇다고 말해 주세요.',
  '처음 보는 사람도 이해할 수 있는 한국어로, 단위(%, %p, bp 등)를 정확히 지켜 주세요.',
]

function focusAsks(focus: AiFocus, subject: string): string[] {
  if (focus === 'causes')
    return [
      `${subject}에서 크게 움직인 날짜(또는 주·월)를 짚어 주세요.`,
      '그 무렵의 관련 발표·뉴스·정책 일정을 찾아 날짜·출처와 함께 정리해 주세요.',
      '움직임을 설명할 수 있는 가설을 2~3개 세우고, 각 가설을 지지하거나 약화하는 자료가 무엇인지 알려 주세요.',
      '가설을 가려내려면 다음에 어떤 자료를 확인하면 되는지 알려 주세요.',
    ]
  if (focus === 'history')
    return [
      `${subject}의 수준과 변화 폭이 과거 어느 시기와 비슷한지 찾아 주세요 (아래 '지난 사례'도 참고).`,
      '그때와 지금의 같은 점과 다른 점을 비교해 주세요.',
      '그때 이후 실제로 어떤 일이 있었는지 알려 주세요. 단, 이번에도 같을 것이라고 단정하지 말아 주세요.',
      '비교할 때 주의할 점(자료 정의 변경, 시장 구조 변화 등)을 알려 주세요.',
    ]
  if (focus === 'perspectives')
    return [
      `${subject}를 네 가지 관점(① 추세·방향, ② 과거 범위 대비 위치, ③ 수급·포지션·유동성, ④ 거시·신용·고용 리스크)으로 나누어 각각 어떻게 읽히는지 정리해 주세요.`,
      '네 관점이 같은 방향을 가리키는 부분과 서로 엇갈리는 부분을 분명히 구분해 주세요.',
      '관점이 엇갈릴 때 성급히 결론 내리지 않으려면 다음에 추가로 확인해야 할 자료가 무엇인지 알려 주세요.',
      '각 관점에서 빠지기 쉬운 대표적인 오독이나 착시를 한 가지씩 짚어 주세요.',
    ]
  return [
    `${subject}에서 이 지표가 어떻게 움직였는지 쉬운 말로 설명해 주세요.`,
    '이런 움직임이 보통 어떤 뜻으로 해석되는지, 그리고 그렇게 해석하면 안 되는 경우는 언제인지 알려 주세요.',
    '같이 확인하면 좋은 지표 2~3개와 그 이유를 알려 주세요.',
    '이 자료만으로는 알 수 없는 것이 무엇인지 알려 주세요.',
  ]
}

// ---------------------------------------------------------------- 글 조립
interface Section {
  heading: string
  lines: string[]
}

export interface BriefDoc {
  title: string
  intro?: string
  question?: string | null
  focus: AiFocus
  subject: string
  sections: Section[]
  basis: { decisionAt: string; snapshotId: string; appUrl?: string; now?: Date }
}

export function renderBrief(doc: BriefDoc): string {
  const out: string[] = []
  out.push(`# ${doc.title}`)
  out.push(doc.intro ?? '아래는 공개 경제 자료를 정리한 학습용 메모입니다. 이 자료를 바탕으로 분석을 도와주세요.')
  out.push('')
  out.push(`## 부탁드리는 것 (${FOCUS_LABEL[doc.focus]})`)
  let n = 1
  if (doc.question) out.push(`${n++}. 특히 이 질문에 답해 주세요: “${doc.question}”`)
  for (const a of focusAsks(doc.focus, doc.subject)) out.push(`${n++}. ${a}`)
  out.push('')
  out.push('지켜 주세요:')
  for (const r of GROUND_RULES) out.push(`- ${r}`)
  for (const s of doc.sections) {
    const lines = s.lines.filter((l) => l !== '')
    if (!lines.length) continue
    out.push('')
    out.push(`## ${s.heading}`)
    out.push(...lines)
  }
  out.push('')
  out.push('---')
  out.push(`자료 기준 시각: ${formatKst(doc.basis.decisionAt)} (공개 스냅샷 ${doc.basis.snapshotId})${doc.basis.now ? ` · 복사 ${formatKst(doc.basis.now.toISOString())}` : ''}`)
  out.push(`출처: Guri Money Radar 공개 자료 정리${doc.basis.appUrl ? ` ${doc.basis.appUrl}` : ''} — 투자 자문이 아닙니다.`)
  return out.join('\n')
}

// ---------------------------------------------------------------- 시계열 요약
/** 표에 넣을 값: 자릿수 고정, 천 단위 구분 없음 (AI 가 숫자로 읽기 쉽게) */
export function rawNumber(v: number, decimals: number): string {
  return v.toFixed(Math.max(0, Math.min(6, decimals)))
}

/** 관측치가 많으면 주(또는 월) 마지막 값으로 줄인다. 시작·끝은 항상 포함. */
export function thinPoints(points: Point[], maxRows = 100): { rows: Point[]; note: string | null } {
  if (points.length <= maxRows) return { rows: points, note: null }
  for (const [unit, keyOf] of [
    ['주', weekKey],
    ['월', (d: string) => d.slice(0, 7)],
  ] as const) {
    const last = new Map<string, Point>()
    for (const p of points) last.set(keyOf(p.date), p)
    const rows = [...last.values()]
    if (rows[0] !== points[0]) rows.unshift(points[0])
    if (rows.length <= maxRows) return { rows, note: `관측치 ${points.length}개 중 ${unit}별 마지막 값 ${rows.length}개만 담았습니다 (시작·끝·최고·최저는 전체 기준).` }
  }
  const step = Math.ceil(points.length / maxRows)
  const rows = points.filter((_, i) => i % step === 0 || i === points.length - 1)
  return { rows, note: `관측치 ${points.length}개 중 ${rows.length}개를 고르게 뽑았습니다 (시작·끝·최고·최저는 전체 기준).` }
}

function weekKey(date: string): string {
  const d = new Date(date + 'T00:00:00Z')
  const dow = (d.getUTCDay() + 6) % 7 // 월=0
  d.setUTCDate(d.getUTCDate() - dow)
  return d.toISOString().slice(0, 10)
}

export interface RangeStats {
  start: Point
  end: Point
  delta: number | null
  max: Point
  min: Point
  mean: number
  n: number
  revised: number
  backfill: boolean
}

export function rangeStats(points: Point[], unit: string, diffUnit: string): RangeStats | null {
  if (!points.length) return null
  let max = points[0]
  let min = points[0]
  let sum = 0
  let revised = 0
  let backfill = false
  for (const p of points) {
    if (p.value > max.value) max = p
    if (p.value < min.value) min = p
    sum += p.value
    if (p.revised) revised += 1
    if (p.backfill) backfill = true
  }
  const start = points[0]
  const end = points[points.length - 1]
  return { start, end, delta: points.length > 1 ? deltaOf(end.value, start.value, unit, diffUnit) : null, max, min, mean: sum / points.length, n: points.length, revised, backfill }
}

// ---------------------------------------------------------------- 공통 조각
function indicatorInfoLines(ind: CatalogIndicator): string[] {
  const lines = [
    `- 이름: ${ind.name}${ind.short_name && ind.short_name !== ind.name ? ` (${ind.short_name})` : ''}`,
    `- 한 줄 요약: ${ind.plain_summary}`,
    `- 무엇을 재나: ${ind.measures_what}`,
    `- 측정 유형: ${MEASUREMENT_LABEL[ind.measurement_type] ?? ind.measurement_type}`,
    `- 단위: ${ind.unit} · 변화 단위: ${ind.diff_unit}${ind.diff_unit === 'bp' ? ' (1bp = 0.01%p)' : ''}`,
    `- 발표 주기: ${FREQUENCY_LABEL[ind.frequency] ?? ind.frequency}`,
    `- 출처: ${ind.source.provider} · ${ind.source.series_id} · ${ind.source.url}`,
  ]
  if (ind.source.rights_label) lines.push(`- 이용 조건: ${ind.source.rights_label}`)
  if (ind.formula_spec) lines.push(`- 산식: ${ind.formula_spec}`)
  if (ind.unit_example) lines.push(`- 단위 예시: ${ind.unit_example}`)
  if (ind.reference_gauge?.ticks.length) {
    lines.push(`- 참고 기준선: ${ind.reference_gauge.ticks.map((t) => t.label).join(' · ')}${ind.reference_gauge.note ? ` (${ind.reference_gauge.note})` : ''}`)
  }
  lines.push(`- 해석 방향(참고): ${RISK_LABEL[ind.risk_direction] ?? ind.risk_direction}`)
  return lines
}

function backgroundSections(ind: CatalogIndicator): Section[] {
  const bg = ind.background
  const sections: Section[] = []
  if (bg) {
    sections.push({ heading: '배경: 왜 이 지표를 보나', lines: [bg.why, ...bg.key_points.map((p) => `- ${p}`)] })
    if (bg.episodes?.length) sections.push({ heading: '지난 사례', lines: bg.episodes.map((e) => `- ${e}`) })
    if (bg.refs.length) sections.push({ heading: '참고 자료', lines: bg.refs.map((r) => `- ${r.label}: ${r.url}`) })
  }
  if (ind.common_misreadings.length) sections.push({ heading: '흔한 오독', lines: ind.common_misreadings.map((m) => `- ${m}`) })
  if (ind.interpretation_limits.length) sections.push({ heading: '해석의 한계', lines: ind.interpretation_limits.map((m) => `- ${m}`) })
  return sections
}

/** 주기별 대표 비교 (탐색 목록과 같은 규칙) */
function mainComparisonKey(card: DataCard): string {
  return card.frequency === 'daily' ? '28d' : card.frequency === 'weekly' ? '4w' : '1m'
}

function canIncludeValues(ind?: CatalogIndicator, card?: IndicatorCard): boolean {
  return ind?.publication_policy === 'public_series' && card?.publication_policy === 'public_series' && ind.id === card.id
}

function cardLine(id: string, ind?: CatalogIndicator, card?: IndicatorCard): string {
  const name = ind?.name ?? id
  if (!card) return `- ${name}: 이 스냅샷에 없음`
  if (!canIncludeValues(ind, card)) {
    const url = card.card_kind === 'source_link' ? card.source.url : ind?.source.url
    return `- ${name}: 권리 제한으로 수치 미제공 — 출처에서 직접 확인 ${url ?? ''}`
  }
  if (card.card_kind === 'partial_windows') {
    const w = (card as PartialCard).windows[0]
    return w ? `- ${name}: ${w.period} ${w.window === 'month' ? '월간' : `${w.window}일`} 누계 ${formatValue(w.value, card.unit, card.value_decimals)} (전년 대비 ${formatDelta(w.yoy_pct, '%')})` : `- ${name}: 수치 없음`
  }
  const d = card as DataCard
  if (d.current_value === undefined) return `- ${name}: 수치 없음 (${reasonLabel(d.state.reason) || '수집 실패'})`
  const c = d.comparisons?.[mainComparisonKey(d)]
  return `- ${name}: ${formatValue(d.current_value, d.unit, d.value_decimals)} (${d.observation_date} 관측)${c ? `, ${c.label} 대비 ${formatDelta(c.delta, d.diff_unit)}` : ''}`
}

function pairSection(ind: CatalogIndicator, catalog: Catalog, cards: IndicatorCard[]): Section {
  const byId = new Map(cards.map((c) => [c.id, c]))
  const lines = ind.pair_with_indicators.map((id) => {
    const pi = catalog.indicators.find((i) => i.id === id)
    return cardLine(id, pi, byId.get(id))
  })
  return { heading: '같이 보면 좋은 지표 (최신 값)', lines }
}

// ---------------------------------------------------------------- 지표 화면
export interface IndicatorBriefInput {
  ind: CatalogIndicator
  card: IndicatorCard
  catalog: Catalog
  cards: IndicatorCard[]
  summary: Pick<Summary, 'decision_at' | 'snapshot_id'>
  focus: AiFocus
  /** 지금 보고 있는 차트 기간 (예: '3m') 과 그 구간의 관측치 */
  period?: string
  points?: Point[]
  selectedDate?: string | null
  scheduleAt?: Date
  question?: string | null
  questions?: string[]
  appUrl?: string
  now?: Date
}

export function buildIndicatorBrief(x: IndicatorBriefInput): string {
  const { ind, card } = x
  const name = ind.short_name ?? ind.name
  const sections: Section[] = [{ heading: '지표 정보', lines: indicatorInfoLines(ind) }]
  let subject = '최근'

  if (!canIncludeValues(ind, card)) {
    const source = card.card_kind === 'source_link' ? card.source : ind.source
    sections.push({
      heading: '이 앱에서 수치를 싣지 않는 이유',
      lines: [
        '- 자료 권리 제한으로 복사문에는 원 출처 링크만 제공합니다.',
        `- 최신 값과 추이는 공식 출처에서 직접 찾아 확인해 주세요: ${source.url}`,
        source.rights_label ? `- 권리 표기: ${source.rights_label}` : '',
        card.card_kind === 'source_link' && card.note ? `- 참고: ${card.note}` : '',
      ],
    })
    subject = '최근 몇 달'
  } else if (card.card_kind === 'partial_windows') {
    const pc = card as PartialCard
    sections.push({
      heading: '월중 누계 (구간별로 따로 보존 · 서로 합산 금지)',
      lines: pc.windows.length
        ? [
            ...pc.windows.map(
              (w) =>
                `- ${w.period} ${w.window === 'month' ? '월간' : `${w.window}일`} 누계: ${formatValue(w.value, pc.unit, pc.value_decimals)} · 전년 동일 구간(${w.prior_period}) ${formatValue(w.prior_value, pc.unit, pc.value_decimals)} · 전년 대비 ${formatDelta(w.yoy_pct, '%')} · 조업일수 조정 ${formatDelta(w.per_working_day_yoy_pct, '%')}`,
            ),
            pc.rule ? `- 규칙: ${pc.rule}` : '',
          ]
        : [`- 아직 입력된 수치가 없습니다. 다음 예정 ${formatKst(pc.next_expected_at)}`],
    })
    subject = '최근 월중 누계'
  } else {
    const d = card as DataCard
    if (d.current_value === undefined) {
      sections.push({ heading: '자료 상태', lines: [`- 이번 수집에서 수치를 얻지 못했습니다 (${reasonLabel(d.state.reason) || d.state.data_validity}). 최신 값은 출처에서 직접 확인해 주세요: ${ind.source.url}`, `- 다음 예정: ${formatKst(d.next_expected_at)}`] })
    } else {
      sections.push(latestSection(d, scheduleOf(d, x.scheduleAt ?? x.now ?? new Date(), ind.release)))
      const chart = chartSection(d, x)
      if (chart) {
        sections.push(...chart.sections)
        subject = chart.subject
      }
    }
  }

  sections.push(...backgroundSections(ind))
  if (ind.pair_with_indicators.length) sections.push(pairSection(ind, x.catalog, x.cards))
  const extraQs = (x.questions ?? []).filter((q) => q !== x.question)
  if (extraQs.length) sections.push({ heading: '더 물어볼 만한 질문', lines: extraQs.map((q) => `- ${q}`) })

  return renderBrief({
    title: `${name} — Guri Money Radar 자료`,
    question: x.question,
    focus: x.focus,
    subject,
    sections,
    basis: { decisionAt: x.summary.decision_at, snapshotId: x.summary.snapshot_id, appUrl: x.appUrl, now: x.now },
  })
}

function latestSection(d: DataCard, schedule: DataCard['state']['schedule_state']): Section {
  const lines = [
    `- ${d.observation_date} 관측: ${formatValue(d.current_value, d.unit, d.value_decimals)}${d.available_at ? ` (이용 가능 시각 ${formatKst(d.available_at)})` : ''}`,
    `- 자료 상태: ${d.state.data_validity === 'valid' ? '관측치 유효' : reasonLabel(d.state.reason) || d.state.data_validity} · ${SCHEDULE_LABEL[schedule]} · 다음 발표 예정 ${formatKst(d.next_expected_at)}`,
  ]
  for (const c of Object.values(d.comparisons ?? {})) {
    if (c.compare_date === null) continue
    lines.push(`- ${c.label} 대비 (${c.compare_date}, ${formatValue(c.prev_value, d.unit, d.value_decimals)}): ${formatDelta(c.delta, d.diff_unit)}`)
  }
  const p5 = d.percentiles?.pct_5y
  const p3 = d.percentiles?.pct_3y
  if (p5 && typeof p5 === 'object') {
    lines.push(`- 지난 ${windowLabel(p5.window)} 중 위치: 백분위 ${p5.value} (관측 ${p5.n}개, 0=최저·100=최고)`)
  } else if (p3 && typeof p3 === 'object') {
    const why5 = typeof d.percentiles?.pct_5y_reason === 'string' ? ` (5년 백분위 보류: ${reasonLabel(d.percentiles.pct_5y_reason)})` : ''
    lines.push(`- 지난 ${windowLabel(p3.window)} 중 위치: 백분위 ${p3.value} (관측 ${p3.n}개, 0=최저·100=최고)${why5}`)
  }
  if (d.velocity && d.velocity.zscore !== null) lines.push(`- 최근 ${windowLabel(d.velocity.horizon)} 변화의 크기: z-score ${d.velocity.zscore} (표본 ${d.velocity.sample_size}개, 방향이 아닌 급변 크기만 뜻함)`)
  for (const r of d.revisions_recent ?? []) {
    if (r.versions.length < 2) continue
    lines.push(`- 정정: ${r.observation_date} 값이 ${r.versions.map((v) => `${rawNumber(v.value, d.value_decimals)}(${formatKst(v.available_at)})`).join(' → ')} 로 바뀜`)
  }
  if (d.backfill) lines.push('- 최신 값이 연구용 복원 구간에 속합니다 (실시간 발표 시각이 아닐 수 있음).')
  return { heading: '최신 값', lines }
}

/** '5y' → '5년', '28d' → '28일' */
export function windowLabel(w: string): string {
  const m = /^(\d+)([dwmy])$/.exec(w)
  if (!m) return w
  return `${m[1]}${{ d: '일', w: '주', m: '개월', y: '년' }[m[2] as 'd' | 'w' | 'm' | 'y']}`
}

function chartSection(d: DataCard, x: IndicatorBriefInput): { sections: Section[]; subject: string } | null {
  const pts = x.points ?? []
  const label = x.period ? (PERIODS[x.period]?.label ?? x.period) : '표시 구간'
  const st = rangeStats(pts, d.unit, d.diff_unit)
  if (!st) return { sections: [{ heading: `지금 보고 있는 차트 (${label})`, lines: ['- 차트 시계열을 불러오지 못해 최신 값과 비교값만 담았습니다.'] }], subject: '최근' }
  const f = (v: number) => formatValue(v, d.unit, d.value_decimals)
  const lines = [
    `- 구간: ${st.start.date} ~ ${st.end.date} (관측 ${st.n}개)`,
    `- 시작 → 끝: ${f(st.start.value)} → ${f(st.end.value)} (${formatDelta(st.delta, d.diff_unit)})`,
    `- 최고 ${f(st.max.value)} (${st.max.date}) · 최저 ${f(st.min.value)} (${st.min.date}) · 평균 ${f(st.mean)}`,
  ]
  const sel = x.selectedDate ? pts.find((p) => p.date === x.selectedDate) : null
  if (sel) lines.push(`- 화면에서 고정한 날짜: ${sel.date} ${f(sel.value)} (끝 값 대비 ${formatDelta(deltaOf(st.end.value, sel.value, d.unit, d.diff_unit), d.diff_unit)})`)
  if (st.revised) lines.push(`- 이 구간에서 정정된 관측치 ${st.revised}개 (표의 값은 기준 시각에 알려진 최신 버전)`)
  if (st.backfill) lines.push('- 일부 값은 연구용 복원 구간입니다 (당시 실제 발표 시각과 다를 수 있음).')

  const { rows, note } = thinPoints(pts)
  const table = [`날짜,값(${d.unit})`, ...rows.map((p) => `${p.date},${rawNumber(p.value, d.value_decimals)}`)]
  return {
    subject: `지금 보는 ${label} 구간(${st.start.date} ~ ${st.end.date})`,
    sections: [
      { heading: `지금 보고 있는 차트 (${label})`, lines },
      { heading: '관측값', lines: [...(note ? [note] : []), '```csv', ...table, '```'] },
    ],
  }
}

// ---------------------------------------------------------------- 오늘 화면: 지난 정상 자료 이후 변화
export function buildChangeBrief(x: { summary: Summary; catalog: Catalog; focus: AiFocus; question?: string | null; appUrl?: string; now?: Date }): string {
  const { summary, catalog } = x
  const diff = summary.diff_since_previous
  const cards = new Map(summary.indicators.map((c) => [c.id, c]))
  const inds = new Map(catalog.indicators.map((i) => [i.id, i]))
  const changeLine = (c: (typeof diff.changes)[number]) => {
    const ind = inds.get(c.indicator_id)
    const card = cards.get(c.indicator_id)
    if (card?.card_kind !== 'data' || !canIncludeValues(ind, card)) return cardLine(c.indicator_id, ind, card)
    const unit = card.unit
    const dec = card.value_decimals
    const kind = c.change_type === 'revision' ? '정정' : c.change_type === 'both' ? '신규 발표+정정' : '신규 발표'
    const move = c.to_value !== undefined ? `${c.from_date ? `${c.from_date} ${formatValue(c.from_value, unit, dec)} → ` : ''}${c.to_date} ${formatValue(c.to_value, unit, dec)}` : ''
    const revisions = (c.revisions ?? []).map((r) => `  - 정정: ${r.observation_date} ${formatValue(r.old_value, unit, dec)} → ${formatValue(r.new_value, unit, dec)}`)
    return [`- ${ind?.name ?? c.indicator_id} [${kind}] ${move}${c.delta !== undefined && c.diff_unit ? ` (${formatDelta(c.delta, c.diff_unit)})` : ''}`.trimEnd(), ...revisions].join('\n')
  }
  const sections: Section[] = []
  const head = diff.headline
  if (head) {
    sections.push({ heading: '가장 눈에 띄는 변화', lines: [changeLine(head), head.basis ? `- 고른 기준: ${head.basis}` : ''] })
    const ind = inds.get(head.indicator_id)
    if (ind) {
      sections.push({ heading: `${ind.short_name ?? ind.name} 지표 정보`, lines: indicatorInfoLines(ind) })
      if (ind.background) sections.push({ heading: '배경: 왜 이 지표를 보나', lines: [ind.background.why, ...ind.background.key_points.map((p) => `- ${p}`)] })
    }
  }
  const others = diff.changes.filter((c) => c !== head && c.indicator_id !== head?.indicator_id)
  if (others.length) sections.push({ heading: `그 밖의 변화 ${others.length}건`, lines: others.map(changeLine) })
  const co = summary.checks && checksAt(summary, inds, x.now ?? new Date()).co_deterioration
  if (co) {
    const STATE: Record<string, string> = { deteriorating: '악화 관측', not_deteriorating: '악화 미관측', unconfirmed: '아직 확인되지 않음' }
    sections.push({
      heading: '변동성·심리 급변 시 동반 악화 점검 (규칙 기반, 인과 결론 아님)',
      lines: [
        ...Object.entries(co.domains).map(
          ([k, d]) => `- ${DOMAIN_LABEL[k] ?? k}: ${STATE[d.state] ?? d.label}${d.reason ? ` (${reasonLabel(d.reason)})` : ''}`,
        ),
        co.notice ? `- ${co.notice}` : '',
      ],
    })
  }
  return renderBrief({
    title: '최근 공개 자료 변화 — Guri Money Radar',
    intro: `아래는 직전 공개 스냅샷(${formatKst(diff.previous_decision_at)}) 이후 새로 나오거나 정정된 경제 자료를 정리한 학습용 메모입니다. 이 자료를 바탕으로 분석을 도와주세요.`,
    question: x.question,
    focus: x.focus,
    subject: '이번에 바뀐 자료들',
    sections,
    basis: { decisionAt: summary.decision_at, snapshotId: summary.snapshot_id, appUrl: x.appUrl, now: x.now },
  })
}

// ---------------------------------------------------------------- 오늘 화면: 거시 환경 4축 한눈에 보기
export function buildMacroBrief(x: { summary: Summary; catalog: Catalog; focus: AiFocus; question?: string | null; appUrl?: string; now?: Date }): string {
  const { summary, catalog } = x
  const now = x.now ?? new Date()
  const cards = new Map(summary.indicators.map((c) => [c.id, c]))
  const inds = new Map(catalog.indicators.map((i) => [i.id, i]))
  const pillarIds = [...MACRO_PILLAR_IDS, 'dfii10'] as const

  const pillarLines = pillarIds.map((id) => {
    const ind = inds.get(id)
    const card = cards.get(id)
    const base = cardLine(id, ind, card)
    if (card?.card_kind !== 'data' || !canIncludeValues(ind, card) || card.current_value === undefined) return base
    const sched = scheduleOf(card, now, ind?.release)
    const p5 = card.percentiles?.pct_5y
    const pctNote = p5 && typeof p5 === 'object' ? `, 5년 백분위 ${p5.value}` : ''
    const schedNote = sched !== 'on_schedule' ? ` [${SCHEDULE_LABEL[sched]}]` : ''
    return `${base}${pctNote}${schedNote}`
  })

  const checklist = evaluateMacroChecklist(cards, inds, now)
  const CHECK_LABEL = { observed: '기준선 이상 관측', not_observed: '기준선 아래', unconfirmed: '미확인' } as const
  const checkLines = [
    `- 관측 충족: ${checklist.observedCount}/${checklist.total}${checklist.unconfirmedCount ? ` (미확인 ${checklist.unconfirmedCount}건)` : ''} — 고정 참고 기준선 점검이며 매매·현금 비중 지시가 아닙니다.`,
    ...checklist.items.map(
      (it) =>
        `- ${it.label} (${it.ruleLabel}): ${CHECK_LABEL[it.status]} · 현재 ${it.observedText}${it.observationDate ? ` (${it.observationDate} 관측)` : ''}${it.reason ? ` — ${it.reason}` : ''}`,
    ),
  ]

  const restrictedLines = MACRO_RESTRICTED_LINK_IDS.map((id) => cardLine(id, inds.get(id), cards.get(id)))

  const sections: Section[] = [
    { heading: '공개 거시 핵심 축 (금리 · 실질금리 · 달러 · 금융환경 · 고용)', lines: pillarLines },
    { heading: '고정 참고 기준선 관측 체크리스트', lines: checkLines },
    { heading: '함께 확인할 시장 지표 (공개본 출처 링크 전용 · 미확인)', lines: restrictedLines },
  ]

  return renderBrief({
    title: '오늘의 거시 환경 4축 요약 — Guri Money Radar',
    intro: '아래는 공개 거시 지표 4축(금리·달러·금융환경·고용)과 고정 참고 기준선 점검을 한눈에 정리한 학습용 메모입니다. 서로 엇갈리는 신호가 있는지 함께 비교해 주세요.',
    question: x.question,
    focus: x.focus,
    subject: '오늘의 거시 환경 4축(금리·달러·금융환경·고용)',
    sections,
    basis: { decisionAt: summary.decision_at, snapshotId: summary.snapshot_id, appUrl: x.appUrl, now },
  })
}

// ---------------------------------------------------------------- 학습 사례
export function buildCaseBrief(x: {
  title: string
  question: string
  summary: Pick<Summary, 'decision_at' | 'snapshot_id'>
  focus: AiFocus
  sections: Section[]
  appUrl?: string
  now?: Date
}): string {
  return renderBrief({
    title: `${x.title} — Guri Money Radar 학습 사례`,
    intro: '아래는 공개 경제 자료로 만든 학습 사례입니다. 같은 자료를 보고 스스로 생각해 본 뒤 분석을 도와주세요.',
    question: x.question,
    focus: x.focus,
    subject: '이 사례의 비교 구간',
    sections: x.sections,
    basis: { decisionAt: x.summary.decision_at, snapshotId: x.summary.snapshot_id, appUrl: x.appUrl, now: x.now },
  })
}

export type { Section as BriefSection }
