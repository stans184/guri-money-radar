// 개인 기록 저장소: 각 기기 브라우저(또는 홈 화면 앱)의 IndexedDB.
// 저장소·Actions·공개 JSON·URL·분석 로그로 전송하지 않는다 (SPECSHEET §4.3).
import { openDB, type DBSchema, type IDBPDatabase } from 'idb'
import type { JournalEntry, SelfCheck } from './journal'

export const DB_NAME = 'gmr-journal'
export const DB_VERSION = 1

interface GmrDB extends DBSchema {
  entries: { key: string; value: JournalEntry; indexes: { by_created: string; by_case: string } }
  drafts: { key: string; value: { key: string; value: unknown; updated_at: string } }
  ui: { key: string; value: { key: string; value: unknown; updated_at: string } }
  selfchecks: { key: string; value: SelfCheck }
}

let dbPromise: Promise<IDBPDatabase<GmrDB>> | null = null

export function db(): Promise<IDBPDatabase<GmrDB>> {
  if (!dbPromise) {
    dbPromise = openDB<GmrDB>(DB_NAME, DB_VERSION, {
      upgrade(d) {
        const entries = d.createObjectStore('entries', { keyPath: 'id' })
        entries.createIndex('by_created', 'created_at')
        entries.createIndex('by_case', 'case_id')
        d.createObjectStore('drafts', { keyPath: 'key' })
        d.createObjectStore('ui', { keyPath: 'key' })
        d.createObjectStore('selfchecks', { keyPath: 'id' })
      },
      blocking() {
        // 다른 탭에서 새 버전 DB를 열려고 하면 연결을 닫아 업그레이드를 막지 않는다
        dbPromise?.then((x) => x.close())
        dbPromise = null
      },
    })
  }
  return dbPromise
}

export function _resetDbForTests(): void {
  dbPromise = null
}

export async function listEntries(): Promise<JournalEntry[]> {
  const all = await (await db()).getAll('entries')
  return all.sort((a, b) => b.created_at.localeCompare(a.created_at))
}

export async function getEntry(id: string): Promise<JournalEntry | undefined> {
  return (await db()).get('entries', id)
}

/** 트랜잭션 완료까지 기다린 뒤에만 성공을 반환한다 (저장 실패 시 성공 표시 금지). */
export async function putEntry(entry: JournalEntry): Promise<void> {
  const d = await db()
  const tx = d.transaction('entries', 'readwrite')
  await tx.store.put(entry)
  await tx.done
}

export async function deleteEntry(id: string): Promise<void> {
  const d = await db()
  const tx = d.transaction('entries', 'readwrite')
  await tx.store.delete(id)
  await tx.done
}

export async function getDraft<T>(key: string): Promise<T | undefined> {
  const r = await (await db()).get('drafts', key)
  return r?.value as T | undefined
}

export async function putDraft(key: string, value: unknown): Promise<void> {
  const d = await db()
  const tx = d.transaction('drafts', 'readwrite')
  await tx.store.put({ key, value, updated_at: new Date().toISOString() })
  await tx.done
}

export async function deleteDraft(key: string): Promise<void> {
  await (await db()).delete('drafts', key)
}

export async function getUi<T>(key: string): Promise<T | undefined> {
  const r = await (await db()).get('ui', key)
  return r?.value as T | undefined
}

export async function putUi(key: string, value: unknown): Promise<void> {
  await (await db()).put('ui', { key, value, updated_at: new Date().toISOString() })
}

export async function listSelfChecks(): Promise<SelfCheck[]> {
  const all = await (await db()).getAll('selfchecks')
  return all.sort((a, b) => a.created_at.localeCompare(b.created_at))
}

export async function putSelfCheck(s: SelfCheck): Promise<void> {
  const d = await db()
  const tx = d.transaction('selfchecks', 'readwrite')
  await tx.store.put(s)
  await tx.done
}

export async function deleteSelfCheck(id: string): Promise<void> {
  await (await db()).delete('selfchecks', id)
}

/** 브라우저에 영구 저장을 요청한다 (저장 공간 회수 위험 완화, 보장 아님). */
export async function requestPersistence(): Promise<boolean | null> {
  try {
    if (navigator.storage?.persist) return await navigator.storage.persist()
  } catch {
    /* ignore */
  }
  return null
}
