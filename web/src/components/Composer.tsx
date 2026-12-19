// 첫 생각 → (단계적 공개) → 가설 → 저장. 초안은 입력 즉시 IndexedDB 에 보존 (폴드 펼치기·접기·재시작 복구).
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router'
import { emptyHypotheses, newEntry, type Hypotheses, type JournalEntry, type Observation, type ReviewTrigger } from '../lib/journal'
import { putEntry, requestPersistence } from '../lib/db'
import { holdDataSwitch } from '../lib/store'
import { useDraft } from '../lib/hooks'
import type { Catalog } from '../lib/types'
import { HypothesesEditor, ThoughtBlock } from './JournalBlocks'
import { SavedOnDevice, useStorageNotice } from './Notices'
import { Button, Card, SectionTitle, TextArea, useToast } from './ui'

export interface ComposerDraft {
  text: string
  is_unsure: boolean
  open_questions: string
  custom_question: string
  revealed: boolean
  hypotheses: Hypotheses
  extra: Record<string, string>
}

export function emptyDraft(trigger?: ReviewTrigger): ComposerDraft {
  return { text: '', is_unsure: false, open_questions: '', custom_question: '', revealed: false, hypotheses: emptyHypotheses(trigger), extra: {} }
}

export function useComposerDraft(key: string, trigger?: ReviewTrigger) {
  const r = useDraft<ComposerDraft>(key, emptyDraft(trigger))
  // 작성 화면이 열려 있는 동안 공개 자료 자동 전환 보류 (배너로 선택)
  useEffect(() => holdDataSwitch(), [])
  return r
}

export function FirstThought({
  draft,
  setDraft,
  prompt,
  unsureLabel,
  questionText,
  allowCustomQuestion,
  savedAt,
  error,
}: {
  draft: ComposerDraft
  setDraft: (f: (d: ComposerDraft) => ComposerDraft) => void
  prompt: string
  unsureLabel: string
  questionText?: string
  allowCustomQuestion?: boolean
  savedAt: string | null
  error: string | null
}) {
  return (
    <Card>
      <SectionTitle hint={<SavedOnDevice savedAt={savedAt} error={error} />}>첫 생각</SectionTitle>
      <ThoughtBlock title="첫 생각" meta={draft.is_unsure ? <span className="ml-1 rounded-full bg-surface px-2">모르겠다로 시작</span> : null}>
        <div className="flex flex-col gap-3">
          {allowCustomQuestion && (
            <TextArea label="내 질문" value={draft.custom_question} onChange={(t) => setDraft((d) => ({ ...d, custom_question: t }))} placeholder={questionText || '예: 실질금리도 올랐을까?'} rows={1} />
          )}
          <TextArea label={prompt} value={draft.text} onChange={(t) => setDraft((d) => ({ ...d, text: t }))} placeholder="한 줄이면 충분합니다" />
          <TextArea label="필요한 자료 (모르겠다면 무엇이 필요한지)" value={draft.open_questions} onChange={(t) => setDraft((d) => ({ ...d, open_questions: t }))} rows={1} />
          {!draft.revealed && (
            <div className="flex flex-wrap gap-2">
              <Button kind="primary" disabled={!draft.text.trim() && !draft.open_questions.trim()} onClick={() => setDraft((d) => ({ ...d, revealed: true }))}>
                첫 생각 남기고 다음 자료 보기
              </Button>
              <Button onClick={() => setDraft((d) => ({ ...d, is_unsure: true, revealed: true }))}>{unsureLabel}</Button>
            </div>
          )}
        </div>
      </ThoughtBlock>
    </Card>
  )
}

export function HypothesesCard({
  draft,
  setDraft,
  catalog,
  suggestions,
  reviewDefault,
}: {
  draft: ComposerDraft
  setDraft: (f: (d: ComposerDraft) => ComposerDraft) => void
  catalog: Catalog
  suggestions?: { alternatives?: string[]; distinguishing?: string[] }
  reviewDefault?: ReviewTrigger
}) {
  return (
    <Card>
      <SectionTitle hint="선택 — 주말 10분에 이어 써도 됩니다">검토할 가설</SectionTitle>
      <ThoughtBlock title="가설과 다음 관측">
        <HypothesesEditor value={draft.hypotheses} onChange={(h) => setDraft((d) => ({ ...d, hypotheses: h }))} catalog={catalog} suggestions={suggestions} reviewDefault={reviewDefault} />
      </ThoughtBlock>
    </Card>
  )
}

/** 저장: 트랜잭션 완료 후에만 성공 표시, 실패 시 초안 유지 */
export function SaveBar({
  draft,
  clear,
  build,
  disabled,
}: {
  draft: ComposerDraft
  clear: () => Promise<void>
  build: () => { observation: Observation; kind: JournalEntry['kind']; caseId: string | null; questionId: string | null; questionText: string }
  disabled?: boolean
}) {
  const nav = useNavigate()
  const [toast, show] = useToast()
  const [busy, setBusy] = useState(false)
  const { needAck, dialog } = useStorageNotice()
  const canSave = !!(draft.text.trim() || draft.open_questions.trim() || draft.is_unsure)
  const save = async () => {
    if (!(await needAck())) return
    setBusy(true)
    try {
      const b = build()
      const entry = newEntry({
        kind: b.kind,
        caseId: b.caseId,
        observation: b.observation,
        initial: {
          question_id: b.questionId,
          custom_question: draft.custom_question.trim() || null,
          question_text: draft.custom_question.trim() || b.questionText,
          text: draft.text.trim(),
          is_unsure: draft.is_unsure,
          open_questions: draft.open_questions.trim() ? [draft.open_questions.trim()] : [],
        },
        hypotheses: draft.hypotheses,
        extra: draft.extra,
      })
      await putEntry(entry)
      void requestPersistence()
      await clear()
      show('이 기기에 저장했습니다')
      nav(`/journal/${entry.id}?saved=1`)
    } catch (e) {
      show('저장 실패 — 작성 내용은 초안으로 남아 있습니다', 'danger')
      console.error(e)
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <Button kind="primary" disabled={!canSave || busy || disabled} onClick={save}>
          {busy ? '저장 중…' : '일지에 저장'}
        </Button>
        <span className="text-xs text-muted">한 줄만으로도 저장할 수 있습니다. 개인 메모는 이 기기에만 저장됩니다.</span>
      </div>
      {dialog}
      {toast}
    </>
  )
}
