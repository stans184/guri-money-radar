// 복기 탭: 확인 시점이 도래한 질문 + 4주 전후 자기 점검(무채점, SPECSHEET §9.4)
import { useEffect, useMemo, useState } from 'react'
import { PageTitle } from '../components/Layout'
import { EntryListCard, ThoughtBlock } from '../components/JournalBlocks'
import { Button, Card, Confirm, Details, Empty, LinkButton, SectionTitle, TextArea, TextInput, useToast } from '../components/ui'
import { deleteSelfCheck, listSelfChecks, putSelfCheck } from '../lib/db'
import { formatKst, todayKst } from '../lib/format'
import { useDraft } from '../lib/hooks'
import { isReviewDue, uid, type SelfCheck } from '../lib/journal'
import { useApp } from '../lib/store'
import { useEntries } from '../lib/useJournal'

const QUESTIONS: { key: keyof SelfCheck['answers']; text: string }[] = [
  { key: 'measurement', text: '숫자가 무엇을 측정하고, 어떤 단위와 기간으로 비교됐는지 설명했는가?' },
  { key: 'facts_vs_inference', text: '확인한 사실, 추정한 원인, 아직 모르는 부분을 구분했는가?' },
  { key: 'alternatives', text: '내 설명과 다른 설명을 하나씩 세우고, 둘을 가를 자료를 골랐는가?' },
  { key: 'revision', text: '새로운 근거를 접한 뒤 어떤 문장을 왜 고쳤는지 설명했는가?' },
]

export default function ReviewPage() {
  const { entries, error } = useEntries()
  const summary = useApp().bundle?.summary ?? null
  const today = todayKst()
  const rows = useMemo(() => (entries ?? []).map((e) => ({ e, due: isReviewDue(e, summary, today) })), [entries, summary, today])
  const due = rows.filter((r) => r.due.due)
  const others = rows.filter((r) => !r.due.due)

  return (
    <div className="flex flex-col gap-4">
      <PageTitle sub="당시 기록과 새 증거를 비교해 판단을 유지·수정·철회·보류로 추가합니다">복기</PageTitle>
      {error && <p className="text-sm text-danger">이 기기의 기록을 읽지 못했습니다: {error}</p>}
      <Card>
        <SectionTitle hint={entries ? `${due.length}건` : undefined}>확인 시점이 된 질문</SectionTitle>
        {entries === null ? (
          <div className="h-20 animate-pulse rounded-xl bg-raised" />
        ) : due.length === 0 ? (
          <Empty>지금 복기할 기록이 없습니다. 기록에서 ‘다시 볼 날짜’나 ‘다음 발표 후’를 정해 두면 여기에 나타납니다.</Empty>
        ) : (
          <ul className="flex flex-col gap-3">
            {due.map(({ e, due: d }) => (
              <li key={e.id} className="flex flex-col gap-2">
                <EntryListCard entry={e} due={d.why} />
                <LinkButton to={`/review/${e.id}`} kind="primary" className="self-start">
                  이 기록 복기하기
                </LinkButton>
              </li>
            ))}
          </ul>
        )}
        {others.length > 0 && (
          <div className="mt-3">
            <Details summary={`다른 기록도 지금 복기할 수 있습니다 (${others.length}건)`}>
              <ul className="flex flex-col gap-2">
                {others.map(({ e }) => (
                  <li key={e.id}>
                    <EntryListCard entry={e} />
                  </li>
                ))}
              </ul>
            </Details>
          </div>
        )}
      </Card>
      <SelfCheckSection />
      <Card>
        <SectionTitle>직접 실험 (연구 영역)</SectionTitle>
        <p className="text-sm text-muted">과거 날짜 이후를 가리고 다시 해석해 보는 복습 모드와, 조건별 분포를 직접 비교하는 실험실입니다. 매매 신호가 아닙니다.</p>
        <div className="mt-2">
          <LinkButton to="/lab">실험실 열기</LinkButton>
        </div>
      </Card>
    </div>
  )
}

interface SelfCheckDraft {
  label: string
  case_text: string
  answers: SelfCheck['answers']
}

const emptyCheck = (): SelfCheckDraft => ({ label: '', case_text: '', answers: { measurement: '', facts_vs_inference: '', alternatives: '', revision: '' } })

