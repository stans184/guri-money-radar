// 일지 상세: 관찰(🔒 불변) / 첫 생각·가설(✎, 첫 복기 전까지만 수정) / 복기 타임라인(Append)
import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'
import { PageTitle } from '../components/Layout'
import { EvidenceList, HypothesesEditor, ObservationView, ThoughtBlock } from '../components/JournalBlocks'
import { SavedOnDevice } from '../components/Notices'
import { ShareButton } from '../components/Share'
import { Badge, Button, Card, Confirm, Details, LinkButton, SectionTitle, TextArea, useToast } from '../components/ui'
import { deleteEntry, putEntry } from '../lib/db'
import { formatKst, formatValue, todayKst } from '../lib/format'
import { useDraft } from '../lib/hooks'
import { CHANGE_TYPE_LABEL, DECISION_LABEL, isLocked, isReviewDue, updateBeforeReview, type Hypotheses, type JournalEntry, type Review } from '../lib/journal'
import { useApp } from '../lib/store'
import { useEntry } from '../lib/useJournal'

const MARK_LABEL: Record<string, string> = { support: '근거 있음', weaken: '약해짐', unknown: '미확인' }

export default function EntryPage() {
  const { entryId = '' } = useParams()
  const { entry, setEntry, error } = useEntry(entryId)
  if (error) return <p className="text-danger">기록을 읽지 못했습니다: {error}</p>
  if (entry === undefined) return <div className="h-40 animate-pulse rounded-[var(--radius-card)] bg-raised" />
  if (entry === null)
    return (
      <Card>
        <p>이 기기에서 해당 기록을 찾을 수 없습니다. 다른 기기에서 쓴 기록이라면 그 기기에서 백업 파일을 만들어 가져오세요.</p>
        <div className="mt-3">
          <LinkButton to="/journal">내 기록으로</LinkButton>
        </div>
      </Card>
    )
  return <EntryView entry={entry} onChange={setEntry} />
}

function EntryView({ entry, onChange }: { entry: JournalEntry; onChange: (e: JournalEntry) => void }) {
  const b = useApp().bundle
  const nav = useNavigate()
  const [sp, setSp] = useSearchParams()
  const [toast, show] = useToast()
  const [confirmDelete, setConfirmDelete] = useState(false)
  const locked = isLocked(entry)
  const lc = entry.case_id ? b?.cases.cases.find((c) => c.id === entry.case_id) : undefined
  const due = isReviewDue(entry, b?.summary ?? null, todayKst())
  const justSaved = sp.get('saved') === '1'

  useEffect(() => {
    if (!justSaved) return
    const t = window.setTimeout(() => setSp({}, { replace: true }), 8000)
    return () => window.clearTimeout(t)
  }, [justSaved, setSp])

  return (
    <div className="flex flex-col gap-4">
      {justSaved && (
        <div role="status" className="rounded-[var(--radius-card)] border border-ok/40 bg-raised p-3 text-sm">
          <strong className="text-ok">이 기기에 저장했습니다.</strong> 다른 기기·브라우저와 자동으로 동기화되지 않습니다. 필요하면 <Link to="/settings">설정에서 백업</Link>하세요.
        </div>
      )}
      <PageTitle sub={`${formatKst(entry.created_at)} 작성${lc ? ` · ${lc.short_title}` : ''}`}>{entry.initial_thought.question_text}</PageTitle>
      <div className="flex flex-wrap items-center gap-2">
        {due.due && <Badge tone="warn">복기 대기: {due.why}</Badge>}
        {entry.hypotheses.judgement === 'hold' && <Badge tone="warn">판단 보류</Badge>}
        {locked && <Badge tone="accent">첫 복기 이후 원본 잠금</Badge>}
      </div>

      <Card>
        <SectionTitle>당시 근거</SectionTitle>
        <ObservationView obs={entry.observation} catalog={b?.catalog} />
      </Card>

      {locked ? <LockedThought entry={entry} /> : <EditableThought entry={entry} onSaved={(e) => (onChange(e), show('수정 내용을 이 기기에 저장했습니다'))} onError={() => show('저장 실패 — 수정 내용은 초안으로 남아 있습니다', 'danger')} />}

      {entry.extra && Object.keys(entry.extra).length > 0 && lc?.competing_explanations && (
        <Card>
          <SectionTitle>경쟁 설명별 근거 상태 (당시 기록)</SectionTitle>
          <ThoughtBlock title="내 판단">
            <ul className="flex flex-col gap-1 text-sm">
              {lc.competing_explanations.map((c) => (
                <li key={c.id} className="flex flex-wrap justify-between gap-2">
                  <span>{c.explanation}</span>
                  <Badge>{MARK_LABEL[entry.extra?.[`mark_${c.id}`] ?? 'unknown']}</Badge>
                </li>
              ))}
            </ul>
            {entry.extra.conclusion && <p className="mt-2 text-sm font-semibold">결론: {entry.extra.conclusion}</p>}
          </ThoughtBlock>
        </Card>
      )}

      <Card>
        <SectionTitle hint={entry.reviews.length ? `${entry.reviews.length}회` : undefined}>복기 기록</SectionTitle>
        {entry.reviews.length === 0 ? (
          <p className="text-sm text-muted">아직 복기하지 않았습니다. 새 자료가 나오면 당시 기록과 나란히 비교해 판단을 유지·수정·철회·보류로 추가합니다.</p>
        ) : (
          <ol className="flex flex-col gap-3">
            {entry.reviews.map((r, i) => (
              <ReviewItem key={r.id} r={r} index={i + 1} />
            ))}
          </ol>
        )}
        <div className="mt-3">
          <LinkButton to={`/review/${entry.id}`} kind={due.due ? 'primary' : 'secondary'}>
            {entry.reviews.length ? '다시 복기하기' : '복기하기'}
          </LinkButton>
        </div>
      </Card>

      <Card>
        <SectionTitle>공유와 관리</SectionTitle>
        {entry.initial_thought.question_id ? (
          <div className="flex flex-col gap-1">
            <ShareButton questionId={entry.initial_thought.question_id} snapshotId={entry.observation.snapshot_id} period={entry.observation.period} />
            <span className="text-xs text-muted">링크에는 공개 질문·기준 스냅샷·기간만 담기고, 이 기록의 메모는 담기지 않습니다.</span>
          </div>
        ) : (
          <p className="text-sm text-muted">직접 쓴 질문은 공개 질문 ID가 없어 링크로 공유하지 않습니다.</p>
        )}
        <div className="mt-3">
          <Button kind="danger" onClick={() => setConfirmDelete(true)}>
            이 기록 삭제
          </Button>
        </div>
      </Card>

      <Confirm
        open={confirmDelete}
        danger
        title="이 기록을 삭제할까요?"
        body="이 기기에서 관찰·첫 생각·가설·복기 기록이 모두 지워지며 되돌릴 수 없습니다. 백업 파일에 들어 있다면 가져오기로 다시 복원할 수 있습니다."
        confirmLabel="삭제"
        onCancel={() => setConfirmDelete(false)}
        onConfirm={async () => {
          try {
            await deleteEntry(entry.id)
            nav('/journal', { replace: true })
          } catch {
            setConfirmDelete(false)
            show('삭제하지 못했습니다', 'danger')
          }
        }}
      />
      {toast}
    </div>
  )
}

