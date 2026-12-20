// iOS 느낌의 공용 UI 부품. 갤럭시에서도 같은 모양으로 동작하며,
// 시트·대화상자는 안드로이드 '뒤로' 버튼(제스처)으로 닫힌다.
import { createContext, useCallback, useContext, useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { Link, useNavigate } from 'react-router'
import { IconArrowUpRight, IconChevronRight } from './icons'

export function cx(...xs: (string | false | null | undefined)[]): string {
  return xs.filter(Boolean).join(' ')
}

type BtnKind = 'primary' | 'secondary' | 'ghost' | 'danger'
const BTN: Record<BtnKind, string> = {
  primary: 'bg-accent-fill text-white',
  secondary: 'bg-fill text-accent',
  ghost: 'bg-transparent text-accent',
  danger: 'bg-danger-soft text-danger',
}
const BTN_BASE = 'tap press-dim inline-flex select-none items-center justify-center gap-1.5 rounded-xl px-4 py-2.5 text-[0.9375rem] font-semibold leading-snug disabled:opacity-40'

export function Button({
  kind = 'secondary',
  className,
  children,
  ...rest
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { kind?: BtnKind }) {
  return (
    <button type="button" className={cx(BTN_BASE, BTN[kind], className)} {...rest}>
      {children}
    </button>
  )
}

export function LinkButton({ to, kind = 'secondary', className, children }: { to: string; kind?: BtnKind; className?: string; children: ReactNode }) {
  return (
    <Link to={to} className={cx(BTN_BASE, 'no-underline', BTN[kind], className)}>
      {children}
    </Link>
  )
}

/** iOS 인셋 그룹 카드 (테두리 없이 바탕색 대비로 구분) */
export function Card({ className, children, as: As = 'section' }: { className?: string; children: ReactNode; as?: 'section' | 'div' | 'article' }) {
  // p-0 을 넘기면 기본 안쪽 여백을 빼고 목록 행이 가장자리까지 닿게 한다
  const flush = /(^|\s)p-0(\s|$)/.test(className ?? '')
  return <As className={cx('card rounded-[var(--radius-card)] bg-surface shadow-[0_1px_2px_rgb(0_0_0/0.04)] dark:shadow-none', !flush && 'p-4', className)}>{children}</As>
}

export function SectionTitle({ children, hint }: { children: ReactNode; hint?: ReactNode }) {
  return (
    <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
      <h2 className="text-[1.0625rem] font-semibold">{children}</h2>
      {hint && <span className="text-[0.8125rem] text-muted">{hint}</span>}
    </div>
  )
}

/** 카드 바깥 위쪽의 작은 회색 머리글 (iOS 설정 앱의 그룹 머리글) */
export function GroupHeader({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex items-end justify-between gap-2 px-4 pb-1.5 pt-1">
      <h3 className="text-[0.8125rem] font-medium tracking-normal text-muted">{children}</h3>
      {action}
    </div>
  )
}

/** 카드 안 행 목록 (구분선은 왼쪽을 들여 쓴 머리카락 선) */
export function InsetList({ children, className, inset = 16 }: { children: ReactNode; className?: string; inset?: number }) {
  return (
    <ul className={cx('inset-list', className)} style={{ ['--inset' as string]: `${inset}px` }}>
      {children}
    </ul>
  )
}

/** 누르면 이동하는 목록 행 (오른쪽 꺾쇠) */
export function RowLink({ to, children, className, chevron = true, replace }: { to: string; children: ReactNode; className?: string; chevron?: boolean; replace?: boolean }) {
  return (
    <Link to={to} replace={replace} className={cx('pressable flex min-h-[44px] items-center gap-3 px-4 py-3 no-underline', className)}>
      <div className="min-w-0 flex-1">{children}</div>
      {chevron && <IconChevronRight className="h-4 w-4 shrink-0 text-muted/70" />}
    </Link>
  )
}

export function Badge({ tone = 'neutral', children, className }: { tone?: 'neutral' | 'accent' | 'warn' | 'danger' | 'ok' | 'link'; children: ReactNode; className?: string }) {
  const tones = {
    neutral: 'bg-fill text-muted',
    accent: 'bg-accent-soft text-accent',
    warn: 'bg-warn-soft text-warn',
    danger: 'bg-danger-soft text-danger',
    ok: 'bg-ok-soft text-ok',
    link: 'bg-link-soft text-accent border border-dashed border-accent/50',
  }
  return <span className={cx('inline-flex items-center gap-1 rounded-full px-2.5 py-[3px] text-xs font-semibold leading-tight', tones[tone], className)}>{children}</span>
}

/** iOS 분할 컨트롤. 보이는 높이는 36px, 누르는 영역은 위아래로 넓혀 44px 이상. */
export function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
  className,
}: {
  value: T
  options: { value: T; label: string }[]
  onChange: (v: T) => void
  label: string
  className?: string
}) {
  return (
    <div role="radiogroup" aria-label={label} className={cx('inline-flex max-w-full flex-wrap rounded-[10px] bg-fill p-[3px]', className)}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={cx(
            "relative min-h-[36px] min-w-[44px] flex-1 rounded-[8px] px-2.5 py-1 leading-tight [word-break:keep-all] text-[0.8125rem] font-semibold transition-colors after:absolute after:inset-x-0 after:-inset-y-1 after:content-['']",
            value === o.value ? 'bg-thumb text-ink shadow-[0_1px_4px_rgb(0_0_0/0.12)]' : 'text-ink/75',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

export function TextArea({
  label,
  value,
  onChange,
  placeholder,
  hint,
  rows = 2,
  disabled,
  autoFocus,
}: {
  label: string
  value: string
  onChange: (v: string) => void
  placeholder?: string
  hint?: ReactNode
  rows?: number
  disabled?: boolean
  autoFocus?: boolean
}) {
  const id = useId()
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-[0.8125rem] font-semibold text-muted">
        {label}
      </label>
      <textarea
        id={id}
        value={value}
        rows={rows}
        disabled={disabled}
        autoFocus={autoFocus}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        className="min-h-11 w-full rounded-xl border border-transparent bg-raised px-3.5 py-2.5 text-base leading-relaxed text-ink placeholder:text-muted/80 focus:border-accent/60 disabled:opacity-70"
        enterKeyHint="done"
      />
      {hint && <div className="text-xs text-muted">{hint}</div>}
    </div>
  )
}

export function TextInput({ label, value, onChange, type = 'text', placeholder }: { label: string; value: string; onChange: (v: string) => void; type?: string; placeholder?: string }) {
  const id = useId()
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-[0.8125rem] font-semibold text-muted">
        {label}
      </label>
      <input
        id={id}
        type={type}
        value={value}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        className="tap w-full rounded-xl border border-transparent bg-raised px-3.5 py-2 text-base text-ink placeholder:text-muted/80 focus:border-accent/60"
      />
    </div>
  )
}

// ---------------------------------------------------------------- 뒤로 가기로 닫기
/**
 * 시트·대화상자가 열려 있는 동안 기록(history)에 표식 항목을 하나 쌓아 두고,
 * 안드로이드 '뒤로' 버튼·제스처가 화면 이동 대신 이것을 닫게 한다.
 * 반환값 closeThen(fn): 표식 항목을 먼저 걷어 낸 뒤 fn 을 실행한다 (시트 안에서 다른 화면으로 이동할 때 사용).
 */
export function useBackClose(open: boolean, onClose: () => void): (fn: () => void) => void {
  const closeRef = useRef(onClose)
  closeRef.current = onClose
  const markerRef = useRef<string | null>(null)

  useEffect(() => {
    if (!open) return
    const marker = `ov-${Math.random().toString(36).slice(2)}`
    markerRef.current = marker
    const prev = (window.history.state ?? {}) as Record<string, unknown>
    window.history.pushState({ ...prev, gmrOverlay: marker }, '')
    const onPop = () => {
      if (overlayOf(window.history.state) === marker) return
      // closeThen 으로 이미 닫는 중이면 무시, 아니면 '뒤로'로 닫힌 것
      if (markerRef.current !== marker) return
      markerRef.current = null
      closeRef.current()
    }
    window.addEventListener('popstate', onPop)
    return () => {
      window.removeEventListener('popstate', onPop)
      // 화면의 닫기 버튼 등으로 닫혔고 표식 항목이 아직 맨 위면 걷어 낸다
      if (markerRef.current === marker && overlayOf(window.history.state) === marker) window.history.back()
      markerRef.current = null
    }
  }, [open])

  return useCallback((fn: () => void) => {
    const marker = markerRef.current
    if (!marker || overlayOf(window.history.state) !== marker) {
      fn()
      return
    }
    // 표식 항목을 걷어 낸 '다음'에 fn 실행 (시트가 먼저 사라져도 이 리스너는 남는다)
    markerRef.current = null
    let done = false
    const run = () => {
      if (done) return
      done = true
      window.removeEventListener('popstate', run)
      window.clearTimeout(timer)
      fn()
    }
    window.addEventListener('popstate', run)
    const timer = window.setTimeout(run, 600) // popstate 가 오지 않는 예외 상황 대비
    window.history.back()
  }, [])
}

function overlayOf(state: unknown): string | undefined {
  return (state as { gmrOverlay?: string } | null)?.gmrOverlay
}

const SheetContext = createContext<{ closeThen: (fn: () => void) => void } | null>(null)

/** 시트 안에서 다른 화면으로 이동: 시트의 기록 항목을 걷어 낸 뒤 이동해 '뒤로'가 꼬이지 않게 한다 */
export function useSheetNavigate(): (to: string) => void {
  const sheet = useContext(SheetContext)
  const nav = useNavigate()
  return (to: string) => (sheet ? sheet.closeThen(() => nav(to)) : nav(to))
}

export function SheetAwareLink({ to, className, children, onNavigate }: { to: string; className?: string; children: ReactNode; onNavigate?: () => void }) {
  const sheet = useContext(SheetContext)
  const nav = useNavigate()
  return (
    <Link
      to={to}
      className={className}
      onClick={(e) => {
        if (!sheet) {
          onNavigate?.()
          return
        }
        e.preventDefault()
        sheet.closeThen(() => {
          onNavigate?.()
          nav(to)
        })
      }}
    >
      {children}
    </Link>
  )
}

/** 바텀시트(좁은 화면) / 측면 패널(넓은 화면). 보고 있던 차트 옆에서 즉시 연다. */
export function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  const closeThen = useBackClose(open, onClose)
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    ref.current?.focus()
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])
  if (!open) return null
  return (
    <SheetContext.Provider value={{ closeThen }}>
      <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-stretch sm:justify-end" role="dialog" aria-modal="true" aria-label={title}>
        <button type="button" aria-label="닫기" className="anim-fade absolute inset-0 bg-black/40" onClick={onClose} />
        <div
          ref={ref}
          tabIndex={-1}
          className="sheet anim-sheet safe-bottom relative flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-[14px] bg-surface shadow-2xl outline-none sm:max-h-none sm:w-[440px] sm:rounded-none sm:rounded-l-[14px]"
        >
          <div className="mx-auto mt-2 h-[5px] w-9 shrink-0 rounded-full bg-fill sm:hidden" aria-hidden />
          <div className="flex shrink-0 items-center gap-2 px-4 pb-2 pt-2 sm:pt-4">
            <h2 className="min-w-0 flex-1 text-[1.0625rem] font-semibold">{title}</h2>
            <Button kind="ghost" onClick={onClose} className="-mr-2 px-2">
              닫기
            </Button>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-5">{children}</div>
        </div>
      </div>
    </SheetContext.Provider>
  )
}

