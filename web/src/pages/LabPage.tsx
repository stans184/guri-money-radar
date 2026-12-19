// 실험실 (Phase 3, 선택 진입 연구 영역): 가린 채 다시 보기(Blind Replay) + 조건별 분포 실험
// 매매 신호가 아니며, 분석 전 고른 조건과 결과를 본 뒤 바꾼 조건을 구분해 남긴다.
import { lazy, Suspense, useEffect, useMemo, useState } from 'react'
import { DataGate, PageTitle } from '../components/Layout'
import { ThoughtBlock } from '../components/JournalBlocks'
import { Badge, Button, Card, Details, SectionTitle, Segmented, TextArea, TextInput } from '../components/ui'
import { addDays, exactValue, onOrBefore, selectAsOf, type Point } from '../lib/compute'
import { getCrisisWindows } from '../lib/data'
import { formatDelta, formatValue } from '../lib/format'
import { useDraft, usePersistentUi } from '../lib/hooks'
import { runLab, specKey, type ConditionSpec, type Direction, type OutcomeSpec } from '../lib/lab'
import { useApp } from '../lib/store'
import { isDataCard, useSeries } from '../lib/useData'
import type { CrisisWindows, DataCard } from '../lib/types'

const LineChart = lazy(() => import('../components/Chart'))

export default function LabPage() {
  return (
    <DataGate>
      <Lab />
    </DataGate>
  )
}

function Lab() {
  const [tab, setTab] = usePersistentUi<'replay' | 'condition'>('lab_tab', 'replay')
  return (
    <div className="flex flex-col gap-4">
      <PageTitle sub="해석 연습을 실제 자료에 적용해 보는 연구 영역입니다. 매수·매도 신호가 아닙니다.">실험실</PageTitle>
      <Segmented
        label="실험 종류"
        value={tab}
        onChange={setTab}
        options={[
          { value: 'replay', label: '가린 채 다시 보기' },
          { value: 'condition', label: '조건별 분포' },
        ]}
      />
      {tab === 'replay' ? <BlindReplay /> : <ConditionLab />}
    </div>
  )
}

function usePublicDataCards(): DataCard[] {
  const b = useApp().bundle!
  return useMemo(() => b.summary.indicators.filter((c): c is DataCard => isDataCard(c) && c.publication_policy === 'public_series' && b.summary.series_ids.includes(c.id)), [b.summary])
}

function IndicatorSelect({ value, onChange, label, cards }: { value: string; onChange: (v: string) => void; label: string; cards: DataCard[] }) {
  return (
    <label className="flex flex-col gap-1 text-sm font-semibold">
      {label}
      <select value={value} onChange={(e) => onChange(e.target.value)} className="tap rounded-xl border border-line bg-surface px-3 text-base font-normal">
        {cards.map((c) => (
          <option key={c.id} value={c.id}>
            {c.short_name ?? c.name}
          </option>
        ))}
      </select>
    </label>
  )
}

// ---------------------------------------------------------------- Blind Replay

interface ReplayDraft {
  indicatorId: string
  cutoff: string
  sentence: string
  revealed: boolean
}

const HORIZON_DAYS = 91

function endOfDayKst(date: string): string {
  return `${date}T23:59:59+09:00`
}

