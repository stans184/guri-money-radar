// 사례 B · 반도체 수출 신기록은 출하량 증가를 뜻할까? (금액·단가·물량 분해, SPECSHEET §2.3)
import { useCallback, useState } from 'react'
import { Link } from 'react-router'
import { TwoPane } from '../components/Layout'
import { CaseAskCard, ThinkFirst } from '../components/CaseParts'
import { currentAppUrl, type BriefBuilder } from '../components/AskAI'
import { DeltaText, ValueText } from '../components/Status'
import { Badge, Card, ExternalLink, SectionTitle } from '../components/ui'
import { ShareButton } from '../components/Share'
import { buildCaseBrief, type BriefSection } from '../lib/aiBrief'
import { formatDelta, formatKst, formatValue, MEASUREMENT_LABEL } from '../lib/format'
import { useApp } from '../lib/store'
import type { DataCard, LearningCase, Summary } from '../lib/types'

export default function CaseB({ lc, summary, questionId, sharedNotice }: { lc: LearningCase; summary: Summary; decisionAt: string; questionId: string; sharedNotice?: React.ReactNode }) {
  const b = useApp().bundle!
  const [revealed, setRevealed] = useState(false)
  const monthlyId = 'kr_semis_exports_monthly'
  const monthlyCard = summary.indicators.find((c) => c.id === monthlyId)
  const base = lc.baseline!
  const iqText = b.cases.indicator_questions.find((q) => q.id === questionId)?.text

  const buildBrief: BriefBuilder = useCallback(
    (focus, question) => {
      const sections: BriefSection[] = [
        {
          heading: base.label,
          lines: [
            ...base.rows.map(
              (r) =>
                `- ${r.label} [${MEASUREMENT_LABEL[r.measurement_type] ?? r.measurement_type}]: ${r.prev !== null && r.curr !== null ? `${formatValue(r.prev, r.unit, 1)} → ${formatValue(r.curr, r.unit, 1)}, ` : ''}${formatDelta(r.change_pct, '%')} (${r.change_label})`,
            ),
            `- 출처: ${base.source} · ${base.source_url}`,
          ],
        },
      ]
      const m = monthlyCard as DataCard | undefined
      if (m && m.current_value !== undefined) sections.push({ heading: '월간 반도체 수출액 (공개 시계열 최신 값)', lines: [`- ${m.observation_date}: ${formatValue(m.current_value, m.unit, m.value_decimals)}`] })
      if (!revealed) sections.push({ heading: '아직 펼치지 않은 자료', lines: ['- 경쟁 설명 비교와 하지 않는 계산은 아직 보지 않았습니다. 위 수치만으로 먼저 추론해 보려 합니다.'] })
      if (revealed) {
        sections.push({
          heading: '경쟁 설명 (동시에 성립할 수 있음)',
          lines: lc.competing_explanations!.flatMap((e) => [`- ${e.explanation}`, `  - 다음에 확인할 근거: ${e.next_evidence}`, `  - 설명을 약화하는 관측: ${e.weakening_observation}`]),
        })
        sections.push({ heading: '하지 않는 계산', lines: lc.forbidden_calculations!.map((f) => `- ${f.label}: ${f.reason}`) })
        sections.push({ heading: '해석 경계 규칙', lines: lc.boundary_rules.map((r) => `- ${r}`) })
        if (lc.valid_conclusion_without_volume) sections.push({ heading: '수량 자료 없이 말할 수 있는 결론', lines: [`- ${lc.valid_conclusion_without_volume}`] })
        if (lc.review_assignment) sections.push({ heading: '더 생각해 볼 과제', lines: [`- ${lc.review_assignment.text}`, `- ${lc.review_assignment.transfer_prompt}`] })
      }
      return buildCaseBrief({ title: lc.short_title, question: question ?? iqText ?? lc.title, summary, focus, sections, appUrl: currentAppUrl(`/case/${lc.id}`), now: new Date() })
    },
    [base, monthlyCard, revealed, lc, summary, iqText],
  )

  const left = (
    <>
      <Card>
        <SectionTitle hint="같은 자료 안에서 10월 → 11월">{base.label}</SectionTitle>
        <ul className="flex flex-col gap-2">
          {base.rows.map((r) => (
            <li key={r.id} className="rounded-xl bg-raised p-3">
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
                <li key={e.id} className="rounded-xl bg-raised p-3 text-sm">
                  <div className="font-semibold">{e.explanation}</div>
                  <div className="mt-1">
                    <span className="text-muted">다음에 확인할 근거:</span> {e.next_evidence}
                  </div>
                  <div>
                    <span className="text-muted">설명을 약화하는 관측:</span> {e.weakening_observation}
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
      <ThinkFirst prompt={lc.first_prompt} unsureLabel={lc.unsure_label} revealed={revealed} onReveal={() => setRevealed(true)} />
      {revealed && lc.valid_conclusion_without_volume && (
        <Card>
          <SectionTitle>지금 자료로 말할 수 있는 결론</SectionTitle>
          <p className="text-sm text-muted">비교 가능한 수량 자료가 없으면 아래 결론이 유효합니다. 확인되지 않은 부분을 그대로 두는 것도 정식 결론입니다.</p>
          <p className="mt-2 rounded-xl bg-raised p-3 text-[0.9375rem] font-semibold leading-relaxed">“{lc.valid_conclusion_without_volume}”</p>
        </Card>
      )}
      {revealed && lc.review_assignment && (
        <Card>
          <SectionTitle>더 생각해 볼 과제</SectionTitle>
          <p className="text-sm">{lc.review_assignment.text}</p>
          <p className="mt-2 text-sm text-muted">{lc.review_assignment.transfer_prompt}</p>
        </Card>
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
