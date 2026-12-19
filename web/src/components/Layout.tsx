import { useEffect, useState, type ReactNode } from 'react'
import { NavLink, Link, useLocation } from 'react-router'
import { applyPending, useApp } from '../lib/store'
import { formatKst } from '../lib/format'
import { useKeyboardInset } from '../lib/hooks'
import { SyncBadge } from './Status'
import { Button, cx } from './ui'

const TABS = [
  { to: '/', label: '오늘', icon: '◎', end: true },
  { to: '/explore', label: '탐색', icon: '⌕', end: false },
  { to: '/journal', label: '내 기록', icon: '✎', end: false },
  { to: '/review', label: '복기', icon: '↺', end: false },
]

export function AppShell({ children }: { children: ReactNode }) {
  useKeyboardInset()
  const app = useApp()
  const loc = useLocation()
  useEffect(() => {
    // 탭 이동 시 맨 위로 (스크롤 기준 카드 복원은 각 화면이 담당)
    if (!loc.hash) window.scrollTo({ top: 0 })
  }, [loc.pathname, loc.hash])

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-[1200px] flex-col">
      <header className="safe-top sticky top-0 z-30 border-b border-line bg-surface/95 backdrop-blur">
        <div className="flex items-start justify-between gap-2 px-4 py-2">
          <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
            <Link to="/" className="flex items-center gap-2 font-extrabold no-underline">
              <img src={`${import.meta.env.BASE_URL}icons/favicon.svg`} alt="" className="h-7 w-7" />
              <span>구리 레이더</span>
            </Link>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <SyncBadge state={app.syncState} />
              {app.bundle && (
                <span className="text-muted">
                  기준 <span className="num font-semibold text-ink">{formatKst(app.bundle.summary.decision_at)}</span>
                </span>
              )}
            </div>
          </div>
          <Link to="/settings" className="tap inline-flex shrink-0 items-center justify-center rounded-lg px-2 text-lg text-muted no-underline" aria-label="설정·백업">
            ⚙
          </Link>
        </div>
        {app.pending && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line bg-accent-soft px-4 py-2 text-sm">
            <span>새 공개 자료(기준 {formatKst(app.pending.summary.decision_at)})가 도착했습니다. 작성 중인 내용은 그대로 유지됩니다.</span>
            <Button kind="primary" onClick={applyPending}>
              최신 자료로 전환
            </Button>
          </div>
        )}
        {app.swUpdateReady && <UpdateBanner />}
      </header>

      <main className="page-pad flex-1 px-4 pt-4">{children}</main>

      <nav aria-label="주요 메뉴" className="hide-on-keyboard safe-bottom fixed inset-x-0 bottom-0 z-40 border-t border-line bg-surface/95 backdrop-blur">
        <ul className="mx-auto grid max-w-[720px] grid-cols-4">
          {TABS.map((t) => (
            <li key={t.to}>
              <NavLink
                to={t.to}
                end={t.end}
                className={({ isActive }) => cx('tap flex h-[var(--nav-h)] flex-col items-center justify-center gap-0.5 text-xs font-semibold no-underline', isActive ? 'text-accent' : 'text-muted')}
              >
                <span aria-hidden className="text-lg leading-none">
                  {t.icon}
                </span>
                {t.label}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  )
}

function UpdateBanner() {
  const [busy, setBusy] = useState(false)
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line bg-warn-soft px-4 py-2 text-sm">
      <span>앱 새 버전이 준비됐습니다. 적용해도 이 기기의 기록은 지워지지 않습니다.</span>
      <Button
        kind="primary"
        disabled={busy}
        onClick={async () => {
          setBusy(true)
          const reg = await navigator.serviceWorker?.getRegistration()
          reg?.waiting?.postMessage({ type: 'GMR_SKIP_WAITING' })
        }}
      >
        새 버전 적용
      </Button>
    </div>
  )
}

/** 두 열 배치: 사용 가능 콘텐츠 폭 720 CSS px 이상에서 좌(자료·차트) / 우(대안 설명·일지) */
export function TwoPane({ left, right }: { left: ReactNode; right: ReactNode }) {
  return (
    <div className="@container">
      <div className="grid grid-cols-1 gap-4 @min-[720px]:grid-cols-2 @min-[720px]:items-start">
        <div className="flex min-w-0 flex-col gap-4">{left}</div>
        <div className="flex min-w-0 flex-col gap-4 @min-[720px]:sticky @min-[720px]:top-20">{right}</div>
      </div>
    </div>
  )
}

export function PageTitle({ children, sub }: { children: ReactNode; sub?: ReactNode }) {
  return (
    <div className="mb-4">
      <h1 className="text-xl font-extrabold leading-snug">{children}</h1>
      {sub && <p className="mt-1 text-sm text-muted">{sub}</p>}
    </div>
  )
}

export function DataGate({ children }: { children: ReactNode }) {
  const app = useApp()
  if (app.bundle) return <>{children}</>
  if (app.syncState === 'loading') return <div className="p-8 text-center text-muted">공개 자료를 확인하는 중…</div>
  return (
    <div className="rounded-2xl border border-danger/40 bg-danger-soft p-5 text-sm">
      <div className="mb-1 font-bold text-danger">자료 없음</div>
      <p>이 기기에서 아직 공개 자료를 한 번도 정상적으로 불러오지 못했습니다. 인터넷에 연결된 상태에서 다시 열어 주세요.</p>
      <p className="mt-2 text-muted">이 기기에 저장된 내 기록은 ‘내 기록’ 탭에서 계속 볼 수 있습니다.</p>
      {app.error && <p className="mt-2 text-xs text-muted">사유: {app.error}</p>}
    </div>
  )
}