function BlindReplay() {
  const b = useApp().bundle!
  const cards = usePublicDataCards()
  const [d, setD, meta] = useDraft<ReplayDraft>('lab:replay', { indicatorId: cards[0]?.id ?? 'dgs10', cutoff: '', sentence: '', revealed: false })
  const [crisis, setCrisis] = useState<CrisisWindows | null>(null)
  useEffect(() => {
    getCrisisWindows(b.summary.snapshot_id).then(setCrisis).catch(() => setCrisis(null))
  }, [b.summary.snapshot_id])
  const { files, loading } = useSeries([d.indicatorId], b.summary.decision_at)
  const file = files[d.indicatorId]
  const card = cards.find((c) => c.id === d.indicatorId)
  const latest = useMemo(() => (file ? selectAsOf(file.rows, b.summary.decision_at) : []), [file, b.summary.decision_at])
  const first = latest[0]?.date
  const lastDate = latest[latest.length - 1]?.date
  // 이후 13주가 존재하는 날짜만 기준일로 쓸 수 있다
  const maxCutoff = lastDate ? addDays(lastDate, -HORIZON_DAYS) : null
  const minCutoff = first ? addDays(first, 180) : null
  const validCutoff = !!d.cutoff && !!minCutoff && !!maxCutoff && d.cutoff >= minCutoff && d.cutoff <= maxCutoff
  const known = useMemo(() => (file && validCutoff ? selectAsOf(file.rows, endOfDayKst(d.cutoff)) : []), [file, validCutoff, d.cutoff])
  const crisisDates = (crisis?.windows ?? []).filter((w) => minCutoff && maxCutoff && w.peak_date >= minCutoff && w.peak_date <= maxCutoff)

  const pickRandom = () => {
    if (!minCutoff || !maxCutoff) return
    const span = (new Date(maxCutoff).getTime() - new Date(minCutoff).getTime()) / 86400_000
    const day = addDays(minCutoff, Math.floor(Math.random() * Math.max(1, span)))
    const p = onOrBefore(latest, day)
    setD((x) => ({ ...x, cutoff: p?.date ?? day, sentence: '', revealed: false }))
  }

  const windowStart = validCutoff ? addDays(d.cutoff, -365) : null
  const before = known.filter((p) => windowStart && p.date >= windowStart)
  const after = latest.filter((p) => windowStart && p.date >= windowStart && p.date <= addDays(d.cutoff, HORIZON_DAYS))
  const revisions = useMemo(() => {
    if (!d.revealed) return []
    const m = new Map(latest.map((p) => [p.date, p.value]))
    return known.filter((p) => windowStart && p.date >= windowStart).filter((p) => m.has(p.date) && Math.abs((m.get(p.date) ?? 0) - p.value) > 1e-9).map((p) => ({ date: p.date, then: p.value, now: m.get(p.date)! }))
  }, [d.revealed, latest, known, windowStart])
  const base = validCutoff ? exactValue(latest, onOrBefore(latest, d.cutoff)?.date ?? d.cutoff) : null
  const at = (days: number) => (validCutoff ? onOrBefore(latest, addDays(d.cutoff, days)) : null)
  const delta = (p: Point | null) => (p && base && card ? (card.diff_unit === 'bp' ? (p.value - base.value) * 100 : card.diff_unit === '%' ? (p.value / base.value - 1) * 100 : p.value - base.value) : null)

  return (
    <>
      <Card>
        <SectionTitle hint="당시 알 수 있던 값(발표 시각 기준)만 보여 줍니다">가린 채 다시 보기</SectionTitle>
        <div className="flex flex-col gap-3">
          <IndicatorSelect label="지표" value={d.indicatorId} cards={cards} onChange={(v) => setD((x) => ({ ...x, indicatorId: v, cutoff: '', sentence: '', revealed: false }))} />
          <div className="flex flex-wrap items-end gap-2">
            <div className="min-w-40 flex-1">
              <TextInput label="기준일 (이후는 가림)" type="date" value={d.cutoff} onChange={(v) => setD((x) => ({ ...x, cutoff: v, sentence: '', revealed: false }))} />
            </div>
            <Button onClick={pickRandom} disabled={!minCutoff}>
              무작위 날짜
            </Button>
          </div>
          {crisisDates.length > 0 && (
            <div className="flex flex-wrap gap-1 text-sm">
              <span className="text-xs text-muted">사례 분석용 시점:</span>
              {crisisDates.map((w) => (
                <button key={w.id} type="button" className="tap rounded-full border border-line px-3 text-xs" onClick={() => setD((x) => ({ ...x, cutoff: w.peak_date, sentence: '', revealed: false }))}>
                  {w.name}
                </button>
              ))}
            </div>
          )}
          {minCutoff && maxCutoff && <p className="text-xs text-muted">선택 가능 범위 {minCutoff} ~ {maxCutoff} (이후 13주 자료가 있어야 함)</p>}
          {d.cutoff && !validCutoff && !loading && <p className="text-sm text-warn">이 지표로는 고를 수 없는 날짜입니다.</p>}
        </div>
      </Card>
      {validCutoff && card && (
        <>
          <Card>
            <SectionTitle hint={d.revealed ? '이후 13주 공개됨' : `${d.cutoff}까지`}>{card.short_name ?? card.name}</SectionTitle>
            <Suspense fallback={<div className="h-[230px] rounded-xl bg-raised" />}>
              <LineChart
                title="가린 채 다시 보기"
                series={[{ id: card.id, name: card.short_name ?? card.name, unit: card.unit, decimals: card.value_decimals, points: d.revealed ? after : before }]}
                selected={null}
                onSelect={() => undefined}
                compareDates={[d.cutoff]}
                hideAfter={d.revealed ? null : d.cutoff}
              />
            </Suspense>
            {!d.revealed && before.some((p) => p.backfill) && <p className="mt-1 text-xs text-muted">일부 구간은 공식 빈티지에 보수적 발표 지연을 적용한 연구용 복원 값입니다.</p>}
          </Card>
          <Card>
            <SectionTitle hint={meta.savedAt ? '이 기기에 저장됨' : undefined}>가리기 전 한 문장</SectionTitle>
            <ThoughtBlock title="내 예상">
              <TextArea label="이후 13주 동안 무엇이 보일까요? 그렇게 생각한 근거는?" value={d.sentence} disabled={d.revealed} onChange={(t) => setD((x) => ({ ...x, sentence: t }))} />
            </ThoughtBlock>
            {!d.revealed ? (
              <div className="mt-2">
                <Button kind="primary" disabled={!d.sentence.trim()} onClick={() => setD((x) => ({ ...x, revealed: true }))}>
                  이후 13주 공개
                </Button>
              </div>
            ) : (
              <div className="mt-3 flex flex-col gap-2 text-sm">
                <div className="grid grid-cols-3 gap-2">
                  {[
                    ['4주 뒤', at(28)],
                    ['8주 뒤', at(56)],
                    ['13주 뒤', at(91)],
                  ].map(([label, p]) => (
                    <div key={label as string} className="rounded-xl border border-line p-2">
                      <div className="text-xs text-muted">{label as string}</div>
                      <div className="num">{formatValue((p as Point | null)?.value, card.unit, card.value_decimals)}</div>
                      <div className="num text-xs">{formatDelta(delta(p as Point | null), card.diff_unit)}</div>
                    </div>
                  ))}
                </div>
                {revisions.length > 0 && (
                  <Details summary={`기준일 이전 값 중 나중에 정정된 값 ${revisions.length}개`}>
                    <ul className="num text-xs">
                      {revisions.slice(-20).map((r) => (
                        <li key={r.date}>
                          {r.date}: 당시 {formatValue(r.then, card.unit, card.value_decimals)} → 현재 {formatValue(r.now, card.unit, card.value_decimals)}
                        </li>
                      ))}
                    </ul>
                  </Details>
                )}
                <p className="text-xs text-muted">결과가 예상과 같았더라도 그 이유까지 맞았는지는 별개입니다. 4주 전후 자기 점검의 ‘처음 보는 사례’로 써도 됩니다.</p>
                <Button kind="ghost" className="self-start" onClick={() => setD((x) => ({ ...x, cutoff: '', sentence: '', revealed: false }))}>
                  새 날짜로 다시
                </Button>
              </div>
            )}
          </Card>
        </>
      )}
    </>
  )
}