/** iOS 경고창 모양의 확인 대화상자 */
export function Confirm({
  open,
  title,
  body,
  confirmLabel,
  danger,
  onConfirm,
  onCancel,
}: {
  open: boolean
  title: string
  body: ReactNode
  confirmLabel: string
  danger?: boolean
  onConfirm: () => void
  onCancel: () => void
}) {
  const closeThen = useBackClose(open, onCancel)
  if (!open) return null
  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-6" role="alertdialog" aria-modal="true" aria-label={title}>
      <button type="button" aria-label="취소" className="anim-fade absolute inset-0 bg-black/40" onClick={onCancel} />
      <div className="anim-pop relative flex max-h-[85dvh] w-full max-w-[360px] flex-col overflow-hidden rounded-[14px] bg-surface shadow-2xl">
        <div className="overflow-y-auto px-5 pb-4 pt-5">
          <h2 className="mb-2 text-center text-[1.0625rem] font-semibold">{title}</h2>
          <div className={cx('text-sm leading-relaxed text-muted', typeof body === 'string' && 'text-center')}>{body}</div>
        </div>
        <div className="hairline-t grid shrink-0 grid-cols-2">
          <button type="button" onClick={onCancel} className="tap pressable py-3 text-[1.0625rem] text-accent">
            취소
          </button>
          <button
            type="button"
            onClick={() => closeThen(onConfirm)}
            className={cx('tap pressable py-3 text-[1.0625rem] font-semibold shadow-[inset_0.5px_0_0_var(--color-sep)]', danger ? 'text-danger' : 'text-accent')}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  )
}

