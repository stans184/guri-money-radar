import { lazy, Suspense } from 'react'
import { Route, Routes } from 'react-router'
import { AppShell } from './components/Layout'
import TodayPage from './pages/Today'

const ExplorePage = lazy(() => import('./pages/Explore'))
const IndicatorPage = lazy(() => import('./pages/IndicatorPage'))
const CasePage = lazy(() => import('./pages/CasePage'))
const SharedQuestionPage = lazy(() => import('./pages/SharedQuestion'))
const JournalPage = lazy(() => import('./pages/JournalPage'))
const EntryPage = lazy(() => import('./pages/EntryPage'))
const ReviewPage = lazy(() => import('./pages/ReviewPage'))
const ReviewFlowPage = lazy(() => import('./pages/ReviewFlow'))
const SettingsPage = lazy(() => import('./pages/SettingsPage'))
const NotePage = lazy(() => import('./pages/NotePage'))
const LabPage = lazy(() => import('./pages/LabPage'))

export default function App() {
  return (
    <AppShell>
      <Suspense fallback={<div className="p-8 text-center text-muted">불러오는 중…</div>}>
        <Routes>
          <Route path="/" element={<TodayPage />} />
          <Route path="/explore" element={<ExplorePage />} />
          <Route path="/explore/:indicatorId" element={<IndicatorPage />} />
          <Route path="/case/:caseId" element={<CasePage />} />
          <Route path="/q/:questionId" element={<SharedQuestionPage />} />
          <Route path="/note/:indicatorId" element={<NotePage />} />
          <Route path="/journal" element={<JournalPage />} />
          <Route path="/journal/:entryId" element={<EntryPage />} />
          <Route path="/review" element={<ReviewPage />} />
          <Route path="/review/:entryId" element={<ReviewFlowPage />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="/lab" element={<LabPage />} />
          <Route path="*" element={<TodayPage />} />
        </Routes>
      </Suspense>
    </AppShell>
  )
}