function SelfCheckSection() {
  const [checks, setChecks] = useState<SelfCheck[] | null>(null)
  const [writing, setWriting] = useState(false)
  const [draft, setDraft, meta] = useDraft<SelfCheckDraft>('selfcheck:new', emptyCheck())
  const [toast, show] = useToast()
  const [compare, setCompare] = useState<[string, string] | null>(null)
  const [toDelete, setToDelete] = useState<SelfCheck | null>(null)
  const reload = () => listSelfChecks().then((xs) => setChecks([...xs].sort((a, b) => a.created_at.localeCompare(b.created_at))))
  useEffect(() => {
    void reload().catch(() => setChecks([]))
  }, [])
  useEffect(() => {
    if (checks && checks.length >= 2 && !compare) setCompare([checks[0].id, checks[checks.length - 1].id])
  }, [checks, compare])

  const save = async () => {
    try {
      const sc: SelfCheck = { id: uid('selfcheck'), label: draft.label.trim() || (checks?.length ? '4주 뒤' : '첫 사용'), case_text: draft.case_text.trim(), created_at: new Date().toISOString(), answers: draft.answers }
      await putSelfCheck(sc)
      await meta.clear()
      setDraft(emptyCheck())
      setWriting(false)
      await reload()
      show('이 기기에 저장했습니다')
    } catch {
      show('저장 실패 — 작성 내용은 초안으로 남아 있습니다', 'danger')
    }
  }
  const a = checks?.find((c) => c.id === compare?.[0])
  const b = checks?.find((c) => c.id === compare?.[1])

  return (
    <Card>
      <SectionTitle hint="점수·순위 없음">4주 전후 자기 점검</SectionTitle>
      <p className="text-sm text-muted">
        처음 쓸 때와 4주 뒤, 난이도가 비슷한 <strong>처음 보는 사례</strong>를 하나씩 골라(이후 가격과 해설은 가려 둔 채) 아래 네 질문에 답하고 본인의 전후 기록을 직접 비교합니다. 실험실의 ‘가린 채 다시 보기’로 사례를 고를 수 있습니다.
      </p>
      {checks && checks.length > 0 && (
        <ul className="mt-3 flex flex-col gap-1 text-sm">
          {checks.map((c) => (
            <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line p-2">
              <span>
                <strong>{c.label}</strong> · {formatKst(c.created_at)} {c.case_text && <span className="text-muted">— {c.case_text}</span>}
              </span>
              <Button kind="ghost" onClick={() => setToDelete(c)}>
                삭제
              </Button>
            </li>
          ))}
        </ul>
      )}
      {a && b && a.id !== b.id && (
        <div className="mt-3">
          <div className="mb-2 flex flex-wrap gap-2 text-sm">
            <label className="flex items-center gap-1">
              이전
              <select className="tap rounded-lg border border-line bg-surface px-2" value={compare![0]} onChange={(e) => setCompare([e.target.value, compare![1]])}>
                {checks!.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label} ({c.created_at.slice(0, 10)})
                  </option>
                ))}
              </select>
            </label>
            <label className="flex items-center gap-1">
              이후
              <select className="tap rounded-lg border border-line bg-surface px-2" value={compare![1]} onChange={(e) => setCompare([compare![0], e.target.value])}>
                {checks!.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label} ({c.created_at.slice(0, 10)})
                  </option>
                ))}
              </select>
            </label>
          </div>
          <ol className="@container flex flex-col gap-3">
            {QUESTIONS.map((q, i) => (
              <li key={q.key}>
                <div className="text-sm font-semibold">
                  {i + 1}. {q.text}
                </div>
                <div className="mt-1 grid gap-2 @min-[560px]:grid-cols-2">
                  <ThoughtBlock title={a.label}>
                    <p className="whitespace-pre-wrap text-sm">{a.answers[q.key] || '—'}</p>
                  </ThoughtBlock>
                  <ThoughtBlock title={b.label}>
                    <p className="whitespace-pre-wrap text-sm">{b.answers[q.key] || '—'}</p>
                  </ThoughtBlock>
                </div>
              </li>
            ))}
          </ol>
          <p className="mt-2 text-xs text-muted">반복해서 막히는 질문이 있다면 그 부분이 다음에 보강할 지점입니다.</p>
        </div>
      )}
      {writing ? (
        <div className="mt-3 flex flex-col gap-3">
          <TextInput label="이름" value={draft.label} onChange={(t) => setDraft((d) => ({ ...d, label: t }))} placeholder={checks?.length ? '4주 뒤' : '첫 사용'} />
          <TextArea label="고른 사례 (처음 보는 사례)" value={draft.case_text} onChange={(t) => setDraft((d) => ({ ...d, case_text: t }))} rows={1} placeholder="예: 2019년 8월 장단기 금리차 역전" />
          {QUESTIONS.map((q, i) => (
            <TextArea key={q.key} label={`${i + 1}. ${q.text}`} value={draft.answers[q.key]} onChange={(t) => setDraft((d) => ({ ...d, answers: { ...d.answers, [q.key]: t } }))} />
          ))}
          <div className="flex flex-wrap gap-2">
            <Button kind="primary" onClick={save}>
              점검 저장
            </Button>
            <Button kind="ghost" onClick={() => setWriting(false)}>
              닫기 (초안 유지)
            </Button>
          </div>
        </div>
      ) : (
        <div className="mt-3">
          <Button onClick={() => setWriting(true)}>{checks?.length ? '새 점검 쓰기' : '첫 점검 쓰기'}</Button>
        </div>
      )}
      <Confirm
        open={!!toDelete}
        danger
        title="이 점검을 삭제할까요?"
        body="이 기기에서 지워지며 되돌릴 수 없습니다."
        confirmLabel="삭제"
        onCancel={() => setToDelete(null)}
        onConfirm={async () => {
          if (toDelete) await deleteSelfCheck(toDelete.id).catch(() => undefined)
          setToDelete(null)
          setCompare(null)
          await reload()
        }}
      />
      {toast}
    </Card>
  )
}
