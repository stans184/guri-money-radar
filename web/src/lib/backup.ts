// 개인 백업 파일 내보내기·가져오기 (SPECSHEET §4.3, AC-19)
// - 버전이 명시된 파일, 체크섬으로 손상 차단
// - 모든 검증을 마친 뒤 단일 트랜잭션으로 반영 (실패 시 기존 기록 불변)
// - 멱등 복원: 같은 파일을 두 번 가져와도 중복 생성 없음
import { db } from './db'
import type { JournalEntry, Review, SelfCheck } from './journal'

export const BACKUP_FORMAT = 'guri-money-radar-journal-backup'
export const BACKUP_VERSION = 1

export interface BackupFile {
  format: typeof BACKUP_FORMAT
  format_version: number
  app_version: string
  exported_at: string
  entry_count: number
  selfcheck_count: number
  checksum: string
  entries: JournalEntry[]
  selfchecks: SelfCheck[]
}

export interface ImportReport {
  added: number
  merged_reviews: number
  unchanged: number
  conflicts: number
  selfchecks_added: number
}

export class BackupError extends Error {
  constructor(public code: string, message?: string) {
    super(message ?? code)
  }
}

/** 키 순서를 고정한 직렬화 (체크섬 재현성) */
export function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`
  if (value && typeof value === 'object') {
    const keys = Object.keys(value as Record<string, unknown>).filter((k) => (value as Record<string, unknown>)[k] !== undefined).sort()
    return `{${keys.map((k) => `${JSON.stringify(k)}:${canonical((value as Record<string, unknown>)[k])}`).join(',')}}`
  }
  return JSON.stringify(value)
}

async function sha256(text: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('')
}

export async function checksumOf(entries: JournalEntry[], selfchecks: SelfCheck[]): Promise<string> {
  return 'sha256:' + (await sha256(canonical({ entries, selfchecks })))
}

export async function buildBackup(entries: JournalEntry[], selfchecks: SelfCheck[], appVersion = '2.0.0'): Promise<BackupFile> {
  return {
    format: BACKUP_FORMAT,
    format_version: BACKUP_VERSION,
    app_version: appVersion,
    exported_at: new Date().toISOString(),
    entry_count: entries.length,
    selfcheck_count: selfchecks.length,
    checksum: await checksumOf(entries, selfchecks),
    entries,
    selfchecks,
  }
}

export async function exportBackup(): Promise<BackupFile> {
  const d = await db()
  const [entries, selfchecks] = await Promise.all([d.getAll('entries'), d.getAll('selfchecks')])
  entries.sort((a, b) => a.created_at.localeCompare(b.created_at))
  return buildBackup(entries, selfchecks)
}

const isStr = (v: unknown): v is string => typeof v === 'string'
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)

function validateEntry(e: unknown, i: number): asserts e is JournalEntry {
  const fail: (why: string) => never = (why) => {
    throw new BackupError('invalid_entry', `entries[${i}]: ${why}`)
  }
  if (!isObj(e)) fail('not an object')
  const x = e as Record<string, unknown>
  if (!isStr(x.id) || !x.id) fail('id')
  if (x.schema_version !== 1) fail('schema_version')
  if (!isStr(x.created_at) || Number.isNaN(Date.parse(x.created_at))) fail('created_at')
  if (!isObj(x.observation) || !isStr((x.observation as Record<string, unknown>).snapshot_id)) fail('observation')
  if (!isObj(x.initial_thought) || !isStr((x.initial_thought as Record<string, unknown>).text)) fail('initial_thought')
  if (!isObj(x.hypotheses)) fail('hypotheses')
  if (!Array.isArray(x.reviews)) fail('reviews')
  for (const r of x.reviews as unknown[]) {
    if (!isObj(r) || !isStr(r.id) || !isStr(r.reviewed_at) || !isStr(r.decision_update)) fail('review')
    if (!['keep', 'revise', 'retract', 'hold'].includes(r.decision_update as string)) fail('review.decision_update')
  }
}

function validateSelfCheck(s: unknown, i: number): asserts s is SelfCheck {
  if (!isObj(s) || !isStr(s.id) || !isStr(s.created_at) || !isObj(s.answers)) throw new BackupError('invalid_selfcheck', `selfchecks[${i}]`)
}

/** 파일 내용을 파싱·검증한다. 하나라도 실패하면 예외 (기존 기록 변경 없음). */
export async function parseBackup(text: string): Promise<BackupFile> {
  let data: unknown
  try {
    data = JSON.parse(text)
  } catch {
    throw new BackupError('not_json', '백업 파일이 JSON 형식이 아닙니다')
  }
  if (!isObj(data) || data.format !== BACKUP_FORMAT) throw new BackupError('wrong_format', 'Guri Money Radar 백업 파일이 아닙니다')
  if (data.format_version !== BACKUP_VERSION) throw new BackupError('unsupported_version', `지원하지 않는 백업 버전: ${String(data.format_version)}`)
  if (!Array.isArray(data.entries) || !Array.isArray(data.selfchecks ?? [])) throw new BackupError('invalid_structure')
  const entries = data.entries as unknown[]
  const selfchecks = (data.selfchecks ?? []) as unknown[]
  entries.forEach(validateEntry)
  selfchecks.forEach(validateSelfCheck)
  const ids = new Set<string>()
  for (const e of entries as JournalEntry[]) {
    if (ids.has(e.id)) throw new BackupError('duplicate_id', e.id)
    ids.add(e.id)
  }
  if (data.entry_count !== entries.length) throw new BackupError('count_mismatch', '항목 수가 일치하지 않습니다 (손상된 파일)')
  const sum = await checksumOf(entries as JournalEntry[], selfchecks as SelfCheck[])
  if (sum !== data.checksum) throw new BackupError('checksum_mismatch', '체크섬이 일치하지 않습니다 (손상된 파일)')
  return data as unknown as BackupFile
}

function mergeReviews(existing: Review[], incoming: Review[]): { merged: Review[]; added: number } {
  const ids = new Set(existing.map((r) => r.id))
  const add = incoming.filter((r) => !ids.has(r.id))
  const merged = [...existing, ...add].sort((a, b) => a.reviewed_at.localeCompare(b.reviewed_at))
  return { merged, added: add.length }
}

/** 검증된 백업을 단일 트랜잭션으로 멱등 반영한다. */
export async function importBackup(text: string): Promise<ImportReport> {
  const file = await parseBackup(text)
  const d = await db()
  const tx = d.transaction(['entries', 'selfchecks'], 'readwrite')
  const store = tx.objectStore('entries')
  const report: ImportReport = { added: 0, merged_reviews: 0, unchanged: 0, conflicts: 0, selfchecks_added: 0 }
  try {
    for (const incoming of file.entries) {
      const existing = await store.get(incoming.id)
      if (!existing) {
        await store.put(incoming)
        report.added += 1
        continue
      }
      // 최초 기록(관찰·첫 생각)은 기존 것을 보존. 다르면 충돌로 집계만 한다.
      if (canonical(existing.observation) !== canonical(incoming.observation) || canonical(existing.initial_thought) !== canonical(incoming.initial_thought)) {
        report.conflicts += 1
      }
      const { merged, added } = mergeReviews(existing.reviews, incoming.reviews)
      if (added > 0) {
        await store.put({ ...existing, reviews: merged, updated_at: merged[merged.length - 1].reviewed_at })
        report.merged_reviews += added
      } else {
        report.unchanged += 1
      }
    }
    const sc = tx.objectStore('selfchecks')
    for (const s of file.selfchecks ?? []) {
      if (!(await sc.get(s.id))) {
        await sc.put(s)
        report.selfchecks_added += 1
      }
    }
    await tx.done
  } catch (e) {
    try {
      tx.abort()
    } catch {
      /* already finished */
    }
    throw e instanceof BackupError ? e : new BackupError('write_failed', String(e))
  }
  return report
}

export function backupFileName(now = new Date()): string {
  const stamp = now.toISOString().slice(0, 19).replace(/[-:T]/g, '')
  return `guri-money-radar-backup-${stamp}.json`
}
