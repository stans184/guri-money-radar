// 지표 상세: 쉽게 보기 / 계산 확인 전환, 기간 전환, 차트(탭 고정·이전/다음·표 보기), 도움말, 근거 첨부
import { lazy, Suspense, useMemo, useState } from 'react'
import { useParams } from 'react-router'
import { DataGate, PageTitle, TwoPane } from '../components/Layout'
import { BigValue, DeltaPill, DeltaText, ErrorCardView, SourceLinkCardView, StateBadges } from '../components/Status'
import { BackgroundCard } from '../components/Background'
import { IndicatorHelpBody, IndicatorHelpSheet } from '../components/IndicatorHelp'
import { Badge, Button, Card, Details, InsetList, LinkButton, RowLink, SectionTitle, Segmented } from '../components/ui'
import { useApp } from '../lib/store'
import { useNow, usePersistentUi } from '../lib/hooks'
import { isDataCard, useSeries } from '../lib/useData'
import { delta, onOrBefore, periodChange, periodStart, addDays, type Point } from '../lib/compute'
import { formatDelta, formatKst, formatNumber, formatValue, MEASUREMENT_LABEL } from '../lib/format'
import type { CatalogIndicator, DataCard, PartialCard, SourceLinkCard } from '../lib/types'

const LineChart = lazy(() => import('../components/Chart'))

export type ReadDepth = 'easy' | 'calc'

export function periodOptions(freq: string) {
  if (freq === 'daily') return ['1m', '3m', '1y', '5y']
  if (freq === 'weekly') return ['3m', '1y', '5y']
  return ['1y', '5y']
}
const PERIOD_LABEL: Record<string, string> = { '1w': '1주', '4w': '4주', '13w': '13주', '1m': '1개월', '3m': '3개월', '1y': '1년', '5y': '5년' }

export default function IndicatorPage() {
  return (
    <DataGate>
      <Indicator />
    </DataGate>
  )
}

function Indicator() {
  const { indicatorId = '' } = useParams()
  const b = useApp().bundle!
  const now = useNow()
  const card = b.summary.indicators.find((c) => c.id === indicatorId)
  const ind = b.catalog.indicators.find((i) => i.id === indicatorId)
  const [helpOpen, setHelpOpen] = useState(false)
  if (!card || !ind) return <p className="text-muted">이 스냅샷에 없는 지표입니다.</p>

  if (card.card_kind === 'source_link') {
    return (
      <div className="flex flex-col gap-4">
        <PageTitle sub={ind.plain_summary}>{ind.name}</PageTitle>
        <SourceLinkCardView card={card as SourceLinkCard} />
        <BackgroundCard background={ind.background} name={ind.short_name ?? ind.name} />
        <Card>
          <IndicatorHelpBody indicator={ind} catalog={b.catalog} />
        </Card>
      </div>
    )
  }
  if (card.card_kind === 'partial_windows') return <PartialView card={card as PartialCard} ind={ind} />
  if (!isDataCard(card)) {
    // 수치가 없는 데이터 카드(수집 실패 등): 오류 카드로 표시
    const failed = card as unknown as DataCard
    return (
      <div className="flex flex-col gap-4">
        <PageTitle sub={ind.plain_summary}>{ind.name}</PageTitle>
        <ErrorCardView name={ind.name} state={failed.state}>
          <div className="mt-2 text-xs">다음 예정 {formatKst(failed.next_expected_at)}</div>
        </ErrorCardView>
        <BackgroundCard background={ind.background} name={ind.short_name ?? ind.name} />
        <Card>
          <IndicatorHelpBody indicator={ind} catalog={b.catalog} />
        </Card>
      </div>
    )
  }
  return (
    <div className="flex flex-col gap-4">
      <div>
        <PageTitle sub={ind.plain_summary} navTitle={ind.short_name ?? ind.name}>
          {ind.name}
        </PageTitle>
        <div className="-mt-2 flex flex-wrap items-center justify-between gap-2">
          <StateBadges card={card} now={now} release={ind.release} />
          <Button onClick={() => setHelpOpen(true)} className="min-h-[36px] px-3 py-1.5 text-[0.8125rem]">
            도움말
          </Button>
        </div>
      </div>
      <DataView card={card} ind={ind} />
      <IndicatorHelpSheet open={helpOpen} onClose={() => setHelpOpen(false)} indicator={ind} catalog={b.catalog} card={card} />
    </div>
  )
}