// ---------------------------------------------------------------- Condition lab

interface LabRun {
  key: string
  tag: 'pre_registered' | 'post_hoc'
  registered_at: string
  cond: ConditionSpec
  out: OutcomeSpec
}

const WINDOWS = [
  { value: '28', label: '4주 변화' },
  { value: '91', label: '13주 변화' },
]
const HORIZONS = [
  { value: '28', label: '4주 뒤' },
  { value: '91', label: '13주 뒤' },
  { value: '182', label: '26주 뒤' },
]

function ConditionLab() {
  const b = useApp().bundle!
  const cards = usePublicDataCards()
  const [form, setForm] = useDraft('lab:condition', { condId: 'ic4wsa', window: '28', direction: 'up' as Direction, threshold: '20000', outId: 'dgs10', horizon: '91' })
  const [runs, setRuns] = usePersistentUi<LabRun[]>('lab_runs', [])
  const condCard = cards.find((c) => c.id === form.condId) ?? cards[0]
  const outCard = cards.find((c) => c.id === form.outId) ?? cards[0]
  const cond: ConditionSpec = { indicatorId: condCard?.id ?? '', windowDays: Number(form.window), direction: form.direction, threshold: Number(form.threshold) || 0, diffUnit: condCard?.diff_unit ?? 'bp' }
  const out: OutcomeSpec = { indicatorId: outCard?.id ?? '', horizonDays: Number(form.horizon), diffUnit: outCard?.diff_unit ?? 'bp' }
  const key = specKey(cond, out)
  const active = runs.find((r) => r.key === key)
  const seenResults = runs.length > 0
  const { files, points, loading } = useSeries(active ? [...new Set([active.cond.indicatorId, active.out.indicatorId])] : [], b.summary.decision_at)

  const result = useMemo(() => {
    if (!active || loading) return null
    const cf = files[active.cond.indicatorId]
    const op = points[active.out.indicatorId]
    if (!cf || !op) return null
    return runLab(cf.rows, op, active.cond, active.out, b.summary.decision_at)
  }, [active, loading, files, points, b.summary.decision_at])

  const register = () => {
    if (active) return
    const run: LabRun = { key, tag: seenResults ? 'post_hoc' : 'pre_registered', registered_at: new Date().toISOString(), cond, out }
    setRuns([...runs, run])
  }
  const unitLabel = (u: string) => (u === 'bp' ? 'bp' : u === '%' ? '%' : u)
  const fmt = (v: number | null, u: string) => (v === null ? '—' : formatDelta(v, u))

  return (
    <>
      <Card>
        <SectionTitle hint="결과를 보기 전에 조건을 고정합니다">조건별 분포 실험</SectionTitle>
        <div className="flex flex-col gap-3">
          <IndicatorSelect label="조건 지표" value={form.condId} cards={cards} onChange={(v) => setForm((f) => ({ ...f, condId: v }))} />
          <div className="flex flex-wrap gap-2">
            <Segmented label="변화 기간" value={form.window} onChange={(v) => setForm((f) => ({ ...f, window: v }))} options={WINDOWS} />
            <Segmented
              label="방향"
              value={form.direction}
              onChange={(v) => setForm((f) => ({ ...f, direction: v }))}
              options={[
                { value: 'up', label: '이상 상승' },
                { value: 'down', label: '이상 하락' },
              ]}
            />
          </div>
          <TextInput label={`기준 크기 (${unitLabel(condCard?.diff_unit ?? '')})`} type="number" value={form.threshold} onChange={(v) => setForm((f) => ({ ...f, threshold: v }))} />
          <IndicatorSelect label="이후 변화를 볼 지표" value={form.outId} cards={cards} onChange={(v) => setForm((f) => ({ ...f, outId: v }))} />
          <Segmented label="결과 시차" value={form.horizon} onChange={(v) => setForm((f) => ({ ...f, horizon: v }))} options={HORIZONS} />
          <div className="flex flex-wrap items-center gap-2">
            <Button kind="primary" disabled={!!active || !condCard || !outCard} onClick={register}>
              {active ? '고정된 조건' : seenResults ? '조건 고정 (사후 변경으로 기록)' : '조건 고정하고 결과 보기'}
            </Button>
            {active && <Badge tone={active.tag === 'pre_registered' ? 'ok' : 'warn'}>{active.tag === 'pre_registered' ? '분석 전 고른 조건' : '결과를 본 뒤 바꾼 조건'}</Badge>}
          </div>
          <p className="text-xs text-muted">조건은 당시 첫 발표값과 발표 시각으로 판정하고, 결과는 신호가 확정된 다음 관측일부터 셉니다. 직전 신호와 14일 이내로 이어지는 신호는 하나의 사건으로 묶습니다.</p>
        </div>
      </Card>
      {active && (
        <Card>
          <SectionTitle hint={result?.commonStart ? `공통 기간 ${result.commonStart} ~ ${result.commonEnd}` : undefined}>결과</SectionTitle>
          {!result ? (
            <div className="h-24 animate-pulse rounded-xl bg-raised" />
          ) : (
            <div className="flex flex-col gap-3 text-sm">
              <p>
                조건 충족 관측 {result.signals}회 → 독립 사건 <strong>{result.events.length}건</strong> (결과 계산 가능 {result.conditional.n}건)
              </p>
              <table className="num w-full text-left">
                <thead>
                  <tr className="text-xs text-muted">
                    <th className="font-normal">{outCard?.short_name ?? out.indicatorId} 변화</th>
                    <th className="font-normal">조건 충족 후</th>
                    <th className="font-normal">전체 기간(무조건)</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td>표본 수</td>
                    <td>{result.conditional.n}</td>
                    <td>{result.baseline.n}</td>
                  </tr>
                  <tr>
                    <td>중앙값</td>
                    <td>{fmt(result.conditional.median, active.out.diffUnit)}</td>
                    <td>{fmt(result.baseline.median, active.out.diffUnit)}</td>
                  </tr>
                  <tr>
                    <td>하위 10%</td>
                    <td>{fmt(result.conditional.p10, active.out.diffUnit)}</td>
                    <td>{fmt(result.baseline.p10, active.out.diffUnit)}</td>
                  </tr>
                  <tr>
                    <td>상위 10%</td>
                    <td>{fmt(result.conditional.p90, active.out.diffUnit)}</td>
                    <td>{fmt(result.baseline.p90, active.out.diffUnit)}</td>
                  </tr>
                  <tr>
                    <td>상승 비중</td>
                    <td>{result.conditional.shareUp === null ? '—' : `${result.conditional.shareUp}%`}</td>
                    <td>{result.baseline.shareUp === null ? '—' : `${result.baseline.shareUp}%`}</td>
                  </tr>
                </tbody>
              </table>
              {result.events.length < 8 && <p className="rounded-xl bg-warn-soft p-2 text-warn">사건 수가 적어 일반화를 보류합니다. 아래 사건별 결과를 직접 확인하세요.</p>}
              <p className="text-xs text-muted">무조건 분포의 표본은 서로 겹치는 구간이라 독립 표본 수보다 많아 보입니다. 상관이 인과를 뜻하지 않습니다.</p>
              <Details summary={`사건별 결과 (${result.events.length})`}>
                <ul className="num flex flex-col gap-1 text-xs">
                  {result.events.map((e) => (
                    <li key={e.first.date}>
                      {e.first.date} 조건 {formatDelta(e.first.change, active.cond.diffUnit)}
                      {e.count > 1 ? ` (연속 ${e.count}회)` : ''} → {e.forward ? `${e.forward.start}~${e.forward.end} ${formatDelta(e.forward.change, active.out.diffUnit)}` : '이후 자료 부족'}
                    </li>
                  ))}
                </ul>
              </Details>
            </div>
          )}
        </Card>
      )}
      {runs.length > 0 && (
        <Card>
          <SectionTitle>실험 기록 (이 기기)</SectionTitle>
          <ul className="flex flex-col gap-1 text-sm">
            {runs.map((r) => (
              <li key={r.key + r.registered_at} className="flex flex-wrap items-center gap-2">
                <Badge tone={r.tag === 'pre_registered' ? 'ok' : 'warn'}>{r.tag === 'pre_registered' ? '분석 전' : '사후 변경'}</Badge>
                <span>
                  {r.cond.indicatorId.toUpperCase()} {r.cond.windowDays}일 {r.cond.direction === 'up' ? '≥ +' : '≤ −'}
                  {Math.abs(r.cond.threshold)}
                  {r.cond.diffUnit} → {r.out.indicatorId.toUpperCase()} {r.out.horizonDays}일 뒤
                </span>
              </li>
            ))}
          </ul>
          <div className="mt-2">
            <Button kind="ghost" onClick={() => setRuns([])}>
              실험 기록 비우기
            </Button>
          </div>
          <p className="mt-1 text-xs text-muted">주가지수 기반 방향성·급락 경보 검증(21·63·126거래일, −10% 최저 종가, MDD, 사건 단위 평가, Purging)은 권리 제한 자료를 쓰므로 PC 연구 모듈에서 실행합니다.</p>
        </Card>
      )}
    </>
  )
}
