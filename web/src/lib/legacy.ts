// 이전 버전이 이 기기 IndexedDB('gmr-journal')에 남긴 기록.
// 앱은 더 이상 기록을 저장하지 않는다. 남아 있으면 설정에서 한 번 파일로 내보내거나 지울 수 있게만 한다.
// 없는 저장소는 새로 만들지 않는다 (열어 보다가 생성되면 즉시 취소).
export const LEGACY_DB = 'gmr-journal'
const RECORD_STORES = ['entries', 'selfchecks', 'drafts'] as const

export interface LegacySummary {
  entries: number
  selfchecks: number
  drafts: number
}

function openExisting(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    if (typeof indexedDB === 'undefined') return resolve(null)
    let req: IDBOpenDBRequest
    try {
      req = indexedDB.open(LEGACY_DB)
    } catch {
      return resolve(null)
    }
    req.onupgradeneeded = () => {
      // 저장소가 없었다는 뜻: 만들지 않고 취소한다
      req.transaction?.abort()
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = (e) => {
      e.preventDefault()
      resolve(null)
    }
    req.onblocked = () => resolve(null)
  })
}

function requestValue<T>(r: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    r.onsuccess = () => resolve(r.result)
    r.onerror = () => reject(r.error)
  })
}

async function withDb<T>(fn: (db: IDBDatabase, stores: string[]) => Promise<T>): Promise<T | null> {
  const db = await openExisting()
  if (!db) return null
  try {
    return await fn(db, Array.from(db.objectStoreNames))
  } finally {
    db.close()
  }
}

/** 남은 이전 기록 수. 저장소가 없으면 null */
export async function legacySummary(): Promise<LegacySummary | null> {
  return withDb(async (db, stores) => {
    const out: LegacySummary = { entries: 0, selfchecks: 0, drafts: 0 }
    for (const name of RECORD_STORES) {
      if (!stores.includes(name)) continue
      out[name] = await requestValue(db.transaction(name, 'readonly').objectStore(name).count())
    }
    return out
  })
}

export function hasLegacyRecords(s: LegacySummary | null): boolean {
  return !!s && s.entries + s.selfchecks + s.drafts > 0
}

/** 이전 기록 전체를 JSON 글로 (파일 저장용) */
export async function exportLegacy(now = new Date()): Promise<string | null> {
  return withDb(async (db, stores) => {
    const data: Record<string, unknown[]> = {}
    for (const name of RECORD_STORES) {
      data[name] = stores.includes(name) ? await requestValue(db.transaction(name, 'readonly').objectStore(name).getAll()) : []
    }
    return JSON.stringify(
      {
        format: 'guri-money-radar-legacy-records',
        exported_at: now.toISOString(),
        note: '이전 버전에서 이 기기에 저장했던 일지·자기 점검·초안입니다. 현재 앱은 기록을 저장하거나 가져오지 않습니다.',
        ...data,
      },
      null,
      2,
    )
  })
}

export function deleteLegacy(): Promise<boolean> {
  return new Promise((resolve) => {
    if (typeof indexedDB === 'undefined') return resolve(false)
    const req = indexedDB.deleteDatabase(LEGACY_DB)
    req.onsuccess = () => resolve(true)
    req.onerror = () => resolve(false)
    req.onblocked = () => resolve(false)
  })
}