function DataView({ card, ind }: { card: DataCard; ind: CatalogIndicator }) {
  const b = useApp().bundle!
  const [depth, setDepth] = usePersistentUi<ReadDepth>('read_depth', 'easy')
  const opts = periodOptions(card.frequency)
  const [period, setPeriod] = usePersistentUi<string>(`period:${card.id}`, card.frequency === 'daily' ? '3m' : '1y')
  const [selected, setSelected] = usePersistentUi<string | null>(`selected:${card.id}`, null)
  const { points, loading, errors } = useSeries([card.id])
  const pts = points[card.id] ?? []
  const p = opts.includes(period) ? period : opts[0]
  const start = pts.length ? periodStart(pts[pts.length - 1].date, p) : null
  const visible = useMemo(() => (start ? pts.filter((x) => x.date >= start) : pts), [pts, start])
  const change = periodChange(pts, p, card.unit, card.diff_unit)
  const questions = b.cases.indicator_questions.filter((q) => q.indicator_id === card.id)

  const left = (
    <>
      <Card>
        <div className="mb-3">
          <Segmented
            label="읽기 깊이"
            value={depth}
            onChange={setDepth}
            className="w-full"
            options={[
              { value: 'easy', label: '쉽게 보기' },
              { value: 'calc', label: '계산 확인' },
            ]}
          />
        </div>
        {depth === 'easy' ? <EasyView card={card} ind={ind} change={change} period={p} /> : <CalcView card={card} ind={ind} change={change} period={p} />}
      </Card>

      <Card>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-[1.0625rem] font-semibold">차트</h2>
          <Segmented label="기간" value={p} onChange={setPeriod} options={opts.map((o) => ({ value: o, label: PERIOD_LABEL[o] }))} />
        </div>
        {loading ? (
          <div className="h-[230px] animate-pulse rounded-xl bg-raised" />
        ) : errors[card.id] ? (
          <p className="text-sm text-danger">{errors[card.id]}</p>
        ) : (
          <Suspense fallback={<div className="h-[230px] rounded-xl bg-raised" />}>
            <LineChart
              title={card.name}
              series={[{ id: card.id, name: card.short_name ?? card.name, unit: card.unit, decimals: card.value_decimals, points: visible }]}
              selected={selected && visible.some((x) => x.date === selected) ? selected : null}
              onSelect={setSelected}
              compareDates={change ? [change.startDate, change.endDate] : []}
            />
          </Suspense>
        )}
      </Card>
      {!loading && pts.length > 10 && <BaselineCheck points={pts} card={card} period={p} />}
      <BackgroundCard background={ind.background} name={ind.short_name ?? ind.name} />
    </>
  )

  const right = (
    <>
      <Card>
        <SectionTitle>근거를 일지에 첨부</SectionTitle>
        <p className="mb-2 text-sm text-muted">지금 보고 있는 기준 시각·기간·값이 관찰 사실로 자동 첨부되고, 생각은 따로 적습니다.</p>
        <div className="flex flex-wrap gap-2">
          <LinkButton kind="primary" to={`/note/${card.id}?p=${p}`}>
            이 근거로 한 줄 쓰기
          </LinkButton>
        </div>
        {questions.length > 0 && (
          <div className="mt-4">
            <div className="mb-1.5 text-[0.8125rem] font-semibold text-muted">이 지표로 던질 질문</div>
            <div className="overflow-hidden rounded-xl bg-raised">
              <InsetList>
                {questions.map((q) => (
                  <li key={q.id}>
                    <RowLink to={q.case_id ? `/case/${q.case_id}?q=${q.id}` : `/note/${card.id}?q=${q.id}&p=${p}`}>
                      <span className="text-[0.9375rem] font-medium leading-snug">{q.text}</span>
                    </RowLink>
                  </li>
                ))}
              </InsetList>
            </div>
          </div>
        )}
      </Card>
      <Card>
        <IndicatorHelpBody indicator={ind} catalog={b.catalog} card={card} />
      </Card>
    </>
  )
  return <TwoPane left={left} right={right} />
}