export function Details({ summary, children, defaultOpen }: { summary: ReactNode; children: ReactNode; defaultOpen?: boolean }) {
  return (
    <details className="disclosure group rounded-[var(--radius-card)]" open={defaultOpen}>
      <summary className="tap pressable flex cursor-pointer list-none items-center justify-between gap-2 rounded-[var(--radius-card)] px-4 py-3 text-[0.9375rem] font-semibold">
        <span>{summary}</span>
        <IconChevronRight className="h-4 w-4 shrink-0 text-muted transition-transform duration-200 group-open:rotate-90" />
      </summary>
      <div className="px-4 pb-4 pt-1 text-sm leading-relaxed">{children}</div>
    </details>
  )
}

export function ExternalLink({ href, children, className }: { href: string; children: ReactNode; className?: string }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className={cx(
        // 문장 속 링크도 줄 간격을 늘리지 않고 누를 수 있는 높이를 44px 로 넓힌다
        "relative inline-flex items-center gap-0.5 font-semibold text-accent no-underline after:absolute after:inset-x-0 after:top-[calc(50%-22px)] after:bottom-[calc(50%-22px)] after:content-['']",
        className,
      )}
    >
      <span>{children}</span>
      <IconArrowUpRight className="h-3.5 w-3.5 shrink-0" />
      <span className="sr-only"> (새 창)</span>
    </a>
  )
}

export function useToast(): [ReactNode, (msg: string, tone?: 'ok' | 'danger') => void] {
  const [msg, setMsg] = useState<{ text: string; tone: 'ok' | 'danger' } | null>(null)
  useEffect(() => {
    if (!msg) return
    const t = window.setTimeout(() => setMsg(null), 3500)
    return () => window.clearTimeout(t)
  }, [msg])
  const node = msg ? (
    <div role="status" aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-[calc(var(--nav-h)+env(safe-area-inset-bottom)+14px)] z-[70] flex justify-center px-4">
      <div className={cx('anim-pop rounded-full px-5 py-2.5 text-sm font-semibold shadow-lg backdrop-blur', msg.tone === 'ok' ? 'bg-[rgb(28_28_30/0.9)] text-white' : 'bg-danger text-white')}>{msg.text}</div>
    </div>
  ) : null
  return [node, (text, tone = 'ok') => setMsg({ text, tone })]
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="empty-box rounded-[var(--radius-card)] px-5 py-7 text-center text-sm leading-relaxed text-muted">{children}</div>
}
