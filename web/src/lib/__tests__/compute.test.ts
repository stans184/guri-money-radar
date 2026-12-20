import { describe, expect, it } from 'vitest'
import { additiveDecomposition, delta, periodChange, selectAsOf } from '../compute'
import { formatKst } from '../format'
import type { SeriesRow } from '../types'

describe('client compute rules', () => {
  it('AC-04: 4.20 → 4.15 is −5bp', () => {
    expect(delta(4.15, 4.2, '%', 'bp')).toBe(-5)
  })

  it('AC-03: morning decision_at keeps value after afternoon revision', () => {
    const rows: SeriesRow[] = [
      ['2099-10-13', 4.4, '2099-10-13T21:00:00Z', 0],
      ['2099-10-13', 4.45, '2099-10-14T05:00:00Z', 0],
    ]
    const morning = '2099-10-14T09:00:00+09:00' // 00:00Z
    expect(selectAsOf(rows, morning)[0].value).toBe(4.4)
    expect(selectAsOf(rows, '2099-10-14T15:00:00+09:00')[0]).toMatchObject({ value: 4.45, revised: true })
    // 다시 생성해도 동일
    expect(selectAsOf(rows, morning)[0].value).toBe(4.4)
  })

  it('period change uses the last observation on or before the start date', () => {
    const pts = selectAsOf(
      [
        ['2099-09-15', 4.0, '2099-09-15T21:00:00Z', 0],
        ['2099-10-13', 4.3, '2099-10-13T21:00:00Z', 0],
        ['2099-10-15', 4.5, '2099-10-15T21:00:00Z', 0],
      ],
      '2099-10-20T00:00:00Z',
    )
    const pc = periodChange(pts, '1m', '%', 'bp')!
    expect(pc.startDate).toBe('2099-09-15')
    expect(pc.delta).toBe(50)
  })

  it('case A decomposition: +15 = +9 + +6', () => {
    const d = additiveDecomposition(15, [9, 6])!
    expect(d.total).toBe(15)
    expect(d.residual).toBeCloseTo(0)
  })

  it('handles month-end dates when moving back by months (Nov 30 → Oct 31)', () => {
    const pts = selectAsOf(
      [
        ['2026-10-31', 564.7, '2026-12-20T00:00:00Z', 0],
        ['2026-11-30', 630.0, '2026-12-20T00:00:00Z', 0],
      ],
      '2026-12-20T01:00:00Z',
    )
    const pc = periodChange(pts, '1m', '억 달러', '%')!
    expect(pc.startDate).toBe('2026-10-31')
    expect(pc.delta).toBeCloseTo(11.5637, 3)
  })

  it('formats KST midnight as 00:xx rather than 24:xx', () => {
    expect(formatKst('2026-12-20T00:15:00+09:00')).toBe('2026-12-20 00:15 KST')
  })
})
