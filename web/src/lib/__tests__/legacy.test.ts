// 이전 버전 기록: 없으면 저장소를 새로 만들지 않고, 있으면 내보내기·삭제만 가능
import { afterEach, describe, expect, it } from 'vitest'
import { deleteLegacy, exportLegacy, hasLegacyRecords, LEGACY_DB, legacySummary } from '../legacy'

function seed(entries: { id: string; text: string }[]): Promise<void> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(LEGACY_DB, 1)
    req.onupgradeneeded = () => {
      const d = req.result
      d.createObjectStore('entries', { keyPath: 'id' })
      d.createObjectStore('drafts', { keyPath: 'key' })
      d.createObjectStore('ui', { keyPath: 'key' })
      d.createObjectStore('selfchecks', { keyPath: 'id' })
    }
    req.onsuccess = () => {
      const d = req.result
      const tx = d.transaction('entries', 'readwrite')
      entries.forEach((e) => tx.objectStore('entries').put(e))
      tx.oncomplete = () => {
        d.close()
        resolve()
      }
      tx.onerror = () => reject(tx.error)
    }
    req.onerror = () => reject(req.error)
  })
}

async function dbNames(): Promise<string[]> {
  return (await indexedDB.databases()).map((d) => d.name ?? '')
}

afterEach(async () => {
  await deleteLegacy()
})

describe('legacy on-device records', () => {
  it('does not create the old database when it is absent', async () => {
    expect(await legacySummary()).toBeNull()
    expect(await dbNames()).not.toContain(LEGACY_DB)
    expect(hasLegacyRecords(null)).toBe(false)
  })

  it('counts, exports and deletes old records', async () => {
    await seed([
      { id: 'e1', text: '첫 기록' },
      { id: 'e2', text: '두 번째' },
    ])
    const s = await legacySummary()
    expect(s).toEqual({ entries: 2, selfchecks: 0, drafts: 0 })
    expect(hasLegacyRecords(s)).toBe(true)
    const json = JSON.parse((await exportLegacy(new Date('2026-12-20T00:00:00Z')))!)
    expect(json.format).toBe('guri-money-radar-legacy-records')
    expect(json.entries.map((e: { id: string }) => e.id).sort()).toEqual(['e1', 'e2'])
    expect(await deleteLegacy()).toBe(true)
    expect(await legacySummary()).toBeNull()
  })
})
