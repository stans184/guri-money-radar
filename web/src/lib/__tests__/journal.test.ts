import { beforeEach, describe, expect, it } from 'vitest'
import { appendReview, buildObservation, detectChanges, emptyHypotheses, isLocked, isReviewDue, newEntry, updateBeforeReview, type EvidenceIndicator, type JournalEntry } from '../journal'
import type { Summary } from '../types'

const summary = {
  snapshot_id: 'snap_20991015T073000KST',
  decision_at: '2099-10-15T07:30:00+09:00',
  rule_version: '2.0.0',
  indicators: [
    { id: 'dgs10', name: 'DGS10', card_kind: 'data', publication_policy: 'public_series', state: { data_validity: 'valid', schedule_state: 'on_schedule' }, observation_date: '2099-10-14', current_value: 4.5, frequency: 'daily', unit: '%', diff_unit: 'bp', value_decimals: 2 },
  ],
} as unknown as Summary

const ev = (over: Partial<EvidenceIndicator> = {}): EvidenceIndicator => ({
  id: 'dgs10',
  name: 'DGS10',
  unit: '%',
  diff_unit: 'bp',
  value_decimals: 2,
  publication_policy: 'public_series',
  observation_date: '2099-10-13',
  current_value: 4.4,
  data_validity: 'valid',
  compare: { start_date: '2099-10-10', start_value: 4.3, end_date: '2099-10-13', end_value: 4.4, delta: 10 },
  values: [
    ['2099-10-10', 4.3],
    ['2099-10-13', 4.4],
  ],
  ...over,
})

function entry(evidence = [ev()]): JournalEntry {
  const obs = buildObservation({ summary: { ...summary, snapshot_id: 'snap_20991014T073000KST', decision_at: '2099-10-14T07:30:00+09:00' }, sources: [], evidence, period: '4w', compareDates: ['2099-10-10', '2099-10-13'] })
  return newEntry({ kind: 'case', caseId: 'case_a_rates', observation: obs, initial: { question_id: 'case_a_rates', custom_question: null, question_text: 'Q', text: '실질금리도 올랐을까?', is_unsure: false, open_questions: [] }, hypotheses: emptyHypotheses({ type: 'release', indicator_id: 'dgs10' }) })
}

describe('journal model (§3.3)', () => {
  let e: JournalEntry
  beforeEach(() => {
    e = entry()
  })

  it('allows one-line draft and editing before first review, then locks original', () => {
    expect(isLocked(e)).toBe(false)
    const edited = updateBeforeReview(e, { initial_thought: { text: '수정' } })
    expect(edited.initial_thought.text).toBe('수정')
    expect(edited.observation).toBe(e.observation)
    const reviewed = appendReview(edited, {
      new_snapshot_id: summary.snapshot_id,
      new_decision_at: summary.decision_at,
      change_type: 'new_release',
      what_changed: 'x',
      decision_update: 'hold',
      market_outcome_note: '',
      explanation_evidence_note: '',
      reason: '',
      remaining_questions: '',
      revisions_detected: [],
      new_evidence: [],
    })
    expect(isLocked(reviewed)).toBe(true)
    expect(() => updateBeforeReview(reviewed, { initial_thought: { text: 'again' } })).toThrow('entry_locked_after_review')
    expect(reviewed.initial_thought.text).toBe('수정')
  })

  it('appends reviews in time order without touching earlier ones', () => {
    const base = { new_snapshot_id: 's', new_decision_at: summary.decision_at, change_type: 'none' as const, what_changed: '', market_outcome_note: '', explanation_evidence_note: '', reason: '', remaining_questions: '', revisions_detected: [], new_evidence: [] }
    const r1 = appendReview(e, { ...base, decision_update: 'keep' })
    const r2 = appendReview(r1, { ...base, decision_update: 'revise' })
    expect(r2.reviews.map((r) => r.decision_update)).toEqual(['keep', 'revise'])
    expect(r2.reviews[0]).toEqual(r1.reviews[0])
  })

  it('marks reproduction_limited for link_only evidence', () => {
    const limited = entry([ev({ id: 'vix', publication_policy: 'link_only', data_validity: 'restricted_link_only', compare: null, values: undefined })])
    expect(limited.observation.reproduction_limited).toBe(true)
    expect(e.observation.reproduction_limited).toBe(false)
  })

  it('distinguishes revision from new release (AC-13)', () => {
    const pts = [
      { date: '2099-10-10', value: 4.31, availableAt: '', backfill: false, revised: true },
      { date: '2099-10-13', value: 4.4, availableAt: '', backfill: false, revised: false },
      { date: '2099-10-14', value: 4.5, availableAt: '', backfill: false, revised: false },
    ]
    const r = detectChanges([ev()], { dgs10: pts })
    expect(r.change_type).toBe('both')
    expect(r.revisions).toEqual([{ indicator_id: 'dgs10', date: '2099-10-10', old_value: 4.3, new_value: 4.31 }])
    expect(r.newReleases).toEqual([{ indicator_id: 'dgs10', from: '2099-10-13', to: '2099-10-14' }])
    expect(detectChanges([ev()], { dgs10: pts.slice(0, 2).map((p) => ({ ...p, value: p.date === '2099-10-10' ? 4.3 : p.value })) }).change_type).toBe('none')
  })

  it('computes review due by release event and by date', () => {
    expect(isReviewDue(e, summary, '2099-10-15')).toEqual({ due: true, why: 'DGS10 새 발표 (2099-10-14)' })
    const dated = { ...e, hypotheses: { ...e.hypotheses, review_trigger: { type: 'date' as const, date: '2099-10-20' } } }
    expect(isReviewDue(dated, summary, '2099-10-19').due).toBe(false)
    expect(isReviewDue(dated, summary, '2099-10-20').due).toBe(true)
  })
})
