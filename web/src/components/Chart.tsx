// 차트: 탭으로 날짜·값 고정, 이전/다음 관측치 버튼, 표 보기 제공.
// 마우스 호버나 두 손가락 조작만으로 가능한 기능은 두지 않는다 (SPECSHEET §4.2).
import { useEffect, useMemo, useRef, useState } from 'react'
import * as echarts from 'echarts/core'
import { LineChart as ELine } from 'echarts/charts'
import { GridComponent, MarkLineComponent, MarkAreaComponent } from 'echarts/components'
import { CanvasRenderer } from 'echarts/renderers'
import type { Point } from '../lib/compute'
import { formatValue } from '../lib/format'
import { Button, Segmented, cx } from './ui'

echarts.use([ELine, GridComponent, MarkLineComponent, MarkAreaComponent, CanvasRenderer])

export interface ChartSeries {
  id: string
  name: string
  unit: string
  decimals: number
  points: Point[]
  color?: string
  dashed?: boolean
}

const FALLBACK_PALETTE = ['#0066cc', '#c93400', '#5145cd', '#1e7b34', '#9a5b00']

/** 첫 계열은 테마 강조색(라이트·다크 자동), 나머지는 대비를 맞춘 고정색 */
function palette(): string[] {
  return [cssVar('--color-accent', FALLBACK_PALETTE[0]), ...FALLBACK_PALETTE.slice(1)]
}

