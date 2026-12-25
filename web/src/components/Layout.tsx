import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { NavLink, Link, useLocation, useNavigate } from 'react-router'
import { refresh, setSwUpdateReady, useApp } from '../lib/store'
import { applyWaitingUpdate } from '../lib/serviceWorker'
import { formatKst } from '../lib/format'
import { useKeyboardInset } from '../lib/hooks'
import { SYNC_LABEL } from '../lib/status'
import type { ClientSyncState } from '../lib/types'
import { Button, cx } from './ui'
import { IconBook, IconChevronLeft, IconExplore, IconGear, IconRefresh, IconToday } from './icons'

const TABS = [
  { to: '/', label: '오늘', Icon: IconToday, end: true },
  { to: '/explore', label: '탐색', Icon: IconExplore, end: false },
  { to: '/learn', label: '학습', Icon: IconBook, end: false },
]

const ROOT_PATHS = new Set(['/', '/explore', '/learn'])

/** 하위 화면의 '뒤로' 대상: 기록이 없으면(링크로 바로 연 경우) 상위 탭으로 */
function parentOf(path: string): { to: string; label: string } {
  if (path.startsWith('/explore/')) return { to: '/explore', label: '탐색' }
  if (path === '/lab' || path.startsWith('/case/')) return { to: '/learn', label: '학습' }
  return { to: '/', label: '뒤로' }
}

// 큰 제목이 화면 위로 사라지면 내비게이션 바 가운데에 작은 제목을 띄운다 (iOS 큰 제목 동작)
const NavTitleContext = createContext<(t: string | null) => void>(() => undefined)

