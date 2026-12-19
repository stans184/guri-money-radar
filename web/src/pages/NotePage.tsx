// 지표 하나에서 바로 한 줄 쓰기: 공개 질문 선택 또는 내 질문 직접 쓰기 → 근거 자동 첨부 → 저장
import { useMemo } from 'react'
import { Link, useParams, useSearchParams } from 'react-router'
import { DataGate, TwoPane } from '../components/Layout'
import { FirstThought, HypothesesCard, SaveBar, useComposerDraft } from '../components/Composer'
import { FactBlock } from '../components/JournalBlocks'
import { ShareButton } from '../components/Share'
import { DeltaText, SourceLinkCardView, StateBadges, ValueText } from '../components/Status'
import { Card, ExternalLink, SectionTitle, Segmented } from '../components/ui'
import { periodChange } from '../lib/compute'
import { formatKst } from '../lib/format'
import { buildObservation, evidenceFromCard } from '../lib/journal'
import { useNow, usePersistentUi } from '../lib/hooks'
import { useApp } from '../lib/store'
import { isDataCard, useSeries } from '../lib/useData'
import type { SourceLinkCard, Summary } from '../lib/types'
import { periodOptions } from './IndicatorPage'

const PERIOD_LABEL: Record<string, string> = { '1m': '1개월', '3m': '3개월', '1y': '1년', '5y': '5년' }

export default function NotePage() {
  return (
    <DataGate>
      <NoteRoute />
    </DataGate>
  )
}

function NoteRoute() {
  const { indicatorId = '' } = useParams()
  const [sp] = useSearchParams()
  const b = useApp().bundle!
  return <NoteView indicatorId={indicatorId} questionId={sp.get('q')} summary={b.summary} period={sp.get('p') ?? undefined} />
}

export function NoteView({ indicatorId, questionId, summary, period: initialPeriod, sharedNotice }: { indicatorId: string; questionId: string | null; summary: Summary; period?: string; sharedNotice?: React.ReactNode }) {
  const b = useApp().bundle!
  const now = useNow()
  const card = summary.indicators.find((c) => c.id === indicatorId)
  const ind = b.catalog.indicators.find((i) => i.id === indicatorId)
  const q = questionId ? b.cases.indicator_questions.find((x) => x.id === questionId) : undefined
  const freq = ind?.frequency ?? 'daily'
  const opts = periodOptions(freq)
  const [period, setPeriod] = usePersistentUi<string>(`note_period:${indicatorId}`, initialPeriod && opts.includes(initialPeriod) ? initialPeriod : opts[0])
  const [draft, setDraft, meta] = useComposerDraft(`note:${indicatorId}:${questionId ?? 'custom'}`, { type: 'release', indicator_id: ind?.publication_policy === 'public_series' ? indicatorId : 'dgs10' })
  const { points } = useSeries(card && isDataCard(card) ? [indicatorId] : [], summary.decision_at)
  const pts = useMemo(() => points[indicatorId] ?? [], [points, indicatorId])
  if (!card || !ind) return <p className="text-muted">이 스냅샷에 없는 지표입니다.</p>
  const pc = isDataCard(card) && pts.length ? periodChange(pts, period, card.unit, card.diff_unit) : null

  const build = () => {
    const ev = evidenceFromCard(card, isDataCard(card) ? pts : null, period)
    return {
      observation: buildObservation({ summary, sources: [ind.source], evidence: [ev], period, compareDates: pc?.startDate ? [pc.startDate, pc.endDate] : [] }),
      kind: (q ? 'indicator' : 'custom') as 'indicator' | 'custom',
      caseId: null,
      questionId: q?.id ?? null,
      questionText: q?.text ?? `${ind.short_name ?? ind.name}에 대한 내 질문`,
    }
  }

  const left = (
    <>
      {card.card_kind === 'source_link' ? (
        <SourceLinkCardView card={card as SourceLinkCard} />
      ) : (
        <Card>
          <SectionTitle hint={<StateBadges card={card} now={now} compact />}>{ind.name}</SectionTitle>
          <div className="mb-3">
            <Segmented label="비교 기간" value={period} onChange={setPeriod} options={opts.map((p) => ({ value: p, label: PERIOD_LABEL[p] ?? p }))} />
          </div>
          <FactBlock title="자동 첨부되는 관찰" note="공개 스냅샷 값만 첨부되며 수정할 수 없습니다.">
            {isDataCard(card) && pc ? (
              <div className="flex flex-wrap items-baseline gap-x-2">
                <span className="num text-xs text-muted">{pc.startDate}</span>
                <ValueText value={pc.startValue} unit={card.unit} decimals={card.value_decimals} />
                <span aria-hidden>→</span>
                <span className="num text-xs text-muted">{pc.endDate}</span>
                <ValueText value={pc.endValue} unit={card.unit} decimals={card.value_decimals} className="text-lg" />
                <DeltaText delta={pc.delta} diffUnit={card.diff_unit} />
              </div>
            ) : (
              <span className="text-sm text-muted">비교할 값이 없습니다 (출처·상태만 첨부)</span>
            )}
          </FactBlock>
          <p className="mt-2 text-xs text-muted">
            <Link to={`/explore/${ind.id}`}>차트와 계산 확인 열기</Link> · 출처 <ExternalLink href={ind.source.url}>{ind.source.provider}</ExternalLink>
          </p>
        </Card>
      )}
      <Card>
        <SectionTitle>읽기 전에</SectionTitle>
        <ul className="list-disc pl-5 text-sm leading-relaxed">
          <li>측정 대상: {ind.measures_what}</li>
          {ind.common_misreadings.slice(0, 2).map((m) => (
            <li key={m}>흔한 오독: {m}</li>
          ))}
        </ul>
      </Card>
    </>
  )
  const header = (
    <>
      {sharedNotice}
      <Card>
        <h1 className="text-lg font-extrabold leading-snug">{q?.text ?? `${ind.short_name ?? ind.name} — 내 질문 쓰기`}</h1>
        <p className="mt-1 text-xs text-muted">
          기준 시각 {formatKst(summary.decision_at)} · 스냅샷 <span className="num">{summary.snapshot_id}</span>
        </p>
        {q && (
          <div className="mt-2">
            <ShareButton questionId={q.id} snapshotId={summary.snapshot_id} period={period} />
          </div>
        )}
      </Card>
    </>
  )

  const right = (
    <>
      <FirstThought draft={draft} setDraft={setDraft} prompt={q ? '지금 떠오르는 설명을 한 줄로' : '이 자료를 보고 든 생각'} unsureLabel="아직 모르겠어요" questionText={q?.text} allowCustomQuestion={!q} savedAt={meta.savedAt} error={meta.error} />
      {draft.revealed && <HypothesesCard draft={draft} setDraft={setDraft} catalog={b.catalog} reviewDefault={{ type: 'release', indicator_id: ind.publication_policy === 'public_series' ? ind.id : 'dgs10' }} />}
      <Card>
        <SaveBar draft={draft} clear={meta.clear} build={build} />
      </Card>
    </>
  )
  return (
    <div className="flex flex-col gap-4">
      {header}
      <TwoPane left={left} right={right} />
    </div>
  )
}