function withAlpha(hex: string, a: number): string {
  const m = /^#([0-9a-f]{6})$/i.exec(hex.trim())
  if (!m) return `rgba(0,102,204,${a})`
  const n = parseInt(m[1], 16)
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`
}

function cssVar(name: string, fallback: string): string {
  if (typeof window === 'undefined') return fallback
  const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim()
  return v || fallback
}

export interface ChartReferenceLine {
  at: number
  label: string
}

export default function LineChart({
  series,
  selected,
  onSelect,
  compareDates,
  referenceLines,
  hideAfter,
  height = 230,
  title,
}: {
  series: ChartSeries[]
  selected: string | null
  onSelect: (date: string) => void
  compareDates?: (string | null)[]
  referenceLines?: ChartReferenceLine[]
  hideAfter?: string | null
  height?: number
  title: string
}) {
  const el = useRef<HTMLDivElement>(null)
  const chart = useRef<echarts.ECharts | null>(null)
  const [view, setView] = useState<'chart' | 'table'>('chart')
  const [themeTick, setThemeTick] = useState(0)
  const visible = useMemo(
    () => series.map((s) => ({ ...s, points: hideAfter ? s.points.filter((p) => p.date <= hideAfter) : s.points })),
    [series, hideAfter],
  )
  const primary = visible[0]?.points ?? []
  const dates = useMemo(() => primary.map((p) => p.date), [primary])
  const datesRef = useRef(dates)
  datesRef.current = dates
  const onSelectRef = useRef(onSelect)
  onSelectRef.current = onSelect
  const selIdx = selected ? dates.lastIndexOf(selected) : -1

  // 시스템 라이트·다크 모드 전환 시 차트 색을 즉시 다시 읽는다
  useEffect(() => {
    const mq = window.matchMedia?.('(prefers-color-scheme: dark)')
    if (!mq) return
    const onChange = () => setThemeTick((t) => t + 1)
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [])

  // ECharts 초기화 + ResizeObserver 재측정 (폴드 펼치기·접기·분할 화면·회전)
  useEffect(() => {
    if (view !== 'chart' || !el.current) return
    const c = echarts.init(el.current, undefined, { renderer: 'canvas' })
    chart.current = c
    const ro = new ResizeObserver(() => c.resize())
    ro.observe(el.current)
    const zr = c.getZr()
    const onClick = (e: { offsetX: number; offsetY: number }) => {
      const ds = datesRef.current
      if (!ds.length) return
      const pt = c.convertFromPixel({ gridIndex: 0 }, [e.offsetX, e.offsetY]) as number[] | undefined
      if (!pt || !Number.isFinite(pt[0])) return
      const target = new Date(pt[0]).toISOString().slice(0, 10)
      // 가장 가까운 관측일
      let best = -1
      let bestDiff = Infinity
      const tt = new Date(target).getTime()
      ds.forEach((d, i) => {
        const diff = Math.abs(new Date(d).getTime() - tt)
        if (diff < bestDiff) {
          bestDiff = diff
          best = i
        }
      })
      if (best >= 0) onSelectRef.current(ds[best])
    }
    zr.on('click', onClick)
    return () => {
      zr.off('click', onClick)
      ro.disconnect()
      c.dispose()
      chart.current = null
    }
  }, [view])

  useEffect(() => {
    const c = chart.current
    if (!c || view !== 'chart') return
    const ink = cssVar('--color-muted', '#6e6e73')
    const line = cssVar('--color-line', '#d8d8dc')
    const accent = cssVar('--color-thought-line', '#e08600')
    const PALETTE = palette()
    const markLines = [
      ...(compareDates ?? []).filter(Boolean).map((d) => ({ xAxis: d as string, lineStyle: { color: ink, type: 'dashed' as const, width: 1 }, label: { show: false } })),
      ...(referenceLines ?? []).map((r) => ({
        yAxis: r.at,
        lineStyle: { color: ink, type: 'dashed' as const, width: 1, opacity: 0.75 },
        label: { show: true, position: 'insideEndTop' as const, formatter: r.label, color: ink, fontSize: 10 },
      })),
      ...(selected ? [{ xAxis: selected, lineStyle: { color: accent, width: 2, type: 'solid' as const }, label: { show: false } }] : []),
    ]
    const solidCount = visible.filter((s) => !s.dashed).length
    c.setOption(
      {
        animation: false,
        grid: { left: 8, right: 12, top: 14, bottom: 8, containLabel: true },
        xAxis: { type: 'time', axisLine: { lineStyle: { color: line } }, axisLabel: { color: ink, hideOverlap: true, fontSize: 11 }, splitLine: { show: false } },
        yAxis: { type: 'value', scale: true, position: 'right', axisLabel: { color: ink, fontSize: 11 }, splitLine: { lineStyle: { color: line, type: 'dashed' as const, opacity: 0.7 } } },
        series: visible.map((s, i) => ({
          name: s.name,
          type: 'line',
          showSymbol: !s.dashed && s.points.length < 60,
          symbolSize: 5,
          sampling: 'lttb',
          lineStyle: { width: s.dashed ? 1.5 : 2, color: s.color ?? PALETTE[i % PALETTE.length], type: s.dashed ? 'dashed' : 'solid' },
          areaStyle:
            i === 0 && solidCount === 1
              ? {
                  color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
                    { offset: 0, color: withAlpha(s.color ?? PALETTE[0], 0.22) },
                    { offset: 1, color: withAlpha(s.color ?? PALETTE[0], 0) },
                  ]),
                }
              : undefined,
          itemStyle: { color: s.color ?? PALETTE[i % PALETTE.length] },
          data: s.points.map((p) => [p.date, p.value]),
          markLine: i === 0 && markLines.length ? { symbol: 'none', silent: true, data: markLines } : undefined,
          markArea:
            i === 0 && hideAfter
              ? { silent: true, itemStyle: { color: 'rgba(120,120,120,0.12)' }, data: [[{ xAxis: hideAfter }, { xAxis: new Date(Date.parse(hideAfter) + 86400000 * 90).toISOString().slice(0, 10) }]] }
              : undefined,
        })),
      },
      { notMerge: true },
    )
  }, [visible, selected, compareDates, referenceLines, hideAfter, view, themeTick])

  const move = (step: number) => {
    if (!dates.length) return
    const i = selIdx < 0 ? dates.length - 1 : Math.min(dates.length - 1, Math.max(0, selIdx + step))
    onSelect(dates[i])
  }

  const readout = selected
    ? visible.map((s) => {
        const p = [...s.points].reverse().find((x) => x.date <= selected)
        return { s, p, exact: p?.date === selected }
      })
    : []

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
          {visible.map((s, i) => {
            const color = s.color ?? palette()[i % FALLBACK_PALETTE.length]
            return (
              <span key={s.id} className="inline-flex items-center gap-1">
                <span
                  aria-hidden
                  className="inline-block w-4"
                  style={s.dashed ? { borderTop: `2px dashed ${color}`, height: 0 } : { background: color, height: '2px' }}
                />
                {s.name}
              </span>
            )
          })}
          {primary.length > 0 && (
            <span className="num text-muted">
              {primary[0].date} ~ {primary[primary.length - 1].date} · {primary.length}개
            </span>
          )}
        </div>
        <Segmented
          label={`${title} 보기 방식`}
          value={view}
          onChange={setView}
          options={[
            { value: 'chart', label: '차트' },
            { value: 'table', label: '표 보기' },
          ]}
        />
      </div>

      {view === 'chart' ? (
        <div ref={el} className="chart-touch w-full" style={{ height }} role="img" aria-label={`${title} 차트. 아래 버튼이나 표 보기로 값을 읽을 수 있습니다.`} />
      ) : (
        <DataTable series={visible} selected={selected} onSelect={onSelect} />
      )}

      <div className="flex flex-wrap items-center gap-2">
        <Button onClick={() => move(-1)} aria-label="이전 관측치">
          ◀ 이전
        </Button>
        <Button onClick={() => move(1)} aria-label="다음 관측치">
          다음 ▶
        </Button>
        <span className="text-xs text-muted">차트를 탭하면 날짜가 고정됩니다</span>
      </div>

      {selected && (
        <div className="rounded-xl bg-raised p-3 text-sm" aria-live="polite">
          <div className="mb-1 font-semibold">
            선택일 <span className="num">{selected}</span>
          </div>
          <ul className="flex flex-col gap-0.5">
            {readout.map(({ s, p, exact }) => (
              <li key={s.id} className="flex flex-wrap justify-between gap-2">
                <span>{s.name}</span>
                <span className="num font-semibold">
                  {p ? formatValue(p.value, s.unit, s.decimals) : '—'}
                  {p && !exact && <span className="ml-1 text-xs font-normal text-muted">({p.date} 값)</span>}
                  {p?.revised && <span className="ml-1 text-xs font-normal text-warn">정정됨</span>}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}

function DataTable({ series, selected, onSelect }: { series: ChartSeries[]; selected: string | null; onSelect: (d: string) => void }) {
  const [limit, setLimit] = useState(60)
  const allDates = useMemo(() => {
    const set = new Set<string>()
    series.forEach((s) => s.points.forEach((p) => set.add(p.date)))
    return [...set].sort().reverse()
  }, [series])
  const maps = useMemo(() => series.map((s) => new Map(s.points.map((p) => [p.date, p]))), [series])
  return (
    <div className="max-h-[420px] overflow-auto rounded-xl bg-raised">
      {/* 좁은 화면: 넓은 표 대신 항목별 카드 (단위·부호·비교일 함께 표기) */}
      <ul className="divide-y divide-line">
        {allDates.slice(0, limit).map((d) => (
          <li key={d}>
            <button type="button" onClick={() => onSelect(d)} className={cx('tap flex w-full flex-col gap-0.5 px-3 py-2 text-left text-sm', d === selected && 'bg-accent-soft')}>
              <span className="num font-semibold">{d}</span>
              <span className="flex flex-wrap gap-x-4 gap-y-0.5">
                {series.map((s, i) => {
                  const p = maps[i].get(d)
                  return (
                    <span key={s.id} className="text-muted">
                      {s.name}: <span className="num font-semibold text-ink">{p ? formatValue(p.value, s.unit, s.decimals) : '—'}</span>
                      {p?.revised && <span className="ml-1 text-xs text-warn">정정됨</span>}
                      {p?.backfill && <span className="ml-1 text-xs">(연구용 복원)</span>}
                    </span>
                  )
                })}
              </span>
            </button>
          </li>
        ))}
      </ul>
      {allDates.length > limit && (
        <div className="p-2">
          <Button onClick={() => setLimit(limit + 120)} className="w-full">
            더 보기 ({allDates.length - limit}개 남음)
          </Button>
        </div>
      )}
    </div>
  )
}
