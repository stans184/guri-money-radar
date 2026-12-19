import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router'

export function cx(...xs: (string | false | null | undefined)[]): string {
  return xs.filter(Boolean).join(' ')
}

type BtnKind = 'primary' | 'secondary' | 'ghost' | 'danger'
const BTN: Record<BtnKind, string> = {
  primary: 'bg-accent text-white dark:text-slate-900 border-transparent',
  secondary: 'bg-surface text-ink border-line',
  ghost: 'bg-transparent text-accent border-transparent',
  danger: 'bg-danger-soft text-danger border-danger/30',
}

export function Button({
  kind = 'secondary',
  className,
  children,
  ...rest
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { kind?: BtnKind }) {
  return (
    <button
      type="button"
      className={cx('tap inline-flex items-center justify-center gap-1.5 rounded-xl border px-4 py-2 text-[0.95rem] font-semibold disabled:opacity-50', BTN[kind], className)}
      {...rest}
    >
      {children}
    </button>
  )
}

export function LinkButton({ to, kind = 'secondary', className, children }: { to: string; kind?: BtnKind; className?: string; children: ReactNode }) {
  return (
    <Link to={to} className={cx('tap inline-flex items-center justify-center gap-1.5 rounded-xl border px-4 py-2 text-[0.95rem] font-semibold no-underline', BTN[kind], className)}>
      {children}
    </Link>
  )
}

export function Card({ className, children, as: As = 'section' }: { className?: string; children: ReactNode; as?: 'section' | 'div' | 'article' }) {
  return <As className={cx('rounded-2xl border border-line bg-surface p-4 shadow-sm', className)}>{children}</As>
}

export function SectionTitle({ children, hint }: { children: ReactNode; hint?: ReactNode }) {
  return (
    <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
      <h2 className="text-[1.05rem] font-bold">{children}</h2>
      {hint && <span className="text-sm text-muted">{hint}</span>}
    </div>
  )
}

export function Badge({ tone = 'neutral', children, className }: { tone?: 'neutral' | 'accent' | 'warn' | 'danger' | 'ok' | 'link'; children: ReactNode; className?: string }) {
  const tones = {
    neutral: 'bg-raised text-muted border-line',
    accent: 'bg-accent-soft text-accent border-accent/30',
    warn: 'bg-warn-soft text-warn border-warn/30',
    danger: 'bg-danger-soft text-danger border-danger/30',
    ok: 'bg-raised text-ok border-ok/30',
    link: 'bg-link-soft text-accent border-accent/30 border-dashed',
  }
  return <span className={cx('inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold', tones[tone], className)}>{children}</span>
}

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
    <div role="radiogroup" aria-label={label} className={cx('inline-flex flex-wrap gap-1 rounded-xl border border-line bg-raised p-1', className)}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={cx('tap rounded-lg px-3 py-1.5 text-sm font-semibold', value === o.value ? 'bg-surface text-ink shadow-sm ring-1 ring-line' : 'text-muted')}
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
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-sm font-semibold">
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
        className="min-h-11 w-full rounded-xl border border-line bg-surface px-3 py-2 text-base leading-relaxed text-ink placeholder:text-muted/70 disabled:opacity-70"
        enterKeyHint="done"
      />
      {hint && <div className="text-xs text-muted">{hint}</div>}
    </div>
  )
}

export function TextInput({ label, value, onChange, type = 'text', placeholder }: { label: string; value: string; onChange: (v: string) => void; type?: string; placeholder?: string }) {
  const id = useId()
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-sm font-semibold">
        {label}
      </label>
      <input id={id} type={type} value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} className="tap w-full rounded-xl border border-line bg-surface px-3 py-2 text-base text-ink" />
    </div>
  )
}

/** 바텀시트(좁은 화면) / 측면 패널(넓은 화면). 보고 있던 차트 옆에서 즉시 연다. */
export function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    ref.current?.focus()
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])
  if (!open) return null
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-stretch sm:justify-end" role="dialog" aria-modal="true" aria-label={title}>
      <button type="button" aria-label="닫기" className="absolute inset-0 bg-black/40" onClick={onClose} />
      <div
        ref={ref}
        tabIndex={-1}
        className="safe-bottom relative max-h-[85dvh] w-full overflow-y-auto rounded-t-3xl border border-line bg-surface p-4 shadow-2xl sm:max-h-none sm:w-[420px] sm:rounded-none sm:rounded-l-3xl"
      >
        <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-line sm:hidden" />
        <div className="mb-3 flex items-start justify-between gap-3">
          <h2 className="text-lg font-bold">{title}</h2>
          <Button kind="ghost" onClick={onClose} aria-label="닫기">
            닫기
          </Button>
        </div>
        {children}
      </div>
    </div>
  )
}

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
  if (!open) return null
  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4" role="alertdialog" aria-modal="true" aria-label={title}>
      <button type="button" aria-label="취소" className="absolute inset-0 bg-black/50" onClick={onCancel} />
      <div className="relative w-full max-w-md rounded-2xl border border-line bg-surface p-5 shadow-2xl">
        <h2 className="mb-2 text-lg font-bold">{title}</h2>
        <div className="mb-4 text-sm leading-relaxed text-muted">{body}</div>
        <div className="flex flex-wrap justify-end gap-2">
          <Button onClick={onCancel}>취소</Button>
          <Button kind={danger ? 'danger' : 'primary'} onClick={onConfirm}>
            {confirmLabel}
          </Button>
        </div>
      </div>
    </div>
  )
}

export function Details({ summary, children, defaultOpen }: { summary: ReactNode; children: ReactNode; defaultOpen?: boolean }) {
  return (
    <details className="group rounded-xl border border-line bg-raised" open={defaultOpen}>
      <summary className="tap flex cursor-pointer list-none items-center justify-between gap-2 px-3 py-2 text-sm font-semibold">
        <span>{summary}</span>
        <span aria-hidden className="text-muted transition group-open:rotate-180">
          ▾
        </span>
      </summary>
      <div className="border-t border-line px-3 py-3 text-sm leading-relaxed">{children}</div>
    </details>
  )
}

export function ExternalLink({ href, children, className }: { href: string; children: ReactNode; className?: string }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className={cx('font-semibold text-accent underline decoration-accent/40 underline-offset-2', className)}>
      {children}
      <span aria-hidden> ↗</span>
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
    <div role="status" aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-[calc(var(--nav-h)+env(safe-area-inset-bottom)+12px)] z-[70] flex justify-center px-4">
      <div className={cx('rounded-xl px-4 py-2 text-sm font-semibold shadow-lg', msg.tone === 'ok' ? 'bg-ink text-bg' : 'bg-danger text-white')}>{msg.text}</div>
    </div>
  ) : null
  return [node, (text, tone = 'ok') => setMsg({ text, tone })]
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="rounded-2xl border border-dashed border-line p-6 text-center text-sm text-muted">{children}</div>
}