export function AppShell({ children }: { children: ReactNode }) {
  useKeyboardInset()
  const app = useApp()
  const loc = useLocation()
  const [compactTitle, setCompactTitle] = useState<string | null>(null)
  const isRoot = ROOT_PATHS.has(loc.pathname)
  useEffect(() => {
    // 탭 이동 시 맨 위로 (스크롤 기준 카드 복원은 각 화면이 담당)
    if (!loc.hash) window.scrollTo({ top: 0 })
    setCompactTitle(null)
  }, [loc.pathname, loc.hash])

  return (
    <NavTitleContext.Provider value={setCompactTitle}>
      <div className="mx-auto flex min-h-dvh w-full max-w-[1200px] flex-col">
        <header className={cx('safe-top material-bar sticky top-0 z-30', (compactTitle || app.swUpdateReady) && 'hairline-b')}>
          <div className="safe-x flex h-[var(--top-h)] items-center gap-1">
            <div className="flex shrink-0 items-center">
              {isRoot ? (
                <Link to="/" className="tap -ml-1 flex items-center justify-center no-underline" aria-label="구리 레이더 처음 화면">
                  <img src={`${import.meta.env.BASE_URL}icons/favicon.svg`} alt="" className="h-7 w-7 rounded-[7px]" />
                </Link>
              ) : (
                <BackButton />
              )}
            </div>
            <div className="min-w-0 flex-1 px-1 text-center" aria-hidden={!compactTitle}>
              <span className={cx('block truncate text-[1.0625rem] font-semibold transition-opacity duration-200', compactTitle ? 'opacity-100' : 'opacity-0')}>{compactTitle ?? ''}</span>
            </div>
            <div className="flex shrink-0 items-center gap-0.5">
              <StatusPill state={app.syncState} decisionAt={app.bundle?.summary.decision_at} />
              <Link to="/settings" className="tap press-dim -mr-2 inline-flex items-center justify-center text-accent no-underline" aria-label="설정">
                <IconGear className="h-[23px] w-[23px]" />
              </Link>
            </div>
          </div>
          {app.swUpdateReady && <UpdateBanner />}
        </header>

        <main className="page-pad safe-x flex-1 pt-1">
          {children}
          <footer className="mt-8 border-t border-sep/60 pt-3 text-center text-[0.75rem] leading-relaxed text-muted">
            공개 경제 자료 정리 · 투자 자문·매매 추천이 아닙니다 · 모든 수치의 기준일과 원 출처를 확인하세요.
          </footer>
        </main>

        <nav aria-label="주요 메뉴" className="hide-on-keyboard safe-bottom material-bar hairline-t fixed inset-x-0 bottom-0 z-40">
          <ul className="mx-auto grid max-w-[720px] grid-cols-3">
            {TABS.map(({ to, label, Icon, end }) => (
              <li key={to}>
                <NavLink
                  to={to}
                  end={end}
                  className={({ isActive }) => cx('tap press-dim flex min-h-[var(--nav-h)] flex-col items-center justify-center gap-[2px] pb-0.5 pt-1.5 text-[0.6875rem] font-medium no-underline', isActive ? 'text-accent' : 'text-muted')}
                >
                  {({ isActive }) => (
                    <>
                      <Icon filled={isActive} className="h-[25px] w-[25px]" />
                      <span className="leading-tight">{label}</span>
                    </>
                  )}
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>
      </div>
    </NavTitleContext.Provider>
  )
}

function BackButton() {
  const nav = useNavigate()
  const loc = useLocation()
  const parent = parentOf(loc.pathname)
  return (
    <button
      type="button"
      onClick={() => {
        const idx = (window.history.state as { idx?: number } | null)?.idx ?? 0
        if (idx > 0) nav(-1)
        else nav(parent.to, { replace: true })
      }}
      className="tap press-dim -ml-2.5 flex items-center pr-1 text-[1.0625rem] text-accent"
      aria-label={parent.label === '뒤로' ? '이전 화면으로 돌아가기' : `${parent.label}(으)로 돌아가기`}
    >
      <IconChevronLeft className="h-[22px] w-[22px] shrink-0" />
      <span className="max-w-[6.5rem] truncate">{parent.label}</span>
    </button>
  )
}

const DOT: Record<ClientSyncState, string> = {
  online_fresh: 'bg-ok',
  offline_cached: 'bg-warn',
  refresh_failed: 'bg-warn',
  no_cache: 'bg-danger',
}

const SHORT_SYNC: Record<ClientSyncState, string> = {
  online_fresh: '',
  offline_cached: '오프라인',
  refresh_failed: '갱신 실패',
  no_cache: '자료 없음',
}

/** 기준 시각 + 연결 상태 + 탭하여 수동 새로고침 (색 점과 문구를 함께 표시) */
function StatusPill({ state, decisionAt }: { state: ClientSyncState | 'loading'; decisionAt?: string }) {
  const [busy, setBusy] = useState(false)
  if (state === 'loading') return <span className="px-2 text-xs text-muted">불러오는 중</span>
  const short = decisionAt ? formatShortKst(decisionAt) : null
  const label = SHORT_SYNC[state]
  const onRefresh = async () => {
    if (busy) return
    setBusy(true)
    try {
      await refresh()
    } finally {
      setBusy(false)
    }
  }
  return (
    <button
      type="button"
      onClick={onRefresh}
      disabled={busy}
      className="press-dim relative inline-flex max-w-[12.5rem] items-center gap-1.5 rounded-full bg-fill px-2.5 py-1 text-xs font-semibold after:absolute after:inset-x-0 after:top-[calc(50%-22px)] after:bottom-[calc(50%-22px)] after:content-['']"
      aria-label={`${SYNC_LABEL[state]}, 기준 시각 ${formatKst(decisionAt)}. 누르면 최신 공개 자료를 다시 확인합니다.`}
      title="눌러서 최신 공개 자료 다시 확인"
    >
      <span aria-hidden className={cx('h-2 w-2 shrink-0 rounded-full', DOT[state])} />
      <span className="truncate" aria-hidden>
        {busy ? (
          '확인 중…'
        ) : (
          <>
            {label && <span className={state === 'no_cache' ? 'text-danger' : 'text-warn'}>{label}</span>}
            {label && short && ' · '}
            {short ? (
              <>
                기준 <span className="num">{short}</span>
              </>
            ) : null}
          </>
        )}
      </span>
      <IconRefresh className={cx('h-3.5 w-3.5 shrink-0 text-muted', busy && 'animate-spin')} />
    </button>
  )
}

/** 12.20 11:00 형식 (KST) */
function formatShortKst(iso: string): string {
  const full = formatKst(iso) // 2026-12-20 11:00 KST
  const m = /^\d{4}-(\d{2})-(\d{2}) (\d{2}:\d{2})/.exec(full)
  return m ? `${Number(m[1])}.${Number(m[2])} ${m[3]}` : full
}

function UpdateBanner() {
  const [busy, setBusy] = useState(false)
  return (
    <div className="hairline-t flex flex-wrap items-center justify-between gap-2 bg-warn-soft/80 px-4 py-2 text-sm">
      <span>앱 새 버전이 준비됐습니다. 적용하면 화면을 새로 불러옵니다.</span>
      <Button
        kind="primary"
        disabled={busy}
        onClick={async () => {
          setBusy(true)
          try {
            if (!(await applyWaitingUpdate())) setSwUpdateReady(false)
          } catch {
            setBusy(false)
          }
        }}
      >
        새 버전 적용
      </Button>
    </div>
  )
}

/** 두 열 배치: 사용 가능 콘텐츠 폭 720 CSS px 이상에서 좌(자료·차트) / 우(질문·도움말·AI) */
export function TwoPane({ left, right }: { left: ReactNode; right: ReactNode }) {
  return (
    <div className="@container">
      <div className="grid grid-cols-1 gap-4 @min-[720px]:grid-cols-2 @min-[720px]:items-start">
        <div className="flex min-w-0 flex-col gap-4">{left}</div>
        <div className="flex min-w-0 flex-col gap-4 @min-[720px]:sticky @min-[720px]:top-[calc(var(--top-h)+env(safe-area-inset-top)+12px)]">{right}</div>
      </div>
    </div>
  )
}

/** 큰 제목. 화면 위로 스크롤되면 내비게이션 바의 작은 제목으로 이어진다. */
export function PageTitle({ children, sub, eyebrow, navTitle }: { children: ReactNode; sub?: ReactNode; eyebrow?: ReactNode; navTitle?: string }) {
  const setCompact = useContext(NavTitleContext)
  const ref = useRef<HTMLHeadingElement>(null)
  const loc = useLocation()
  const isRoot = ROOT_PATHS.has(loc.pathname)
  const text = navTitle ?? (typeof children === 'string' ? children : '')
  useEffect(() => {
    const el = ref.current
    if (!el || typeof IntersectionObserver === 'undefined') return
    // 내비게이션 바(약 44px + 안전 영역) 아래로 제목이 완전히 사라지면 작은 제목 표시
    const top = Math.round(document.querySelector('header')?.getBoundingClientRect().height ?? 56)
    const io = new IntersectionObserver(([e]) => setCompact(e.isIntersecting ? null : text), { rootMargin: `-${top}px 0px 0px 0px`, threshold: 0 })
    io.observe(el)
    return () => {
      io.disconnect()
      setCompact(null)
    }
  }, [text, setCompact])
  return (
    <div className="mb-4 pt-1">
      {eyebrow && <div className="mb-0.5 text-[0.8125rem] font-semibold text-muted">{eyebrow}</div>}
      <h1 ref={ref} className={cx('font-bold leading-tight', isRoot ? 'text-[2.125rem]' : 'text-[1.625rem]')}>
        {children}
      </h1>
      {sub && <p className="mt-1.5 text-[0.9375rem] leading-relaxed text-muted">{sub}</p>}
    </div>
  )
}

export function DataGate({ children }: { children: ReactNode }) {
  const app = useApp()
  if (app.bundle) return <>{children}</>
  if (app.syncState === 'loading') return <div className="p-8 text-center text-muted">공개 자료를 확인하는 중…</div>
  return (
    <div className="mt-4 rounded-[var(--radius-card)] border border-danger/30 bg-danger-soft p-5 text-sm">
      <div className="mb-1 font-bold text-danger">자료 없음</div>
      <p>이 기기에서 아직 공개 자료를 한 번도 정상적으로 불러오지 못했습니다. 인터넷에 연결된 상태에서 다시 열어 주세요.</p>
      {app.error && <p className="mt-2 text-xs text-muted">사유: {app.error}</p>}
    </div>
  )
}
