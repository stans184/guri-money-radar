import { useParams, useSearchParams } from 'react-router'
import { DataGate } from '../components/Layout'
import { useApp } from '../lib/store'
import CaseA from './CaseA'
import CaseB from './CaseB'

export default function CasePage() {
  return (
    <DataGate>
      <CaseRouter />
    </DataGate>
  )
}

function CaseRouter() {
  const { caseId = '' } = useParams()
  const [sp] = useSearchParams()
  const b = useApp().bundle!
  const lc = b.cases.cases.find((c) => c.id === caseId)
  if (!lc) return <p className="text-muted">알 수 없는 사례입니다.</p>
  const questionId = sp.get('q') ?? lc.id
  const props = { lc, summary: b.summary, decisionAt: b.summary.decision_at, questionId, initialPeriod: sp.get('p') ?? undefined }
  return lc.id === 'case_b_semis_exports' ? <CaseB {...props} /> : <CaseA {...props} />
}
