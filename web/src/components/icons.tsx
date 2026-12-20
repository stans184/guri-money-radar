// 직접 그린 선형 아이콘 (24×24). 활성 상태는 filled 로 굵게·채워서 표시한다.
type IconProps = { className?: string; filled?: boolean }

function svgProps(className: string | undefined, filled?: boolean) {
  return {
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: filled ? 2.1 : 1.7,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    'aria-hidden': true,
    focusable: false,
    className,
  }
}

export function IconToday({ className, filled }: IconProps) {
  return (
    <svg {...svgProps(className, filled)}>
      <circle cx="12" cy="12" r="4.3" fill={filled ? 'currentColor' : 'none'} />
      <path d="M12 2.6v2.1M12 19.3v2.1M2.6 12h2.1M19.3 12h2.1M5.35 5.35l1.5 1.5M17.15 17.15l1.5 1.5M5.35 18.65l1.5-1.5M17.15 6.85l1.5-1.5" />
    </svg>
  )
}

export function IconExplore({ className, filled }: IconProps) {
  return (
    <svg {...svgProps(className, filled)}>
      <circle cx="10.6" cy="10.6" r="6.4" fill={filled ? 'currentColor' : 'none'} fillOpacity={filled ? 0.18 : 0} />
      <path d="M15.4 15.4l5.1 5.1" />
    </svg>
  )
}

export function IconJournal({ className, filled }: IconProps) {
  return (
    <svg {...svgProps(className, filled)}>
      <rect x="4.8" y="3.2" width="14.4" height="17.6" rx="2.6" fill={filled ? 'currentColor' : 'none'} fillOpacity={filled ? 0.18 : 0} />
      <path d="M8.6 8h6.8M8.6 11.8h6.8M8.6 15.6h3.8" />
    </svg>
  )
}

export function IconReview({ className, filled }: IconProps) {
  return (
    <svg {...svgProps(className, filled)}>
      <path d="M4.4 12.2a7.6 7.6 0 1 0 2.3-5.5" />
      <path d="M4.2 4.4v3.9h3.9" />
      <path d="M12 8.4V12l2.6 1.6" />
    </svg>
  )
}

const GEAR_PATH = (() => {
  const cx = 12
  const cy = 12
  const pts: string[] = []
  const teeth = 8
  for (let i = 0; i < teeth; i++) {
    const t = (i * 360) / teeth
    for (const [deg, r] of [
      [t - 16, 7.3],
      [t - 9, 9.6],
      [t + 9, 9.6],
      [t + 16, 7.3],
    ] as const) {
      const a = (deg * Math.PI) / 180
      pts.push(`${(cx + r * Math.cos(a)).toFixed(2)},${(cy + r * Math.sin(a)).toFixed(2)}`)
    }
  }
  return `M${pts.join('L')}Z`
})()

export function IconGear({ className }: IconProps) {
  return (
    <svg {...svgProps(className)}>
      <path d={GEAR_PATH} />
      <circle cx="12" cy="12" r="3.1" />
    </svg>
  )
}

export function IconChevronLeft({ className }: IconProps) {
  return (
    <svg {...svgProps(className)} strokeWidth={2.6}>
      <path d="M15 4.5L7.5 12l7.5 7.5" />
    </svg>
  )
}

export function IconChevronRight({ className }: IconProps) {
  return (
    <svg {...svgProps(className)} strokeWidth={2.2}>
      <path d="M9.5 5.5L16 12l-6.5 6.5" />
    </svg>
  )
}

export function IconArrowUpRight({ className }: IconProps) {
  return (
    <svg {...svgProps(className)} strokeWidth={2}>
      <path d="M7 17L17 7M9 7h8v8" />
    </svg>
  )
}

export function IconLightbulb({ className }: IconProps) {
  return (
    <svg {...svgProps(className)}>
      <path d="M9 18.2h6M10 21h4" />
      <path d="M12 3a6 6 0 0 0-3.6 10.8c.6.5 1 1.2 1 2V16h5.2v-.2c0-.8.4-1.5 1-2A6 6 0 0 0 12 3z" />
    </svg>
  )
}

export function IconClock({ className }: IconProps) {
  return (
    <svg {...svgProps(className)}>
      <circle cx="12" cy="12" r="8.6" />
      <path d="M12 7.5V12l3 1.8" />
    </svg>
  )
}

export function IconBook({ className, filled }: IconProps) {
  return (
    <svg {...svgProps(className, filled)}>
      <path
        d="M12 6.2C10.4 4.9 8 4.4 4.5 4.5v13.4c3.5-.1 5.9.4 7.5 1.7 1.6-1.3 4-1.8 7.5-1.7V4.5c-3.5-.1-5.9.4-7.5 1.7z"
        fill={filled ? 'currentColor' : 'none'}
        fillOpacity={filled ? 0.18 : 0}
      />
      <path d="M12 6.2v13.4" />
    </svg>
  )
}

/** 반짝임 — 'AI로 더 알아보기' */
export function IconSparkle({ className }: IconProps) {
  return (
    <svg {...svgProps(className, true)}>
      <path d="M10 3.5l1.6 4.6a3 3 0 0 0 1.8 1.8L18 11.5l-4.6 1.6a3 3 0 0 0-1.8 1.8L10 19.5l-1.6-4.6a3 3 0 0 0-1.8-1.8L2 11.5l4.6-1.6a3 3 0 0 0 1.8-1.8z" fill="currentColor" fillOpacity={0.15} />
      <path d="M18.5 2.8v3.4M16.8 4.5h3.4M19 16.5v2.6M17.7 17.8h2.6" />
    </svg>
  )
}

export function IconCopy({ className }: IconProps) {
  return (
    <svg {...svgProps(className)}>
      <rect x="8.2" y="8.2" width="11.6" height="11.6" rx="2.4" />
      <path d="M15.6 8.2V6.6a2.4 2.4 0 0 0-2.4-2.4H6.6a2.4 2.4 0 0 0-2.4 2.4v6.6a2.4 2.4 0 0 0 2.4 2.4h1.6" />
    </svg>
  )
}

export function IconShare({ className }: IconProps) {
  return (
    <svg {...svgProps(className)}>
      <path d="M12 3.4v11.2M8.2 7.2L12 3.4l3.8 3.8" />
      <path d="M8.4 10.2H7a2.4 2.4 0 0 0-2.4 2.4v5.6A2.4 2.4 0 0 0 7 20.6h10a2.4 2.4 0 0 0 2.4-2.4v-5.6a2.4 2.4 0 0 0-2.4-2.4h-1.4" />
    </svg>
  )
}

export function IconCheck({ className }: IconProps) {
  return (
    <svg {...svgProps(className, true)}>
      <path d="M5 12.6l4.4 4.4L19 7.4" />
    </svg>
  )
}