function InitialThoughtView({ entry }: { entry: JournalEntry }) {
  const it = entry.initial_thought
  return (
    <div className="flex flex-col gap-1 text-sm">
      {it.custom_question && <div className="text-xs text-muted">내 질문: {it.custom_question}</div>}
      <p className="text-base">“{it.text || (it.is_unsure ? '아직 모르겠어요' : '—')}”</p>
      {it.open_questions.length > 0 && <p className="text-muted">필요한 자료: {it.open_questions.join(' · ')}</p>}
      <p className="text-xs text-muted">{formatKst(it.written_at)} 작성{it.is_unsure ? ' · 모르겠다로 시작' : ''}</p>
    </div>
  )
}

function HypothesesView({ h }: { h: Hypotheses }) {
  const rows: [string, string][] = [
    ['설명 A', [h.explanation_a.text, h.explanation_a.evidence && `근거: ${h.explanation_a.evidence}`].filter(Boolean).join(' — ')],
    ['대안 설명 B', [h.alternative_b.text, h.alternative_b.evidence && `근거: ${h.alternative_b.evidence}`].filter(Boolean).join(' — ')],
    ['가를 관측', h.distinguishing_observation],
    ['부족한 자료', h.missing_data],
  ]
  const trig = h.review_trigger
  return (
    <dl className="grid gap-1 text-sm">
      {rows.map(([k, v]) => (
        <div key={k} className="flex flex-col">
          <dt className="text-xs font-semibold text-muted">{k}</dt>
          <dd>{v || <span className="text-muted">비어 있음</span>}</dd>
        </div>
      ))}
      <div className="flex flex-col">
        <dt className="text-xs font-semibold text-muted">판단 상태 · 다시 볼 시점</dt>
        <dd>
          {h.judgement === 'hold' ? '판단 보류' : '검토 중'} · {trig.type === 'date' ? `${trig.date}` : trig.type === 'release' ? `${trig.indicator_id?.toUpperCase()} 다음 발표 후` : '정하지 않음'}
        </dd>
      </div>
    </dl>
  )
}

function LockedThought({ entry }: { entry: JournalEntry }) {
  return (
    <Card>
      <SectionTitle hint="원본 보존 · 수정 불가">첫 생각과 가설</SectionTitle>
      <div className="flex flex-col gap-3">
        <ThoughtBlock title="첫 생각">
          <InitialThoughtView entry={entry} />
        </ThoughtBlock>
        <ThoughtBlock title="검토할 가설 (첫 복기 시점 상태)">
          <HypothesesView h={entry.hypotheses} />
        </ThoughtBlock>
      </div>
    </Card>
  )
}

interface EditDraft {
  text: string
  open_questions: string
  hypotheses: Hypotheses
}

