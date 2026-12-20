// 화면 배치 컴포넌트와 분리된 상태 스토어 (SPECSHEET §4.2: 펼치기·접기·잠금·재실행 시 이어가기)
import { useSyncExternalStore } from 'react'
import { refreshData, type DataBundle } from './data'
import type { ClientSyncState } from './types'

export interface AppState {
  bundle: DataBundle | null
  syncState: ClientSyncState | 'loading'
  error: string | null
  /** 보관 중인 새 스냅샷 (자동 전환 보류 시) */
  pending: DataBundle | null
  holdSwitch: number
  lastCheckedAt: string | null
  swUpdateReady: boolean
}

let state: AppState = {
  bundle: null,
  syncState: 'loading',
  error: null,
  pending: null,
  holdSwitch: 0,
  lastCheckedAt: null,
  swUpdateReady: false,
}
const listeners = new Set<() => void>()

function set(patch: Partial<AppState>) {
  state = { ...state, ...patch }
  listeners.forEach((l) => l())
}

export function getState(): AppState {
  return state
}

export function useApp(): AppState {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => state,
    () => state,
  )
}

let inflight: Promise<void> | null = null

/** 앱 시작·포그라운드 복귀·재연결 시 호출. 작성 중 화면은 강제로 바꾸지 않는다. */
export function refresh(): Promise<void> {
  if (inflight) return inflight
  inflight = (async () => {
    const r = await refreshData()
    const checked = new Date().toISOString()
    if ('latest' in r) {
      const current = state.bundle
      const isNew = !current || current.summary.snapshot_id !== r.summary.snapshot_id
      if (current && isNew && state.holdSwitch > 0 && r.syncState === 'online_fresh') {
        set({ pending: r, syncState: r.syncState, error: r.error ?? null, lastCheckedAt: checked })
      } else if (isNew || !current) {
        set({ bundle: r, pending: null, syncState: r.syncState, error: r.error ?? null, lastCheckedAt: checked })
      } else {
        set({ syncState: r.syncState, error: r.error ?? null, lastCheckedAt: checked, bundle: { ...current, syncState: r.syncState } })
      }
    } else {
      const offline = typeof navigator !== 'undefined' && navigator.onLine === false
      if (state.bundle) {
        const nextSync: ClientSyncState = offline ? 'offline_cached' : 'refresh_failed'
        set({ syncState: nextSync, error: r.error, lastCheckedAt: checked, bundle: { ...state.bundle, syncState: nextSync } })
      } else {
        set({ syncState: 'no_cache', error: r.error, lastCheckedAt: checked })
      }
    }
  })().finally(() => {
    inflight = null
  })
  return inflight
}

export function applyPending(): void {
  if (state.pending) set({ bundle: state.pending, pending: null })
}

/** 초안 작성 화면이 열려 있는 동안 데이터 자동 전환 보류 */
export function holdDataSwitch(): () => void {
  set({ holdSwitch: state.holdSwitch + 1 })
  return () => set({ holdSwitch: Math.max(0, state.holdSwitch - 1) })
}

export function setSwUpdateReady(v: boolean): void {
  set({ swUpdateReady: v })
}

// ---- UI 상태 (기간·읽기 깊이·고정한 날짜·안내 닫음 등) : localStorage ----
// 개인 기록은 저장하지 않는다. 화면 설정만 이 기기 브라우저에 남긴다.
const UI_PREFIX = 'gmr-ui:'
const uiCache = new Map<string, unknown>()

function readUi<T>(key: string): T | undefined {
  if (uiCache.has(key)) return uiCache.get(key) as T
  try {
    const raw = window.localStorage.getItem(UI_PREFIX + key)
    if (raw === null) return undefined
    const v = JSON.parse(raw) as T
    uiCache.set(key, v)
    return v
  } catch {
    return undefined
  }
}

export async function loadUi<T>(key: string, fallback: T): Promise<T> {
  const v = readUi<T>(key)
  return v === undefined ? fallback : v
}

export function saveUi(key: string, value: unknown): void {
  uiCache.set(key, value)
  try {
    window.localStorage.setItem(UI_PREFIX + key, JSON.stringify(value))
  } catch {
    /* 저장 공간 부족·비공개 모드: 이번 실행 동안만 유지 */
  }
}

export function peekUi<T>(key: string): T | undefined {
  return readUi<T>(key)
}
