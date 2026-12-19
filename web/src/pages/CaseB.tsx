// 사례 B · 반도체 수출 신기록은 출하량 증가를 뜻할까? (금액·단가·물량 분해, SPECSHEET §2.3)
import { useMemo } from 'react'
import { Link } from 'react-router'
import { TwoPane } from '../components/Layout'
import { FirstThought, HypothesesCard, SaveBar, useComposerDraft } from '../components/Composer'
import { DeltaText, ValueText } from '../components/Status'
import { Badge, Button, Card, ExternalLink, SectionTitle, Segmented } from '../components/ui'
import { ShareButton } from '../components/Share'
import { buildObservation, evidenceFromCard, type EvidenceIndicator } from '../lib/journal'
import { formatKst, MEASUREMENT_LABEL } from '../lib/format'
import { useApp } from '../lib/store'
import { useSeries } from '../lib/useData'
import type { LearningCase, SourceJson, Summary } from '../lib/types'

type Mark = 'support' | 'weaken' | 'unknown'
const MARK_LABEL: Record<Mark, string> = { support: '지지 근거 있음', weaken: '약화 근거 있음', unknown: '자료 없음 · 미확인' }

export default function CaseB({ lc, summary, decisionAt, questionId, sharedNotice }: { lc: LearningCase; summary: Summary; decisionAt: string; questionId: string; sharedNotice?: React.ReactNode }) {
  const b = useApp().bundle!
  const [draft, setDraft, meta] = useComposerDraft(`case:${lc.id}`, { type: 'release', indicator_id: lc.review_trigger_default.indicator_id, label: lc.review_trigger_default.label })
  const monthlyId = 'kr_semis_exports_monthly'
  const { points } = useSeries([monthlyId], decisionAt)
  const monthlyCard = summary.indicators.find((c) => c.id === monthlyId)
  const base = lc.baseline!
  const marks = (id: string): Mark => (draft.extra[`mark_${id}`] as Mark) ?? 'unknown'
  const setMark = (id: string, m: Mark) => setDraft((d) => ({ ...d, extra: { ...d.extra, [`mark_${id}`]: m } }))
  const conclusion = draft.extra.conclusion ?? ''
  const volumeConfirmed = marks('volume') === 'support'
  const revealed = draft.revealed

  const baselineEvidence: EvidenceIndicator[] = useMemo(
    () =>
      base.rows.map((r) => ({
        id: r.id,
        name: `${r.label} (${base.label})`,
        unit: r.prev !== null ? r.unit : '%',
        diff_unit: '%',
        value_decimals: 1,
        publication_policy: 'public_series' as const,
        data_validity: 'valid',
        compare: r.prev !== null && r.curr !== null ? { start_date: '2026-10', start_value: r.prev, end_date: '2026-11', end_value: r.curr, delta: r.change_pct } : { start_date: '2026-10', start_value: null, end_date: '2026-11', end_value: r.change_pct, delta: r.change_pct },
        source: { provider: '산업통상부', series_id: 'ICT 수출입 동향 2026-11', url: base.source_url },
      })),
    [base],
  )

  const build = () => {
    const evidence = [...baselineEvidence]
    if (monthlyCard) evidence.push(evidenceFromCard(monthlyCard, points[monthlyId] ?? null, '3m'))
    const sources: SourceJson[] = [{ provider: '산업통상부', series_id: 'ICT 수출입 동향', url: base.source_url }]
    return {
      observation: buildObservation({ summary, sources, evidence, period: '1m', compareDates: ['2026-10', '2026-11'] }),
      kind: 'case' as const,
      caseId: lc.id,
      questionId,
      questionText: lc.title,
    }
  }

  const left = (
    <>
      <Card>
        <SectionTitle hint="같은 자료 안에서 10월 → 11월">{base.label}</SectionTitle>
        <ul className="flex flex-col gap-2">
          {base.rows.map((r) => (
            <li key={r.id} className="rounded-xl border border-line p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold">{r.label}</span>
                <Badge tone={r.measurement_type === 'amount' ? 'accent' : 'neutral'}>{MEASUREMENT_LABEL[r.measurement_type]}</Badge>
              </div>
              <div className="flex flex-wrap items-baseline gap-x-2">
                {r.prev !== null && r.curr !== null && (
                  <>
                    <ValueText value={r.prev} unit={r.unit} decimals={1} />
                    <span aria-hidden>→</span>
                    <ValueText value={r.curr} unit={r.unit} decimals={1} className="text-lg" />
                  </>
                )}
                <DeltaText delta={r.change_pct} diffUnit="%" />
                <span className="text-xs text-muted">{r.change_label}</span>
              </div>
            </li>
          ))}
        </ul>
        <p className="mt-2 text-xs text-muted">
          출처: <ExternalLink href={base.source_url}>산업통상부 보도자료</ExternalLink> ({base.source})
        </p>
        {monthlyCard && monthlyCard.card_kind === 'data' && 'current_value' in monthlyCard && monthlyCard.current_value !== undefined && (
          <p className="mt-1 text-xs">
            <Link to={`/explore/${monthlyId}`} className="font-semibold text-accent">
              월간 수출액 시계열 열기 →
            </Link>
          </p>
        )}
      </Card>

      {revealed && (
        <>
          <Card>
            <SectionTitle>경쟁 설명 비교 — 세 설명은 동시에 성립할 수 있습니다</SectionTitle>
            <ul className="flex flex-col gap-3">
              {lc.competing_explanations!.map((e) => (
                <li key={e.id} className="rounded-xl border border-line p-3 text-sm">
                  <div className="font-semibold">{e.explanation}</div>
                  <div className="mt-1">
                    <span className="text-muted">다음에 확인할 근거:</span> {e.next_evidence}
                  </div>
                  <div>
                    <span className="text-muted">설명을 약화하는 관측:</span> {e.weakening_observation}
                  </div>
                  <div className="mt-2">
                    <Segmented
                      label={`${e.explanation} 근거 상태`}
                      value={marks(e.id)}
                      onChange={(m) => setMark(e.id, m)}
                      options={(['unknown', 'support', 'weaken'] as Mark[]).map((m) => ({ value: m, label: MARK_LABEL[m] }))}
                    />
                  </div>
                </li>
              ))}
            </ul>
          </Card>
          <Card>
            <SectionTitle>하지 않는 계산</SectionTitle>
            {lc.forbidden_calculations!.map((f) => (
              <div key={f.id} className="rounded-xl border border-danger/40 bg-danger-soft p-3 text-sm">
                <div className="font-semibold text-danger">✕ {f.label}</div>
                <div>{f.reason}</div>
              </div>
            ))}
            <ul className="mt-3 list-disc pl-5 text-sm leading-relaxed">
              {lc.boundary_rules.map((r) => (
                <li key={r}>{r}</li>
              ))}
            </ul>
          </Card>
        </>
      )}
    </>
  )

  const header = (
    <>
      {sharedNotice}
      <Card>
        <h1 className="text-lg font-extrabold leading-snug">{lc.title}</h1>
        <p className="mt-1 text-xs text-muted">기준 시각 {formatKst(summary.decision_at)}</p>
        <div className="mt-2">
          <ShareButton questionId={questionId} snapshotId={summary.snapshot_id} period="1m" />
        </div>
      </Card>
    </>
  )

  const right = (
    <>
      <FirstThought draft={draft} setDraft={setDraft} prompt={lc.first_prompt} unsureLabel={lc.unsure_label} savedAt={meta.savedAt} error={meta.error} />
      {revealed && (
        <Card>
          <SectionTitle>지금 자료로 말할 수 있는 결론</SectionTitle>
          <p className="mb-2 text-sm text-muted">비교 가능한 수량 자료가 없으면 아래 결론이 유효합니다. 확인되지 않은 부분을 적는 것도 정식 결론입니다.</p>
          <div className="flex flex-wrap gap-2">
            <Button
              kind={conclusion === lc.valid_conclusion_without_volume ? 'primary' : 'secondary'}
              onClick={() =>
                setDraft((d) => ({
                  ...d,
                  extra: { ...d.extra, conclusion: lc.valid_conclusion_without_volume! },
                  hypotheses: { ...d.hypotheses, judgement: volumeConfirmed ? d.hypotheses.judgement : 'hold', missing_data: d.hypotheses.missing_data || '동일 범위·규격의 수량(비트 출하량)과 제품별 평균판매단가' },
                }))
              }
            >
              “{lc.valid_conclusion_without_volume}”
            </Button>
          </div>
        </Card>
      )}
      {revealed && (
        <HypothesesCard
          draft={draft}
          setDraft={setDraft}
          catalog={b.catalog}
          suggestions={{ alternatives: lc.competing_explanations!.map((e) => e.explanation), distinguishing: lc.competing_explanations!.map((e) => e.next_evidence) }}
          reviewDefault={{ type: 'release', indicator_id: monthlyId }}
        />
      )}
      {revealed && lc.review_assignment && (
        <Card>
          <SectionTitle>복기 과제</SectionTitle>
          <p className="text-sm">{lc.review_assignment.text}</p>
          <p className="mt-2 text-sm text-muted">{lc.review_assignment.transfer_prompt}</p>
        </Card>
      )}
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