function EasyView({ card, ind, change, period }: { card: DataCard; ind: CatalogIndicator; change: ReturnType<typeof periodChange>; period: string }) {
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-col">
        <BigValue value={card.current_value} unit={card.unit} decimals={card.value_decimals} className="text-[clamp(1.875rem,9.5vw,2.375rem)]" />
        <span className="num mt-0.5 text-[0.8125rem] text-muted">{card.observation_date} 관측</span>
      </div>
      {change && (
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[0.9375rem]">
          <span className="text-muted">
            {PERIOD_LABEL[period]} 전(<span className="num">{change.startDate ?? '—'}</span>)보다
          </span>
          <DeltaPill delta={change.delta} diffUnit={card.diff_unit} />
        </div>
      )}
      {ind.unit_example && <p className="rounded-xl bg-raised p-3 text-sm leading-relaxed">{ind.unit_example}</p>}
      <p className="text-xs text-muted">
        측정 대상: {MEASUREMENT_LABEL[ind.measurement_type]} · 출처 {ind.source.provider}
      </p>
    </div>
  )
}

function CalcView({ card, ind, change, period }: { card: DataCard; ind: CatalogIndicator; change: ReturnType<typeof periodChange>; period: string }) {
  const pct = card.percentiles ?? {}
  return (
    <div className="flex flex-col gap-3 text-sm">
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
        <dt className="text-muted">원값</dt>
        <dd className="num">
          {ind.source.series_id} = {formatValue(card.current_value, card.unit, card.value_decimals)} ({card.observation_date})
        </dd>
        {change && change.startValue !== null && (
          <>
            <dt className="text-muted">비교일</dt>
            <dd className="num whitespace-normal">
              {change.startDate} → {change.endDate} ({PERIOD_LABEL[period]}, 목표일 이전 가장 가까운 관측치)
            </dd>
            <dt className="text-muted">산식</dt>
            <dd className="num whitespace-normal">
              {card.diff_unit === 'bp'
                ? `(${formatNumber(change.endValue, card.value_decimals)} − ${formatNumber(change.startValue, card.value_decimals)}) × 100 = ${formatDelta(change.delta, 'bp')}`
                : card.diff_unit === '%'
                  ? `(${formatNumber(change.endValue, card.value_decimals)} ÷ ${formatNumber(change.startValue, card.value_decimals)} − 1) × 100 = ${formatDelta(change.delta, '%')}`
                  : `${formatNumber(change.endValue, card.value_decimals)} − ${formatNumber(change.startValue, card.value_decimals)} = ${formatDelta(change.delta, card.diff_unit)}`}
            </dd>
          </>
        )}
        {ind.formula_spec && (
          <>
            <dt className="text-muted">지표 산식</dt>
            <dd className="num whitespace-normal">{ind.formula_spec}</dd>
          </>
        )}
        <dt className="text-muted">이용 가능 시각</dt>
        <dd>{formatKst(card.available_at)}</dd>
        <dt className="text-muted">최초 발표</dt>
        <dd>
          {card.released_at ? formatKst(card.released_at) : '미상'} ({card.released_at_precision})
        </dd>
        <dt className="text-muted">최초 수집</dt>
        <dd>{formatKst(card.first_seen_at)}</dd>
        <dt className="text-muted">버전</dt>
        <dd className="num whitespace-normal">
          {card.vintage_id}
          {card.backfill && <Badge className="ml-1">연구용 복원 구간</Badge>}
        </dd>
        {card.derived && (
          <>
            <dt className="text-muted">파생값 시각</dt>
            <dd className="whitespace-normal">
              {card.derived.available_at_rule} · 입력 {formatKst(card.derived.inputs_available_at)} · 게시 {formatKst(card.derived.derived_published_at)}
            </dd>
          </>
        )}
      </dl>
      <div className="rounded-xl bg-raised p-3">
        <div className="font-semibold">비교 기준 (주기별 규칙)</div>
        <ul className="mt-1">
          {Object.entries(card.comparisons ?? {}).map(([k, c]) => (
            <li key={k} className="flex flex-wrap justify-between gap-2">
              <span>
                {c.label} <span className="num text-xs text-muted">(목표 {c.target_date} → 실제 {c.compare_date ?? '없음'})</span>
              </span>
              <DeltaText delta={c.delta} diffUnit={card.diff_unit} />
            </li>
          ))}
        </ul>
      </div>
      <div className="rounded-xl bg-raised p-3">
        <div className="font-semibold">과거 대비 위치 · 급변 크기</div>
        <ul className="mt-1">
          {(['pct_5y', 'pct_3y'] as const).map((k) => {
            const v = pct[k]
            return (
              <li key={k}>
                {k === 'pct_5y' ? '5년' : '3년'} 백분위:{' '}
                {v && typeof v === 'object' ? (
                  <span className="num">
                    {v.value} (기간 {v.window}, 관측 {v.n}개)
                  </span>
                ) : (
                  <span className="text-muted">계산 보류 — {String(pct[`${k}_reason`] ?? '이력 부족')}</span>
                )}
              </li>
            )
          })}
          {card.velocity && (
            <li>
              28일 변화 z-score:{' '}
              {card.velocity.zscore !== null ? (
                <span className="num">
                  {card.velocity.zscore} (표본 {card.velocity.sample_size}, 기간 {card.velocity.window}, 현재 관측치 제외)
                </span>
              ) : (
                <span className="text-muted">계산 보류 — {card.velocity.reason}</span>
              )}
              <div className="text-xs text-muted">|z|는 급변 크기만 뜻합니다. 위험 방향: {ind.risk_direction}</div>
            </li>
          )}
        </ul>
      </div>
    </div>
  )
}

