// 복기: 당시 기록과 새 근거를 나란히 비교 → 유지·수정·철회·보류를 시간순 Append (SPECSHEET §3.3, AC-13)
// 정정(같은 관측일 값 변경)과 신규 발표(새 관측일)를 구분하고, 시장 결과와 설명의 근거 여부를 따로 묻는다.
import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router'
import { PageTitle, TwoPane } from '../components/Layout'
import { EvidenceList, ObservationView, ThoughtBlock } from '../components/JournalBlocks'
import { SavedOnDevice } from '../components/Notices'
import { Badge, Button, Card, LinkButton, SectionTitle, Segmented, TextArea, useToast } from '../components/ui'
import { putEntry } from '../lib/db'
import { formatKst, formatValue } from '../lib/format'
import { useDraft } from '../lib/hooks'
import { appendReview, CHANGE_TYPE_LABEL, DECISION_LABEL, detectChanges, evidenceFromCard, type ChangeType, type DecisionUpdate, type EvidenceIndicator, type JournalEntry } from '../lib/journal'
import { holdDataSwitch, useApp } from '../lib/store'
import { isDataCard, useSeries } from '../lib/useData'
import { useEntry } from '../lib/useJournal'

interface ReviewDraft {
  blind_on: boolean
  blind_sentence: string
  revealed: boolean
  what_changed: string
  decision_update: DecisionUpdate | ''
  market_outcome_note: string
  explanation_evidence_note: string
  reason: string
  remaining_questions: string
}

export default function ReviewFlowPage() {
  const { entryId = '' } = useParams()
  const { entry, error } = useEntry(entryId)
  const b = useApp().bundle
  if (error) return <p className="text-danger">기록을 읽지 못했습니다: {error}</p>
  if (entry === undefined) return <div className="h-40 animate-pulse rounded-[var(--radius-card)] bg-raised" />
  if (entry === null) return <p className="text-muted">이 기기에서 기록을 찾을 수 없습니다.</p>
  if (!b)
    return (
      <Card>
        <p>새 공개 자료가 없어 복기 비교를 할 수 없습니다. 한 번 온라인으로 자료를 받은 뒤 다시 열어 주세요. 당시 기록은 내 기록에서 볼 수 있습니다.</p>
        <div className="mt-3">
          <LinkButton to={`/journal/${entry.id}`}>기록 열기</LinkButton>
        </div>
      </Card>
    )
  return <Flow entry={entry} />
}

