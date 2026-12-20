import { lazy, Suspense } from 'react'
import { Navigate, Route, Routes, useParams } from 'react-router'
import { AppShell } from './components/Layout'
import TodayPage from './pages/Today'

const ExplorePage = lazy(() => import('./pages/Explore'))
const IndicatorPage = lazy(() => import('./pages/IndicatorPage'))
const LearnPage = lazy(() => import('./pages/LearnPage'))
const CasePage = lazy(() => import('./pages/CasePage'))
const SharedQuestionPage = lazy(() => import('./pages/SharedQuestion'))
const SettingsPage = lazy(() => import('./pages/SettingsPage'))
const LabPage = lazy(() => import('./pages/LabPage'))

/** 이전 버전의 메모 주소는 해당 지표 화면으로 */
function NoteRedirect() {
  const { indicatorId = '' } = useParams()
  return <Navigate to={`/explore/${indicatorId}`} replace />
}

export default function App() {
  return (
    <AppShell>
      <Suspense fallback={<div className="p-8 text-center text-muted">불러오는 중…</div>}>
        <Routes>
          <Route path="/" element={<TodayPage />} />
          <Route path="/explore" element={<ExplorePage />} />
          <Route path="/explore/:indicatorId" element={<IndicatorPage />} />
          <Route path="/learn" element={<LearnPage />} />
          <Route path="/case/:caseId" element={<CasePage />} />
          <Route path="/q/:questionId" element={<SharedQuestionPage />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="/lab" element={<LabPage />} />
          {/* 이전 버전의 기록 화면 주소 */}
          <Route path="/note/:indicatorId" element={<NoteRedirect />} />
          <Route path="/journal/*" element={<Navigate to="/" replace />} />
          <Route path="/review/*" element={<Navigate to="/" replace />} />
          <Route path="*" element={<TodayPage />} />
        </Routes>
      </Suspense>
    </AppShell>
  )
}
