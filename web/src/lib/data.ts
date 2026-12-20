// 공개 데이터 로더: 같은 버전의 요약·상세를 모두 검증한 뒤 원자적으로 전환한다 (SPECSHEET §4.4).
// - 앱 파일 캐시(서비스 워커 'gmr-app-*')와 분리된 데이터 캐시 'gmr-data-v1' 사용
// - 개인 정보는 다루지 않는다 (앱은 개인 기록을 저장하지 않는다).
import type { Catalog, ClientSyncState, CrisisWindows, LearningCases, Latest, SeriesFile, SnapshotIndex, Summary } from './types'

export const DATA_BASE = `${import.meta.env.BASE_URL}data/`
const DATA_CACHE = 'gmr-data-v1'
const POINTER_URL = `${DATA_BASE}__last_good__.json`
/** 첫 화면·사례 A 오프라인 완주에 필요한 상세 시계열 (전환 전에 함께 검증) */
export const ESSENTIAL_SERIES = ['dgs10', 'dfii10', 't10yie']

export interface DataBundle {
  latest: Latest
  summary: Summary
  catalog: Catalog
  cases: LearningCases
  syncState: ClientSyncState
  validatedAt: string
  error?: string
}

interface Pointer {
  snapshot_id: string
  decision_at: string
  latest: Latest
  urls: { summary: string; catalog: string; cases: string }
  saved_at: string
}

export class DataError extends Error {
  constructor(public code: string, message?: string) {
    super(message ?? code)
  }
}

const memSeries = new Map<string, SeriesFile>()

// 비공개 모드·저장 공간 부족에서도 검증이 끝난 온라인 자료는 열 수 있어야 한다.
async function withCache<T>(work: (cache: Cache) => Promise<T>): Promise<T | null> {
  try {
    if (typeof caches === 'undefined') return null
    return await work(await caches.open(DATA_CACHE))
  } catch {
    return null
  }
}

export function versioned(rel: string, snapshotId: string): string {
  return `${DATA_BASE}${rel}?v=${encodeURIComponent(snapshotId)}`
}

async function fetchJson<T>(url: string, init?: RequestInit): Promise<{ data: T; body: string }> {
  let res: Response
  try {
    res = await fetch(url, init)
  } catch (e) {
    throw new DataError('network', String(e))
  }
  if (!res.ok) throw new DataError(`http_${res.status}`, url)
  const body = await res.text()
  try {
    return { data: JSON.parse(body) as T, body }
  } catch {
    throw new DataError('invalid_json', url)
  }
}

function validateLatest(l: Latest): void {
  if (!l || typeof l.snapshot_id !== 'string' || !l.snapshot_id.startsWith('snap_') || !l.summary || !Array.isArray(l.series_ids)) {
    throw new DataError('invalid_latest')
  }
}

function validSummary(s: Summary, sid: string): boolean {
  return !!s && s.snapshot_id === sid && Number.isFinite(Date.parse(s.decision_at)) && Array.isArray(s.indicators) && Array.isArray(s.series_ids)
}

function validateBundle(latest: Latest, summary: Summary, catalog: Catalog, cases: LearningCases): void {
  if (!validSummary(summary, latest.snapshot_id) || summary.decision_at !== latest.decision_at ||
      summary.series_ids.length !== latest.series_ids.length || summary.series_ids.some((id) => !latest.series_ids.includes(id))) {
    throw new DataError('summary_snapshot_mismatch')
  }
  if (!Array.isArray(catalog.indicators) || !Array.isArray(cases.cases) || !Array.isArray(cases.indicator_questions)) {
    throw new DataError('invalid_reference')
  }
}

function validSeries(file: SeriesFile, id: string, sid: string, at: string, allowNewer = false): boolean {
  if (!file || file.indicator_id !== id || !file.snapshot_id || !Array.isArray(file.rows) || !file.rows.length) return false
  const cutoff = Date.parse(file.decision_at)
  if (!Number.isFinite(cutoff)) return false
  if (file.snapshot_id === sid ? cutoff !== Date.parse(at) : !(allowNewer && cutoff > Date.parse(at))) return false
  return file.rows.every((row) => Array.isArray(row) && /^\d{4}-\d{2}-\d{2}$/.test(row[0]) &&
    Number.isFinite(row[1]) && Date.parse(row[2]) <= cutoff && (row[3] === 0 || row[3] === 1))
}

async function cachePut(cache: Cache, url: string, body: string): Promise<void> {
  await cache.put(url, new Response(body, { headers: { 'Content-Type': 'application/json' } }))
}

async function cacheGet<T>(url: string): Promise<T | null> {
  return withCache(async (cache) => {
    const hit = await cache.match(url)
    return hit ? (await hit.json()) as T : null
  })
}

