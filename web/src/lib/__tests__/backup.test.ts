// AC-19: 빈 환경에 같은 백업을 두 번 가져와도 중복 없음, 손상 파일은 기존 기록 불변
import { beforeEach, describe, expect, it } from 'vitest'
import { indexedDB } from 'fake-indexeddb'
import { buildBackup, importBackup, parseBackup, BackupError } from '../backup'
import { DB_NAME, _resetDbForTests, listEntries, putEntry, db } from '../db'
import { emptyHypotheses, type JournalEntry, type SelfCheck } from '../journal'

function entry(id: string, reviews: JournalEntry['reviews'] = []): JournalEntry {
  return {
    id,
    schema_version: 1,
    kind: 'case',
    case_id: 'case_a_rates',
    created_at: '2099-10-14T00:00:00.000Z',
    updated_at: '2099-10-14T00:00:00.000Z',
    observation: { snapshot_id: 'snap_20991014T073000KST', decision_at: '2099-10-14T07:30:00+09:00', indicator_ids: ['dgs10'], period: '4w', compare_dates: [], sources: [], rule_version: '2.0.0', evidence_snapshot: { indicators: [] }, reproduction_limited: false, attached_at: '2099-10-14T00:00:00.000Z' },
    initial_thought: { question_id: 'case_a_rates', custom_question: null, question_text: 'Q', text: `생각 ${id}`, is_unsure: false, open_questions: [], written_at: '2099-10-14T00:00:00.000Z' },
    hypotheses: emptyHypotheses(),
    reviews,
  }
}

const review = (id: string, at: string): JournalEntry['reviews'][number] => ({
  id,
  reviewed_at: at,
  new_snapshot_id: 'snap_20991015T073000KST',
  new_decision_at: '2099-10-15T07:30:00+09:00',
  change_type: 'new_release',
  what_changed: 'w',
  decision_update: 'keep',
  market_outcome_note: '',
  explanation_evidence_note: '',
  reason: 'r',
  remaining_questions: '',
  revisions_detected: [],
  new_evidence: [],
})

const selfcheck: SelfCheck = { id: 'sc1', label: '첫 사용', case_text: '', created_at: '2099-10-14T00:00:00.000Z', answers: { measurement: 'a', facts_vs_inference: 'b', alternatives: 'c', revision: 'd' } }

async function wipe() {
  const d = await db()
  d.close()
  _resetDbForTests()
  await new Promise<void>((res, rej) => {
    const r = indexedDB.deleteDatabase(DB_NAME)
    r.onsuccess = () => res()
    r.onerror = () => rej(r.error)
  })
}

describe('personal backup (AC-19)', () => {
  beforeEach(async () => {
    await wipe()
  })

  it('restores originals and review links; importing twice creates no duplicates', async () => {
    const file = await buildBackup([entry('entry_a', [review('review_1', '2099-10-16T00:00:00.000Z')]), entry('entry_b')], [selfcheck])
    const text = JSON.stringify(file)
    const r1 = await importBackup(text)
    expect(r1).toMatchObject({ added: 2, merged_reviews: 0, unchanged: 0, selfchecks_added: 1 })
    const r2 = await importBackup(text)
    expect(r2).toMatchObject({ added: 0, merged_reviews: 0, unchanged: 2, selfchecks_added: 0 })
    const all = await listEntries()
    expect(all.map((e) => e.id).sort()).toEqual(['entry_a', 'entry_b'])
    const a = all.find((e) => e.id === 'entry_a')!
    expect(a.reviews.map((r) => r.id)).toEqual(['review_1'])
    expect(a.initial_thought.text).toBe('생각 entry_a')
  })

  it('merges new reviews from another device without rewriting the original', async () => {
    await putEntry(entry('entry_a', [review('review_1', '2099-10-16T00:00:00.000Z')]))
    const other = await buildBackup([entry('entry_a', [review('review_1', '2099-10-16T00:00:00.000Z'), review('review_2', '2099-10-20T00:00:00.000Z')])], [])
    const r = await importBackup(JSON.stringify(other))
    expect(r.merged_reviews).toBe(1)
    const [a] = await listEntries()
    expect(a.reviews.map((x) => x.id)).toEqual(['review_1', 'review_2'])
  })

  it('rejects corrupted files and leaves existing records unchanged', async () => {
    await putEntry(entry('entry_keep'))
    const file = await buildBackup([entry('entry_new')], [])
    const tampered = { ...file, entries: [{ ...file.entries[0], initial_thought: { ...file.entries[0].initial_thought, text: '변조' } }] }
    await expect(importBackup(JSON.stringify(tampered))).rejects.toMatchObject({ code: 'checksum_mismatch' })
    await expect(importBackup('{"format":"x"}')).rejects.toBeInstanceOf(BackupError)
    await expect(importBackup('not json')).rejects.toMatchObject({ code: 'not_json' })
    const truncated = JSON.stringify(file).slice(0, 120)
    await expect(importBackup(truncated)).rejects.toMatchObject({ code: 'not_json' })
    const all = await listEntries()
    expect(all.map((e) => e.id)).toEqual(['entry_keep'])
  })

  it('validates entry structure before writing anything', async () => {
    const file = await buildBackup([entry('entry_ok')], [])
    const bad = { ...file, entries: [...file.entries, { id: 'x' }], entry_count: 2 }
    await expect(parseBackup(JSON.stringify(bad))).rejects.toMatchObject({ code: 'invalid_entry' })
    expect(await listEntries()).toEqual([])
  })
})