/** 기준과 경로: 시작일을 바꾸거나 마지막 며칠을 제외해도 같은 결론인가? */
function BaselineCheck({ points, card, period }: { points: Point[]; card: DataCard; period: string }) {
  const end = points[points.length - 1]
  const variants: { label: string; start: Point | null; end: Point }[] = []
  const base = periodStart(end.date, period)
  for (const shift of [-7, 0, 7]) {
    const s = onOrBefore(points, addDays(base, shift), points.length - 1)
    variants.push({ label: shift === 0 ? '기본 시작일' : `시작일 ${shift > 0 ? '+' : ''}${shift}일`, start: s, end })
  }
  for (const drop of [1, 3]) {
    if (points.length > drop + 2) {
      const e = points[points.length - 1 - drop]
      const s = onOrBefore(points, periodStart(e.date, period), points.length - 1 - drop)
      variants.push({ label: `마지막 ${drop}개 관측 제외`, start: s, end: e })
    }
  }
  return (
    <Details summary="기준 바꿔 보기 — 같은 결론인가?">
      <ul className="flex flex-col gap-1">
        {variants.map((v) => (
          <li key={v.label} className="flex flex-wrap justify-between gap-2">
            <span>
              {v.label} <span className="num text-xs text-muted">({v.start?.date ?? '—'} → {v.end.date})</span>
            </span>
            <DeltaText delta={v.start ? delta(v.end.value, v.start.value, card.unit, card.diff_unit) : null} diffUnit={card.diff_unit} />
          </li>
        ))}
      </ul>
    </Details>
  )
}

function PartialView({ card, ind }: { card: PartialCard; ind: CatalogIndicator }) {
  const b = useApp().bundle!
  return (
    <div className="flex flex-col gap-4">
      <PageTitle sub={ind.plain_summary}>{ind.name}</PageTitle>
      {card.windows.length === 0 ? (
        <ErrorCardView name={ind.name} state={card.state}>
          <div className="mt-2 text-xs">다음 예정 {formatKst(card.next_expected_at)} · 관세청 보도자료를 확인한 뒤 data/curated_public 에 입력하면 표시됩니다.</div>
        </ErrorCardView>
      ) : (
        <Card>
          <SectionTitle>월중 누계 (구간별 별도 보존 · 합산 금지)</SectionTitle>
          <ul className="flex flex-col divide-y divide-line">
            {card.windows.map((w) => (
              <li key={`${w.period}-${w.window}`} className="py-2 text-sm">
                <div className="font-semibold">
                  {w.period} · {w.window === 'month' ? '월간' : `${w.window}일`} 누계
                </div>
                <div className="num">
                  {formatValue(w.value, card.unit, card.value_decimals)} · 전년 동일 구간({w.prior_period}) {formatValue(w.prior_value, card.unit, card.value_decimals)}
                </div>
                <div className="flex flex-wrap gap-3">
                  <span>
                    전년 대비 <DeltaText delta={w.yoy_pct} diffUnit="%" />
                  </span>
                  <span>
                    조업일수 조정 <DeltaText delta={w.per_working_day_yoy_pct} diffUnit="%" />
                  </span>
                </div>
                {w.reason && <div className="text-xs text-muted">{w.reason}</div>}
              </li>
            ))}
          </ul>
          {card.rule && <p className="mt-2 text-xs text-muted">{card.rule}</p>}
        </Card>
      )}
      <BackgroundCard background={ind.background} name={ind.short_name ?? ind.name} />
      <Card>
        <IndicatorHelpBody indicator={ind} catalog={b.catalog} />
      </Card>
    </div>
  )
}