/** 네트워크에서 최신 스냅샷을 받아 요약·카탈로그·질문·필수 상세를 모두 검증한 뒤에만 캐시 포인터를 교체 */
export async function loadFromNetwork(): Promise<DataBundle> {
  const { data: latest } = await fetchJson<Latest>(`${DATA_BASE}latest.json`, { cache: 'no-store' })
  validateLatest(latest)
  const sid = latest.snapshot_id
  const urls = {
    summary: versioned(latest.summary, sid),
    catalog: versioned('catalog.json', sid),
    cases: versioned('learning_cases.json', sid),
  }
  const [s, c, k] = await Promise.all([
    fetchJson<Summary>(urls.summary),
    fetchJson<Catalog>(urls.catalog),
    fetchJson<LearningCases>(urls.cases),
  ])
  validateBundle(latest, s.data, c.data, k.data)
  const essentials = ESSENTIAL_SERIES.filter((id) => latest.series_ids.includes(id))
  const series = await Promise.all(essentials.map((id) => fetchJson<SeriesFile>(versioned(`series/${id}.json`, sid))))
  if (series.some((x, i) => !validSeries(x.data, essentials[i], sid, latest.decision_at))) throw new DataError('series_snapshot_mismatch')

  // ---- 모두 검증됨: 캐시에 쓰고 마지막에 포인터 교체 ----
  await withCache(async (cache) => {
    await cachePut(cache, urls.summary, s.body)
    await cachePut(cache, urls.catalog, c.body)
    await cachePut(cache, urls.cases, k.body)
    await Promise.all(series.map((x, i) => cachePut(cache, versioned(`series/${essentials[i]}.json`, sid), x.body)))
    const pointer: Pointer = { snapshot_id: sid, decision_at: latest.decision_at, latest, urls, saved_at: new Date().toISOString() }
    await cachePut(cache, POINTER_URL, JSON.stringify(pointer))
    await pruneCache(cache, sid)
  })
  for (const key of memSeries.keys()) if (!key.startsWith(`${sid}:`)) memSeries.delete(key)
  series.forEach((x, i) => memSeries.set(`${sid}:${essentials[i]}`, x.data))
  return { latest, summary: s.data, catalog: c.data, cases: k.data, syncState: 'online_fresh', validatedAt: new Date().toISOString() }
}

async function pruneCache(cache: Cache, sid: string): Promise<void> {
  const keys = await cache.keys()
  await Promise.all(
    keys
      .filter((req) => {
        if (req.url.endsWith('__last_good__.json')) return false
        const v = new URL(req.url).searchParams.get('v')
        return v !== sid
      })
      .map((req) => cache.delete(req)),
  )
}

export async function loadFromCache(): Promise<Omit<DataBundle, 'syncState'> | null> {
  const pointer = await cacheGet<Pointer>(POINTER_URL)
  if (!pointer) return null
  const [summary, catalog, cases] = await Promise.all([
    cacheGet<Summary>(pointer.urls.summary),
    cacheGet<Catalog>(pointer.urls.catalog),
    cacheGet<LearningCases>(pointer.urls.cases),
  ])
  if (!summary || !catalog || !cases || summary.snapshot_id !== pointer.snapshot_id) return null
  validateLatest(pointer.latest)
  validateBundle(pointer.latest, summary, catalog, cases)
  return { latest: pointer.latest, summary, catalog, cases, validatedAt: pointer.saved_at }
}

/** 앱 시작·포그라운드 복귀 시 호출. 실패하면 마지막 정상 자료 + 상태(오프라인/갱신 실패). */
export async function refreshData(): Promise<DataBundle | { syncState: 'no_cache'; error: string }> {
  try {
    return await loadFromNetwork()
  } catch (e) {
    const err = e instanceof DataError ? e.code : String(e)
    const cached = await loadFromCache().catch(() => null)
    if (cached) {
      const offline = typeof navigator !== 'undefined' && navigator.onLine === false
      return { ...cached, syncState: offline ? 'offline_cached' : 'refresh_failed', error: err }
    }
    return { syncState: 'no_cache', error: err }
  }
}

/**
 * 상세 시계열 지연 로드. 새 배포 후 같은 경로가 더 최신 파일을 돌려주면(append-only 상위 집합)
 * decision_at 이 현재 스냅샷 이상인지 확인하고 사용한다 — 화면은 항상 현재 스냅샷의 decision_at 으로 시점 선택.
 */
export async function getSeries(id: string, snapshotId: string, decisionAt: string): Promise<SeriesFile> {
  const key = `${snapshotId}:${id}`
  const mem = memSeries.get(key)
  if (mem) return mem
  const url = versioned(`series/${id}.json`, snapshotId)
  const cached = await cacheGet<SeriesFile>(url)
  if (cached && validSeries(cached, id, snapshotId, decisionAt, true)) {
    memSeries.set(key, cached)
    return cached
  }
  const { data, body } = await fetchJson<SeriesFile>(url)
  if (!validSeries(data, id, snapshotId, decisionAt, true)) throw new DataError('series_snapshot_mismatch')
  memSeries.set(key, data)
  await withCache((cache) => cachePut(cache, url, body))
  return data
}

export async function fetchSnapshotIndex(): Promise<SnapshotIndex> {
  const { data } = await fetchJson<SnapshotIndex>(`${DATA_BASE}snapshots/index.json`, { cache: 'no-store' })
  return data
}

/** 공개 질문 링크의 과거 스냅샷 요약. 보관 만료면 null. */
export async function getSnapshotSummary(snapshotId: string, current: DataBundle): Promise<Summary | null> {
  if (snapshotId === current.summary.snapshot_id) return current.summary
  const url = versioned(`snapshots/${snapshotId}/summary.json`, snapshotId)
  const cached = await cacheGet<Summary>(url)
  if (cached && validSummary(cached, snapshotId)) return cached
  try {
    const index = await fetchSnapshotIndex()
    if (!index.snapshots.some((s) => s.snapshot_id === snapshotId)) return null
    const { data, body } = await fetchJson<Summary>(url)
    if (!validSummary(data, snapshotId)) return null
    await withCache((cache) => cachePut(cache, url, body))
    return data
  } catch {
    return null
  }
}

let crisisCache: CrisisWindows | null = null
export async function getCrisisWindows(snapshotId: string): Promise<CrisisWindows> {
  if (crisisCache) return crisisCache
  const url = versioned('crisis_windows.json', snapshotId)
  const cached = await cacheGet<CrisisWindows>(url)
  if (cached) return (crisisCache = cached)
  const { data, body } = await fetchJson<CrisisWindows>(url)
  await withCache((cache) => cachePut(cache, url, body))
  return (crisisCache = data)
}

export function _resetMemoryForTests(): void {
  memSeries.clear()
  crisisCache = null
}