function EditableThought({ entry, onSaved, onError }: { entry: JournalEntry; onSaved: (e: JournalEntry) => void; onError: () => void }) {
  const b = useApp().bundle
  const initial: EditDraft = { text: entry.initial_thought.text, open_questions: entry.initial_thought.open_questions.join(' · '), hypotheses: entry.hypotheses }
  const [draft, setDraft, meta] = useDraft<EditDraft>(`edit:${entry.id}`, initial)
  const [busy, setBusy] = useState(false)
  const dirty = draft.text !== initial.text || draft.open_questions !== initial.open_questions || JSON.stringify(draft.hypotheses) !== JSON.stringify(initial.hypotheses)
  const save = async () => {
    setBusy(true)
    try {
      const next = updateBeforeReview(entry, {
        initial_thought: { text: draft.text.trim(), open_questions: draft.open_questions.trim() ? [draft.open_questions.trim()] : [] },
        hypotheses: draft.hypotheses,
      })
      await putEntry(next)
      await meta.clear()
      onSaved(next)
    } catch (e) {
      console.error(e)
      onError()
    } finally {
      setBusy(false)
    }
  }
  return (
    <Card>
      <SectionTitle hint={<SavedOnDevice savedAt={meta.savedAt} error={meta.error} />}>첫 생각과 가설</SectionTitle>
      <p className="mb-3 text-xs text-muted">첫 복기 전까지는 고쳐 쓸 수 있습니다. 첫 복기를 저장하면 이 내용은 원본으로 잠깁니다.</p>
      <div className="flex flex-col gap-3">
        <ThoughtBlock title="첫 생각">
          <div className="flex flex-col gap-2">
            <TextArea label="첫 생각" value={draft.text} onChange={(t) => setDraft((d) => ({ ...d, text: t }))} />
            <TextArea label="필요한 자료" value={draft.open_questions} onChange={(t) => setDraft((d) => ({ ...d, open_questions: t }))} rows={1} />
            <p className="text-xs text-muted">{formatKst(entry.initial_thought.written_at)} 처음 작성</p>
          </div>
        </ThoughtBlock>
        {b && (
          <ThoughtBlock title="검토할 가설">
            <HypothesesEditor value={draft.hypotheses} onChange={(h) => setDraft((d) => ({ ...d, hypotheses: h }))} catalog={b.catalog} />
          </ThoughtBlock>
        )}
        <div className="flex flex-wrap gap-2">
          <Button kind="primary" disabled={!dirty || busy} onClick={save}>
            {busy ? '저장 중…' : '수정 저장'}
          </Button>
          {dirty && (
            <Button kind="ghost" onClick={() => setDraft(initial)}>
              되돌리기
            </Button>
          )}
        </div>
      </div>
    </Card>
  )
}

function ReviewItem({ r, index }: { r: Review; index: number }) {
  return (
    <li className="rounded-xl bg-raised p-3">
      <div className="mb-2 flex flex-wrap items-center gap-2 text-xs text-muted">
        <span className="font-bold text-ink">복기 {index}</span>
        <span>{formatKst(r.reviewed_at)}</span>
        <Badge tone={r.change_type === 'revision' || r.change_type === 'both' ? 'warn' : 'neutral'}>{CHANGE_TYPE_LABEL[r.change_type]}</Badge>
        <Badge tone="accent">판단 {DECISION_LABEL[r.decision_update]}</Badge>
      </div>
      {r.blind_sentence && (
        <ThoughtBlock title="새 자료를 보기 전 문장">
          <p className="text-sm">“{r.blind_sentence}”</p>
        </ThoughtBlock>
      )}
      {r.revisions_detected.length > 0 && (
        <div className="mt-2 rounded-xl border border-warn/40 bg-warn-soft p-2 text-sm">
          <div className="font-semibold">정정된 값 (당시 값 → 정정치)</div>
          <ul className="num mt-1">
            {r.revisions_detected.map((x) => (
              <li key={x.indicator_id + x.date}>
                {x.indicator_id.toUpperCase()} {x.date}: {formatValue(x.old_value, '', 3)} → {formatValue(x.new_value, '', 3)}
              </li>
            ))}
          </ul>
        </div>
      )}
      {r.new_evidence.length > 0 && (
        <Details summary={`새 근거 (스냅샷 ${r.new_snapshot_id})`}>
          <EvidenceList items={r.new_evidence} />
        </Details>
      )}
      <dl className="mt-2 grid gap-1 text-sm">
        {(
          [
            ['무엇이 바뀌었나', r.what_changed],
            ['시장은 실제로 어떻게 움직였나', r.market_outcome_note],
            ['내 설명은 근거를 얻었나', r.explanation_evidence_note],
            ['판단 이유', r.reason],
            ['남은 질문', r.remaining_questions],
          ] as [string, string][]
        )
          .filter(([, v]) => v)
          .map(([k, v]) => (
            <div key={k}>
              <dt className="text-xs font-semibold text-muted">{k}</dt>
              <dd>{v}</dd>
            </div>
          ))}
      </dl>
    </li>
  )
}
