// 사례 A · 미국 10년물 금리가 오르면 기대인플레이션이 오른 것일까? (SPECSHEET §2.3)
// 단계적 공개: 처음에는 질문과 명목금리(DGS10)만 → 첫 생각 또는 '아직 모르겠어요' → DFII10·T10YIE 펼침.
import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router'
import { TwoPane } from '../components/Layout'
import { CaseAskCard, ThinkFirst } from '../components/CaseParts'
import { currentAppUrl, type BriefBuilder } from '../components/AskAI'
import { DeltaText, ValueText } from '../components/Status'
import { Badge, Card, Details, SectionTitle, Segmented } from '../components/ui'
import { ShareButton } from '../components/Share'
import { additiveDecomposition, delta, exactValue, onOrBefore, periodStart, type Point } from '../lib/compute'
import { buildCaseBrief, rawNumber, thinPoints, type BriefSection } from '../lib/aiBrief'
import { formatKst } from '../lib/format'
import { useApp } from '../lib/store'
import { usePersistentUi } from '../lib/hooks'
import { useSeries } from '../lib/useData'
import type { DataCard, LearningCase, Summary } from '../lib/types'

const LineChart = lazy(() => import('../components/Chart'))
const IDS = ['dgs10', 'dfii10', 't10yie'] as const
const PERIOD_LABEL: Record<string, string> = { '1w': '1주', '4w': '4주', '13w': '13주', '1y': '1년' }

interface Pair {
  start: string | null
  end: string | null
  values: Record<string, { start: number | null; end: number | null; delta: number | null }>
  source: 'series' | 'documented'
}

/** 세 지표가 모두 있는 공통 관측일만 사용해 같은 날짜끼리 비교 */
function commonPair(points: Record<string, Point[]>, period: string): Pair | null {
  const [a, b, c] = IDS.map((id) => points[id] ?? [])
  if (!a.length || !b.length || !c.length) return null
  const bs = new Set(b.map((p) => p.date))
  const cs = new Set(c.map((p) => p.date))
  const common = a.filter((p) => bs.has(p.date) && cs.has(p.date))
  if (common.length < 2) return null
  const end = common[common.length - 1]
  const start = onOrBefore(common, periodStart(end.date, period), common.length - 1)
  if (!start) return null
  return pairFor(points, start.date, end.date)
}

function pairFor(points: Record<string, Point[]>, start: string, end: string): Pair | null {
  const values: Pair['values'] = {}
  for (const id of IDS) {
    const s = exactValue(points[id] ?? [], start)
    const e = exactValue(points[id] ?? [], end)
    if (!s || !e) return null
    values[id] = { start: s.value, end: e.value, delta: delta(e.value, s.value, '%', 'bp') }
  }
  return { start, end, values, source: 'series' }
}