function Flow({ entry }: { entry: JournalEntry }) {
  const b = useApp().bundle!
  const nav = useNavigate()
  const [toast, show] = useToast()
  const [busy, setBusy] = useState(false)
  const lc = entry.case_id ? b.cases.cases.find((c) => c.id === entry.case_id) : undefined
  const blindDefault = lc?.review_assignment?.blind_first ?? true
  const [draft, setDraft, meta] = useDraft<ReviewDraft>(`review:${entry.id}`, {
    blind_on: blindDefault,
    blind_sentence: '',
    revealed: false,
    what_changed: '',
    decision_update: '',
    market_outcome_note: '',
    explanation_evidence_note: '',
    reason: '',
    remaining_questions: '',
  })
  useEffect(() => holdDataSwitch(), [])

  // 당시 근거 지표 중 공개 수치가 있는 것만 새 값과 비교 (권리 제한 지표는 출처 링크만)
  const lastEvidence: EvidenceIndicator[] = useMemo(
    () => (entry.reviews.length ? entry.reviews[entry.reviews.length - 1].new_evidence : entry.observation.evidence_snapshot.indicators),
    [entry],
  )
  const ids = useMemo(
    () => entry.observation.evidence_snapshot.indicators.filter((e) => e.publication_policy === 'public_series' && isDataCard(b.summary.indicators.find((c) => c.id === e.id))).map((e) => e.id),
    [entry, b.summary],
  )
  const { points, loading } = useSeries(ids, b.summary.decision_at)
  const sameSnapshot = b.summary.snapshot_id === entry.observation.snapshot_id && entry.reviews.length === 0

  const changes = useMemo(() => {
    if (loading) return null
    // 정정은 최초 기록의 당시 값과 비교, 신규 발표는 마지막 복기 이후 기준
    const base = detectChanges(entry.observation.evidence_snapshot.indicators, points)
    const since = entry.reviews.length ? detectChanges(lastEvidence, points) : base
    const seen = new Set(base.revisions.map((r) => r.indicator_id + r.date))
    const revisions = [...base.revisions, ...since.revisions.filter((r) => !seen.has(r.indicator_id + r.date))]
    const newReleases = since.newReleases
    const change_type: ChangeType = revisions.length && newReleases.length ? 'both' : revisions.length ? 'revision' : newReleases.length ? 'new_release' : 'none'
    return { change_type, revisions, newReleases }
  }, [loading, entry, points, lastEvidence])
  const newEvidence = useMemo(() => {
    if (loading) return []
    return entry.observation.evidence_snapshot.indicators.map((ev) => {
      const card = b.summary.indicators.find((c) => c.id === ev.id)
      if (!card) return { ...ev, data_validity: 'fetch_failed', compare: null }
      const pts = points[ev.id] ?? null
      const from = ev.compare?.end_date ?? ev.observation_date
      const last = pts && pts.length ? pts[pts.length - 1].date : null
      return evidenceFromCard(card, pts, entry.observation.period, from && last && last > from ? [from, last] : undefined)
    })
  }, [loading, entry, b.summary, points])

  const suggestedWhatChanged = useMemo(() => {
    if (!changes) return ''
    const parts: string[] = []
    for (const r of changes.newReleases) parts.push(`${r.indicator_id.toUpperCase()} 새 관측 ${r.from} → ${r.to}`)
    for (const r of changes.revisions) parts.push(`${r.indicator_id.toUpperCase()} ${r.date} 정정 ${formatValue(r.old_value, '', 3)} → ${formatValue(r.new_value, '', 3)}`)
    return parts.join('; ')
  }, [changes])

  const canSave = !!draft.decision_update && (draft.reason.trim() || draft.decision_update === 'hold') && !busy
  const save = async () => {
    if (!draft.decision_update || !changes) return
    setBusy(true)
    try {
      const next = appendReview(entry, {
        new_snapshot_id: b.summary.snapshot_id,
        new_decision_at: b.summary.decision_at,
        change_type: changes.change_type,
        what_changed: draft.what_changed.trim() || suggestedWhatChanged || CHANGE_TYPE_LABEL[changes.change_type],
        decision_update: draft.decision_update,
        market_outcome_note: draft.market_outcome_note.trim(),
        explanation_evidence_note: draft.explanation_evidence_note.trim(),
        reason: draft.reason.trim(),
        remaining_questions: draft.remaining_questions.trim(),
        blind_sentence: draft.blind_on && draft.blind_sentence.trim() ? draft.blind_sentence.trim() : undefined,
        revisions_detected: changes.revisions,
        new_evidence: newEvidence,
      })
      await putEntry(next)
      await meta.clear()
      nav(`/journal/${entry.id}`)
    } catch (e) {
      console.error(e)
      show('저장 실패 — 작성 내용은 초안으로 남아 있습니다', 'danger')
    } finally {
      setBusy(false)
    }
  }

  const hidden = draft.blind_on && !draft.revealed
  const left = (
    <>
      <Card>
        <SectionTitle hint={formatKst(entry.observation.decision_at)}>당시 근거</SectionTitle>
        <ObservationView obs={entry.observation} catalog={b.catalog} />
        <div className="mt-3">
          <ThoughtBlock title="당시 첫 생각">
            <p className="text-sm">“{entry.initial_thought.text || (entry.initial_thought.is_unsure ? '아직 모르겠어요' : '—')}”</p>
            {entry.hypotheses.explanation_a.text && <p className="mt-1 text-sm">설명 A: {entry.hypotheses.explanation_a.text}</p>}
            {entry.hypotheses.alternative_b.text && <p className="text-sm">대안 B: {entry.hypotheses.alternative_b.text}</p>}
            {entry.hypotheses.distinguishing_observation && <p className="text-sm">가를 관측: {entry.hypotheses.distinguishing_observation}</p>}
            {entry.hypotheses.missing_data && <p className="text-sm">부족한 자료: {entry.hypotheses.missing_data}</p>}
          </ThoughtBlock>
        </div>
      </Card>
      {entry.reviews.length > 0 && (
        <Card>
          <SectionTitle>이전 복기</SectionTitle>
          <ul className="flex flex-col gap-1 text-sm">
            {entry.reviews.map((r) => (
              <li key={r.id}>
                {formatKst(r.reviewed_at)} · {CHANGE_TYPE_LABEL[r.change_type]} · <strong>{DECISION_LABEL[r.decision_update]}</strong> — {r.reason || r.what_changed}
              </li>
            ))}
          </ul>
        </Card>
      )}
    </>
  )

  const right = (
    <>
      {draft.blind_on && (
        <Card>
          <SectionTitle hint={<SavedOnDevice savedAt={meta.savedAt} error={meta.error} />}>새 자료를 보기 전에</SectionTitle>
          <ThoughtBlock title="예상 한 문장">
            <TextArea
              label="새 자료가 나오면 무엇이 보일 거라 예상하나요? (한 문장)"
              value={draft.blind_sentence}
              disabled={draft.revealed}
              onChange={(t) => setDraft((d) => ({ ...d, blind_sentence: t }))}
              placeholder={lc?.review_assignment?.text ?? '예: 실질금리 쪽이 더 크게 움직였을 것이다'}
            />
          </ThoughtBlock>
          {!draft.revealed && (
            <div className="mt-2 flex flex-wrap gap-2">
              <Button kind="primary" onClick={() => setDraft((d) => ({ ...d, revealed: true }))}>
                새 자료 보기
              </Button>
              <Button kind="ghost" onClick={() => setDraft((d) => ({ ...d, blind_on: false, revealed: true }))}>
                예상 없이 바로 보기
              </Button>
            </div>
          )}
        </Card>
      )}
      {!hidden && (
        <Card>
          <SectionTitle hint={formatKst(b.summary.decision_at)}>새 근거</SectionTitle>
          {sameSnapshot && <p className="mb-2 text-sm text-muted">아직 기록 당시와 같은 스냅샷입니다. 새 발표 후 다시 복기해도 됩니다.</p>}
          {loading || !changes ? (
            <div className="h-20 animate-pulse rounded-xl bg-raised" />
          ) : (
            <div className="flex flex-col gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone={changes.change_type === 'revision' || changes.change_type === 'both' ? 'warn' : changes.change_type === 'none' ? 'neutral' : 'accent'}>{CHANGE_TYPE_LABEL[changes.change_type]}</Badge>
                <span className="text-xs text-muted">스냅샷 {b.summary.snapshot_id}</span>
              </div>
              {changes.revisions.length > 0 && (
                <div className="rounded-xl border border-warn/40 bg-warn-soft p-3 text-sm">
                  <div className="font-semibold">정정: 같은 관측일의 값이 바뀌었습니다</div>
                  <table className="num mt-1 w-full text-left text-sm">
                    <thead>
                      <tr className="text-xs text-muted">
                        <th className="font-normal">지표·관측일</th>
                        <th className="font-normal">당시 값</th>
                        <th className="font-normal">정정치</th>
                      </tr>
                    </thead>
                    <tbody>
                      {changes.revisions.map((r) => (
                        <tr key={r.indicator_id + r.date}>
                          <td>
                            {r.indicator_id.toUpperCase()} {r.date}
                          </td>
                          <td>{formatValue(r.old_value, '', 3)}</td>
                          <td className="font-semibold">{formatValue(r.new_value, '', 3)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  <p className="mt-1 text-xs">당시 기록의 값은 바꾸지 않고 그대로 보존됩니다.</p>
                </div>
              )}
              {changes.newReleases.length > 0 && (
                <div className="text-sm">
                  <div className="font-semibold">신규 발표</div>
                  <ul className="list-disc pl-5">
                    {changes.newReleases.map((r) => (
                      <li key={r.indicator_id}>
                        {r.indicator_id.toUpperCase()}: {r.from} 이후 {r.to}까지 새 관측
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              <div className="rounded-xl bg-raised p-3">
                <div className="mb-1 text-xs font-semibold text-muted">당시 마지막 관측일 → 최신 관측일 변화</div>
                <EvidenceList items={newEvidence} />
              </div>
              {entry.reviews.length > 0 && <p className="text-xs text-muted">신규 발표는 마지막 복기 이후 기준, 정정은 최초 기록의 당시 값 기준으로 비교합니다.</p>}
            </div>
          )}
        </Card>
      )}
      {!hidden && (
        <Card>
          <SectionTitle hint={!draft.blind_on ? <SavedOnDevice savedAt={meta.savedAt} error={meta.error} /> : undefined}>판단 업데이트</SectionTitle>
          <ThoughtBlock title="복기">
            <div className="flex flex-col gap-3">
              <TextArea label="무엇이 바뀌었나" value={draft.what_changed} onChange={(t) => setDraft((d) => ({ ...d, what_changed: t }))} placeholder={suggestedWhatChanged || '새 자료가 없다면 그대로 적어도 됩니다'} rows={1} />
              <TextArea
                label="시장은 실제로 어떻게 움직였나"
                value={draft.market_outcome_note}
                onChange={(t) => setDraft((d) => ({ ...d, market_outcome_note: t }))}
                placeholder="예: 10년물 금리는 이후 2주 동안 10bp 더 올랐다"
              />
              <TextArea
                label="내 설명은 근거를 얻었나 (시장 결과와 별개)"
                value={draft.explanation_evidence_note}
                onChange={(t) => setDraft((d) => ({ ...d, explanation_evidence_note: t }))}
                hint="가격이 예상대로 움직여도 원인 판단은 ‘보류’일 수 있습니다."
              />
              <div className="flex flex-col gap-1">
                <span className="text-sm font-semibold">판단</span>
                <Segmented
                  label="판단 업데이트"
                  value={draft.decision_update || ('' as DecisionUpdate)}
                  onChange={(v) => setDraft((d) => ({ ...d, decision_update: v }))}
                  options={(['keep', 'revise', 'retract', 'hold'] as DecisionUpdate[]).map((k) => ({ value: k, label: DECISION_LABEL[k] }))}
                />
              </div>
              <TextArea label={draft.decision_update === 'hold' ? '보류 이유 (선택)' : '이유 — 어떤 문장을 왜 유지·수정·철회하나'} value={draft.reason} onChange={(t) => setDraft((d) => ({ ...d, reason: t }))} />
              <TextArea label="남은 질문" value={draft.remaining_questions} onChange={(t) => setDraft((d) => ({ ...d, remaining_questions: t }))} rows={1} placeholder={lc?.review_assignment?.transfer_prompt} />
              <div className="flex flex-wrap items-center gap-2">
                <Button kind="primary" disabled={!canSave} onClick={save}>
                  {busy ? '저장 중…' : '복기 추가'}
                </Button>
                <span className="text-xs text-muted">{entry.reviews.length === 0 ? '첫 복기를 저장하면 첫 생각·가설은 원본으로 잠깁니다.' : '이전 기록은 그대로 두고 새 복기가 추가됩니다.'}</span>
              </div>
            </div>
          </ThoughtBlock>
        </Card>
      )}
    </>
  )

  return (
    <div className="flex flex-col gap-4">
      <PageTitle sub="당시 입력과 새 입력을 구분해 비교합니다">{entry.initial_thought.question_text}</PageTitle>
      <TwoPane left={left} right={right} />
      {toast}
    </div>
  )
}
