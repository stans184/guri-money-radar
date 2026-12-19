import { useEffect, useMemo, useState } from 'react'
import { getSeries } from './data'
import { seriesAsOf, type Point } from './compute'
import { useApp } from './store'
import type { CatalogIndicator, DataCard, IndicatorCard, SeriesFile } from './types'

export interface SeriesState {
  points: Record<string, Point[]>
  files: Record<string, SeriesFile>
  loading: boolean
  errors: Record<string, string>
}

/** 현재 번들의 상세 시계열을 지연 로드하고 decisionAt 기준으로 시점 선택한다. */
export function useSeries(ids: string[], decisionAt?: string | null): SeriesState {
  const app = useApp()
  const b = app.bundle
  const key = ids.join(',')
  const [state, setState] = useState<SeriesState>({ points: {}, files: {}, loading: true, errors: {} })
  useEffect(() => {
    if (!b) return
    let alive = true
    const asOf = decisionAt ?? b.summary.decision_at
    const available = ids.filter((id) => b.summary.series_ids.includes(id))
    setState((s) => ({ ...s, loading: true }))
    Promise.allSettled(available.map((id) => getSeries(id, b.summary.snapshot_id, b.summary.decision_at))).then((res) => {
      if (!alive) return
      const points: Record<string, Point[]> = {}
      const files: Record<string, SeriesFile> = {}
      const errors: Record<string, string> = {}
      res.forEach((r, i) => {
        const id = available[i]
        if (r.status === 'fulfilled') {
          files[id] = r.value
          points[id] = seriesAsOf(r.value, asOf)
        } else {
          errors[id] = navigator.onLine === false ? '오프라인 — 이 자료는 아직 이 기기에 저장되지 않았습니다' : String((r.reason as Error)?.message ?? r.reason)
        }
      })
      ids.filter((id) => !available.includes(id)).forEach((id) => (errors[id] = 'not_in_snapshot'))
      setState({ points, files, loading: false, errors })
    })
    return () => {
      alive = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [b?.summary.snapshot_id, key, decisionAt])
  return state
}

export function useCatalogMap(): Map<string, CatalogIndicator> {
  const b = useApp().bundle
  return useMemo(() => new Map((b?.catalog.indicators ?? []).map((i) => [i.id, i])), [b?.catalog])
}

export function useCards(): Map<string, IndicatorCard> {
  const b = useApp().bundle
  return useMemo(() => new Map((b?.summary.indicators ?? []).map((c) => [c.id, c])), [b?.summary])
}

export function isDataCard(c: IndicatorCard | undefined): c is DataCard {
  return !!c && c.card_kind === 'data' && (c as DataCard).current_value !== undefined
}