export default function CaseA({ lc, summary, decisionAt, questionId, initialPeriod, sharedNotice }: { lc: LearningCase; summary: Summary; decisionAt: string; questionId: string; initialPeriod?: string; sharedNotice?: React.ReactNode }) {
  const b = useApp().bundle!
  const [savedMode, setSavedMode] = usePersistentUi<'live' | 'example'>(`case_mode:${lc.id}`, 'live')
  const [savedPeriod, setSavedPeriod] = usePersistentUi<string>(`case_period:${lc.id}`, lc.default_period)
  // 공유 링크·쿼리로 기간이 지정된 경우 기존 기기 설정(localStorage)에 가려지지 않도록 우선 적용한다 (AC-17)
  const fromLink = initialPeriod !== undefined
  const [linkMode, setLinkMode] = useState<'live' | 'example'>(initialPeriod === 'example' ? 'example' : 'live')
  const [linkPeriod, setLinkPeriod] = useState<string>(initialPeriod && initialPeriod !== 'example' ? initialPeriod : lc.default_period)
  useEffect(() => {
    if (initialPeriod === undefined) return
    setLinkMode(initialPeriod === 'example' ? 'example' : 'live')
    if (initialPeriod !== 'example') setLinkPeriod(initialPeriod)
  }, [initialPeriod])
  const mode = fromLink ? linkMode : savedMode
  const setMode = fromLink ? setLinkMode : setSavedMode
  const period = fromLink ? linkPeriod : savedPeriod
  const setPeriod = fromLink ? setLinkPeriod : setSavedPeriod
  const [selected, setSelected] = usePersistentUi<string | null>(`case_selected:${lc.id}`, null)
  const [revealed, setRevealed] = useState(false)
  const { points, loading, errors } = useSeries([...IDS], decisionAt)
  const cards = useMemo(() => new Map(summary.indicators.map((c) => [c.id, c])), [summary])
  const ex = lc.review_example!

  const pair: Pair | null = useMemo(() => {
    if (mode === 'example') {
      const fromSeries = pairFor(points, ex.compare_dates[0], ex.compare_dates[1])
      if (fromSeries) return fromSeries
      const values: Pair['values'] = {}
      ex.rows.forEach((r) => (values[r.indicator_id] = { start: r.values[0], end: r.values[1], delta: r.delta_bp }))
      return { start: ex.compare_dates[0], end: ex.compare_dates[1], values, source: 'documented' }
    }
    return commonPair(points, period)
  }, [mode, points, period, ex])

  const decomp = pair ? additiveDecomposition(pair.values.dgs10?.delta ?? null, [pair.values.dfii10?.delta ?? null, pair.values.t10yie?.delta ?? null]) : null
  const visibleIds = revealed ? [...IDS] : ['dgs10']
  const chartStart = pair?.start ? periodStart(pair.start, mode === 'example' ? '1w' : '4w') : null
  const chartEnd = mode === 'example' ? (pair?.end ?? null) : null
  const chartSeries =
    mode === 'example' && pair?.source === 'documented'
      ? []
      : visibleIds
          .filter((id) => points[id])
          .map((id) => {
            const c = cards.get(id) as DataCard | undefined
            return {
              id,
              name: id === 'dgs10' ? '명목금리 DGS10' : id === 'dfii10' ? '실질금리 DFII10' : '두 금리의 차이 T10YIE',
              unit: '%',
              decimals: c?.value_decimals ?? 2,
              points: (points[id] ?? []).filter((p) => (!chartStart || p.date >= chartStart) && (!chartEnd || p.date <= chartEnd)),
              dashed: id === 't10yie',
            }
          })

  const documentedMatch =
    mode === 'example' && pair?.source === 'series'
      ? ex.rows.every((r) => Math.abs((pair.values[r.indicator_id]?.start ?? NaN) - r.values[0]) < 0.0001 && Math.abs((pair.values[r.indicator_id]?.end ?? NaN) - r.values[1]) < 0.0001)
      : null

  const NAMES: Record<string, string> = { dgs10: '명목금리 DGS10', dfii10: '실질금리 DFII10 (물가연동국채)', t10yie: '두 금리의 차이 T10YIE (손익분기 인플레이션)' }
  const iqText = b.cases.indicator_questions.find((q) => q.id === questionId)?.text
  const buildBrief: BriefBuilder = useCallback(
    (focus, question) => {
      const sections: BriefSection[] = []
      sections.push({
        heading: mode === 'example' ? `비교 구간 — ${ex.label}` : `비교 구간 — 지금 공개 자료 (${PERIOD_LABEL[period] ?? period})`,
        lines: pair
          ? [
              `- ${pair.start} → ${pair.end} (세 금리가 모두 있는 같은 날짜끼리 비교, 변화는 bp, 1bp = 0.01%p)`,
              ...visibleIds.map((id) => {
                const v = pair.values[id]
                return `- ${NAMES[id]}: ${v?.start ?? '—'}% → ${v?.end ?? '—'}% (${v?.delta === null || v?.delta === undefined ? '미확인' : `${v.delta > 0 ? '+' : v.delta < 0 ? '−' : '±'}${Math.abs(Math.round(v.delta * 10) / 10)}bp`})`
              }),
              mode === 'example' ? `- ${ex.notice}` : '',
            ]
          : ['- 비교할 공통 관측일이 없습니다.'],
      })
      if (!revealed) sections.push({ heading: '아직 펼치지 않은 자료', lines: ['- 실질금리(DFII10)와 두 금리의 차이(T10YIE)는 아직 보지 않았습니다. 명목금리만 보고 먼저 추론해 보려 합니다.'] })
      if (revealed && decomp)
        sections.push({
          heading: '산술 분해 (계산상의 분해이며 경제적 설명이 아님)',
          lines: [`- 명목 변화 ${fmt(decomp.total)} = 실질 변화 ${fmt(decomp.parts[0])} + 차이 변화 ${fmt(decomp.parts[1])}${Math.abs(decomp.residual) > 0.0001 ? ` (반올림 차이 ${fmt(decomp.residual)})` : ''}`],
        })
      const rawRows = chartSeries[0]?.points ?? []
      if (rawRows.length) {
        const { rows, note } = thinPoints(rawRows)
        const byId = Object.fromEntries(chartSeries.map((cs) => [cs.id, new Map(cs.points.map((p) => [p.date, p.value]))]))
        sections.push({
          heading: '차트에 보이는 관측값',
          lines: [
            ...(note ? [note] : []),
            '```csv',
            `날짜,${chartSeries.map((cs) => cs.id.toUpperCase()).join(',')}`,
            ...rows.map((p) => `${p.date},${chartSeries.map((cs) => (byId[cs.id].has(p.date) ? rawNumber(byId[cs.id].get(p.date)!, 2) : '')).join(',')}`),
            '```',
          ],
        })
      }
      if (revealed) {
        sections.push({ heading: '해석 경계 규칙', lines: lc.boundary_rules.map((r) => `- ${r}`) })
        if (lc.suggested_alternatives?.length) sections.push({ heading: '생각해 볼 다른 설명', lines: lc.suggested_alternatives.map((r) => `- ${r}`) })
        if (lc.suggested_distinguishing?.length) sections.push({ heading: '설명을 가려낼 자료', lines: lc.suggested_distinguishing.map((r) => `- ${r}`) })
      }
      sections.push({ heading: '출처', lines: IDS.filter((id) => visibleIds.includes(id)).map((id) => b.catalog.indicators.find((i) => i.id === id)).filter(Boolean).map((i) => `- ${i!.name}: ${i!.source.provider} · ${i!.source.url}`) })
      return buildCaseBrief({ title: lc.short_title, question: question ?? iqText ?? lc.title, summary, focus, sections, appUrl: currentAppUrl(`/case/${lc.id}`), now: new Date() })
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [mode, period, pair, revealed, decomp, chartSeries, lc, summary, b.catalog, iqText],
  )

  const left = (
    <>
      <Card>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <Segmented
            label="자료 기준"
            value={mode}
            onChange={setMode}
            options={[
              { value: 'live', label: '지금 공개 자료' },
              { value: 'example', label: '복습 사례' },
            ]}
          />
          {mode === 'live' && <Segmented label="기간" value={period} onChange={setPeriod} options={lc.periods.map((p) => ({ value: p, label: PERIOD_LABEL[p] ?? p }))} />}
        </div>
        {mode === 'example' && (
          <div className="mb-3 rounded-xl bg-raised p-3 text-sm">
            <Badge tone="accent">{ex.label}</Badge>
            <p className="mt-1 text-muted">{ex.notice}</p>
            <p className="mt-1 text-xs text-muted">
              {pair?.source === 'series' ? `공개 시계열에서 직접 계산${documentedMatch === false ? ' — 문서 기록값과 다름(정정 가능성, 계산 확인에서 비교)' : documentedMatch ? ' · 문서 기록값과 일치' : ''}` : `출처: ${ex.source}`}
            </p>
          </div>
        )}
        <SectionTitle hint={pair?.start ? `${pair.start} → ${pair.end}` : undefined}>{revealed ? '명목금리 = 실질금리 + 두 금리의 차이' : '미국 10년물 명목금리'}</SectionTitle>
        {loading && !pair ? (
          <div className="h-24 animate-pulse rounded-xl bg-raised" />
        ) : !pair ? (
          <p className="text-sm text-danger">{Object.values(errors)[0] ?? '비교할 공통 관측일이 없습니다.'}</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {visibleIds.map((id) => {
              const v = pair.values[id]
              const card = cards.get(id) as DataCard | undefined
              return (
                <li key={id} className="flex flex-col gap-0.5 rounded-xl bg-raised p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold">{id === 'dgs10' ? '명목금리' : id === 'dfii10' ? '물가연동국채 실질금리' : '두 금리의 차이'}</span>
                    <span className="num text-xs text-muted">{card ? b.catalog.indicators.find((i) => i.id === id)?.source.series_id : id.toUpperCase()}</span>
                  </div>
                  <div className="flex flex-wrap items-baseline gap-x-2">
                    <ValueText value={v?.start} unit="%" />
                    <span aria-hidden>→</span>
                    <ValueText value={v?.end} unit="%" className="text-lg" />
                    <DeltaText delta={v?.delta} diffUnit="bp" />
                  </div>
                </li>
              )
            })}
          </ul>
        )}
        {revealed && decomp && (
          <div className="mt-3 rounded-xl bg-accent-soft p-3 text-sm">
            <div className="font-semibold">산술 분해 (1bp = 0.01%p)</div>
            <div className="num mt-1 text-base">
              {fmt(decomp.total)} = {fmt(decomp.parts[0])} + {fmt(decomp.parts[1])}
            </div>
            {Math.abs(decomp.residual) > 0.0001 && <div className="text-xs text-muted">반올림 차이 {fmt(decomp.residual)} (T10YIE는 DGS10 − DFII10 으로 계산되어 소수점 처리 차이가 생길 수 있음)</div>}
            <div className="mt-1 text-xs">이것은 계산상의 분해이며, 왜 움직였는지에 대한 경제적 설명이 아닙니다.</div>
          </div>
        )}
      </Card>

      <Card>
        <SectionTitle>{revealed ? '세 금리의 경로' : '명목금리의 경로'}</SectionTitle>
        <Suspense fallback={<div className="h-[230px] rounded-xl bg-raised" />}>
          {chartSeries.length > 0 ? (
            <LineChart title="사례 A 금리" series={chartSeries} selected={selected && chartSeries[0].points.some((p) => p.date === selected) ? selected : null} onSelect={setSelected} compareDates={[pair?.start ?? null, pair?.end ?? null]} />
          ) : mode === 'example' && pair?.source === 'documented' ? (
            <p className="text-sm text-muted">이 스냅샷의 시계열에 복습 사례 날짜({ex.compare_dates[0]} ~ {ex.compare_dates[1]})가 없어 위의 문서 기록값으로 표시합니다.</p>
          ) : null}
        </Suspense>
        {!revealed && (
          <Details summary="원자료는 언제든 직접 열람할 수 있습니다 (먼저 생각해 보고 싶다면 닫아 두세요)">
            <div className="flex flex-wrap gap-2">
              {IDS.map((id) => (
                <Link key={id} to={`/explore/${id}`} className="tap inline-flex items-center rounded-full bg-fill px-3 font-semibold no-underline">
                  {id.toUpperCase()}
                </Link>
              ))}
            </div>
          </Details>
        )}
      </Card>

      {revealed && (
        <Card>
          <SectionTitle>해석 경계 규칙</SectionTitle>
          <ul className="list-disc pl-5 text-sm leading-relaxed">
            {lc.boundary_rules.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
        </Card>
      )}
    </>
  )

  const header = (
    <>
      {sharedNotice}
      <Card>
        <h1 className="text-lg font-extrabold leading-snug">{lc.title}</h1>
        <p className="mt-1 text-xs text-muted">
          기준 시각 {formatKst(summary.decision_at)} · 스냅샷 <span className="num">{summary.snapshot_id}</span>
        </p>
        <div className="mt-2">
          <ShareButton questionId={questionId} snapshotId={summary.snapshot_id} period={mode === 'example' ? 'example' : period} />
        </div>
      </Card>
    </>
  )

  const right = (
    <>
      <ThinkFirst prompt={lc.first_prompt} unsureLabel={lc.unsure_label} revealed={revealed} onReveal={() => setRevealed(true)} />
      {revealed && (
        <Details summary="예시: 스스로 고쳐 써 보는 4단계">
          <ol className="flex flex-col gap-2">
            {ex.steps.map((s) => (
              <li key={s.kind}>
                <span className="font-semibold">{s.label}</span>: {s.text}
              </li>
            ))}
          </ol>
        </Details>
      )}
      <CaseAskCard build={buildBrief} revealed={revealed} />
    </>
  )
  return (
    <div className="flex flex-col gap-4">
      {header}
      <TwoPane left={left} right={right} />
    </div>
  )
}

function fmt(v: number): string {
  const s = v > 0 ? '+' : v < 0 ? '−' : '±'
  return `${s}${Math.abs(Math.round(v * 10) / 10)}bp`
}
