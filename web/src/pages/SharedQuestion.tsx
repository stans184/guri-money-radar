// 공개 질문 링크로 열기: 해당 스냅샷이 보관 중이면 동일 시점으로, 만료면 사유 + 최신 자료 버튼 (AC-17)
import { useEffect, useState } from 'react'
import { Link, useLocation, useParams, useSearchParams } from 'react-router'
import { DataGate } from '../components/Layout'
import { Badge, Button, Card } from '../components/ui'
import { getSnapshotSummary } from '../lib/data'
import { parseShareParams } from '../lib/share'
import { useApp } from '../lib/store'
import { formatKst } from '../lib/format'
import type { Summary } from '../lib/types'
import CaseA from './CaseA'
import CaseB from './CaseB'
import { Indicator } from './IndicatorPage'

export default function SharedQuestionPage() {
  const location = useLocation()
  return (
    <DataGate>
      <Shared key={location.pathname + location.search} />
    </DataGate>
  )
}

function Shared() {
  const { questionId } = useParams()
  const [sp] = useSearchParams()
  const b = useApp().bundle!
  const params = parseShareParams(questionId, sp)
  const [summary, setSummary] = useState<Summary | null | 'loading'>('loading')
  const [useLatest, setUseLatest] = useState(false)

  useEffect(() => {
    if (!params) return
    let alive = true
    setSummary('loading')
    getSnapshotSummary(params.snapshotId, b).then((s) => alive && setSummary(s))
    return () => {
      alive = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params?.snapshotId, b.summary.snapshot_id])

  if (!params) return <p className="text-muted">올바르지 않은 질문 링크입니다.</p>
  const lc = b.cases.cases.find((c) => c.id === params.questionId) ?? b.cases.cases.find((c) => c.id === b.cases.indicator_questions.find((q) => q.id === params.questionId)?.case_id)
  const iq = b.cases.indicator_questions.find((q) => q.id === params.questionId)
  if (!lc && !iq) return <p className="text-muted">알 수 없는 질문입니다.</p>
  if (summary === 'loading') return <p className="p-6 text-center text-muted">공유된 기준 시점 자료를 찾는 중…</p>

  const expired = summary === null
  if (expired && !useLatest) {
    return (
      <Card>
        <Badge tone="warn">당시 자료를 열 수 없음</Badge>
        <p className="mt-2 text-sm">
          링크의 기준 스냅샷(<span className="num">{params.snapshotId}</span>)은 공개 보관 기간이 지났거나 이 기기에서 찾을 수 없습니다. 당시 수치를 최신 값으로 대신 보여주지 않습니다.
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button kind="primary" onClick={() => setUseLatest(true)}>
            최신 자료로 같은 질문 열기
          </Button>
          <Link to="/" className="tap inline-flex items-center rounded-xl bg-fill px-4 font-semibold text-accent no-underline">
            오늘 탭으로
          </Link>
        </div>
      </Card>
    )
  }
  const s = expired ? b.summary : (summary as Summary)
  const notice = (
    <div className="rounded-[var(--radius-card)] border border-accent/40 bg-accent-soft p-3 text-sm">
      <span className="font-semibold">공유된 질문</span> — 기준 시각 {formatKst(s.decision_at)}
      {s.snapshot_id !== b.summary.snapshot_id ? ' (과거 스냅샷과 동일 시점으로 재현)' : ' (최신 스냅샷)'}
      {expired && ' · 당시 자료 만료로 최신 자료 표시'}. 링크에는 질문과 기준 시점만 담깁니다.
    </div>
  )
  if (lc) {
    const props = { lc, summary: s, decisionAt: s.decision_at, questionId: params.questionId, initialPeriod: params.period, sharedNotice: notice }
    return lc.id === 'case_b_semis_exports' ? <CaseB {...props} /> : <CaseA {...props} />
  }
  return (
    <div className="flex flex-col gap-4">
      {notice}
      <Indicator indicatorId={iq!.indicator_id} summary={s} questionId={params.questionId} />
    </div>
  )
}
