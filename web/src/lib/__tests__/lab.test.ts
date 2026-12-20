import { describe, expect, it } from 'vitest'
import { conditionSignals, distribution, firstReleases, forwardChange, mergeEvents, replayValues, runLab } from '../lab'
import type { SeriesRow } from '../types'

describe('lab computations', () => {
  it('anchors blind replay to the last value available at each horizon, before subsequent revisions', () => {
    const rows: SeriesRow[] = [
      ['2099-01-01', 10, '2099-01-02T00:00:00Z', 0],
      ['2099-01-01', 13, '2099-01-15T00:00:00Z', 0],
      ['2099-01-08', 12, '2099-01-08T15:00:00Z', 0], // 1월 9일 00:00 KST
      ['2099-02-01', 21, '2099-02-02T00:00:00Z', 0],
      ['2099-02-01', 41, '2099-03-01T00:00:00Z', 0],
    ]
    const points = replayValues(rows, '2099-01-08', [28, 56], '2099-02-28T00:00:00Z')
    expect(points.map((p) => p?.value)).toEqual([10, 21, undefined])
  })

  it('does not count old signals as repeated outcomes at the first available price', () => {
    const rows: SeriesRow[] = [
      ['2097-01-01', 1, '2097-01-02T00:00:00Z', 0],
      ['2097-02-01', 20, '2097-02-02T00:00:00Z', 0],
      ['2098-01-01', 40, '2098-01-02T00:00:00Z', 0],
      ['2099-01-01', 60, '2099-01-10T00:00:00Z', 0],
      ['2099-02-01', 60, '2099-02-06T00:00:00Z', 0],
    ]
    const dates = ['2099-01-01', '2099-01-11', '2099-02-08', '2099-03-08']
    const outcome = dates.map((date, i) => ({ date, value: [100, 120, 125, 130][i], availableAt: '', backfill: false, revised: false }))
    const r = runLab(rows, outcome, { indicatorId: 'c', windowDays: 28, direction: 'up', threshold: 10, diffUnit: 'k' },
      { indicatorId: 'o', horizonDays: 28, diffUnit: 'k' }, '2099-03-10T00:00:00Z')
    expect(r.signals).toBe(1)
    expect(r.conditional).toMatchObject({ n: 1, median: 5 })
    expect(r.events[0].forward?.start).toBe('2099-01-11')
    expect(r.baseline.n).toBe(2)
  })

  it('groups events by confirmation time even for delayed, out-of-order observations', () => {
    const delayed = { date: '2099-01-01', availableAt: '2099-03-01T00:00:00Z', change: 2 }
    const early = { date: '2099-01-05', availableAt: '2099-01-06T00:00:00Z', change: 3 }
    expect(mergeEvents([delayed, early], 14)).toEqual([[early], [delayed]])
  })

  it('treats an upward threshold as a magnitude even with a typed minus sign', () => {
    const releases = [
      { date: '2099-01-01', value: 10, availableAt: '2099-01-02T00:00:00Z' },
      { date: '2099-01-29', value: 9, availableAt: '2099-01-30T00:00:00Z' },
    ]
    expect(conditionSignals(releases, { indicatorId: 'x', windowDays: 28, direction: 'up', threshold: -5, diffUnit: 'k' })).toEqual([])
  })

  it('uses first-release values known at the time', () => {
    const rows: SeriesRow[] = [
      ['2099-01-03', 200, '2099-01-08T13:30:00Z', 0],
      ['2099-01-03', 210, '2099-01-15T13:30:00Z', 0],
    ]
    expect(firstReleases(rows, '2099-02-01T00:00:00Z')).toEqual([{ date: '2099-01-03', value: 200, availableAt: '2099-01-08T13:30:00Z' }])
  })

  it('signals use the change over the window and forward change starts after availability', () => {
    const rel = [
      { date: '2099-01-01', value: 100, availableAt: '2099-01-02T00:00:00Z' },
      { date: '2099-01-29', value: 112, availableAt: '2099-01-30T00:00:00Z' },
    ]
    const sig = conditionSignals(rel, { indicatorId: 'x', windowDays: 28, direction: 'up', threshold: 10, diffUnit: 'k' })
    expect(sig).toEqual([{ date: '2099-01-29', availableAt: '2099-01-30T00:00:00Z', change: 12 }])
    const outcome = ['2099-01-29', '2099-01-30', '2099-01-31', '2099-02-25', '2099-03-02'].map((d, i) => ({ date: d, value: 4 + i * 0.1, availableAt: '', backfill: false, revised: false }))
    // 확정 시각 KST 2099-01-30 09:00 → 다음 관측일(01-31)부터 28일 뒤 이하 마지막 관측(02-25)까지
    expect(forwardChange(outcome, '2099-01-30T00:00:00Z', { indicatorId: 'y', horizonDays: 28, diffUnit: 'bp' })).toEqual({ start: '2099-01-31', end: '2099-02-25', change: 10 })
  })

  it('returns null when the future window is not complete', () => {
    const outcome = [{ date: '2099-01-31', value: 4, availableAt: '', backfill: false, revised: false }]
    expect(forwardChange(outcome, '2099-01-30T00:00:00Z', { indicatorId: 'y', horizonDays: 28, diffUnit: 'bp' })).toBeNull()
  })

  it('merges consecutive signals into one event', () => {
    const s = (d: string) => ({ date: d, availableAt: d + 'T00:00:00Z', change: 1 })
    expect(mergeEvents([s('2099-01-01'), s('2099-01-08'), s('2099-03-01')], 28).map((e) => e.length)).toEqual([2, 1])
  })

  it('distribution reports median, tails and share up', () => {
    expect(distribution([-2, -1, 0, 1, 2])).toEqual({ n: 5, median: 0, p10: -1.6, p90: 1.6, shareUp: 40 })
    expect(distribution([])).toEqual({ n: 0, median: null, p10: null, p90: null, shareUp: null })
  })

  it('runLab compares conditional events with the unconditional baseline', () => {
    const rows: SeriesRow[] = []
    const outcome = []
    for (let i = 0; i < 200; i++) {
      const d = new Date(Date.UTC(2099, 0, 1) + i * 7 * 86400_000).toISOString().slice(0, 10)
      rows.push([d, i % 20 === 10 ? 50 : 10, `${d}T13:30:00Z`, 0])
      outcome.push({ date: d, value: 4 + Math.sin(i / 5), availableAt: '', backfill: false, revised: false })
    }
    const r = runLab(rows, outcome, { indicatorId: 'c', windowDays: 7, direction: 'up', threshold: 30, diffUnit: 'k' }, { indicatorId: 'o', horizonDays: 28, diffUnit: 'bp' }, '2103-01-01T00:00:00Z')
    expect(r.signals).toBe(10)
    expect(r.events.length).toBe(10)
    expect(r.baseline.n).toBeGreaterThan(r.conditional.n)
    // 공통 시작일은 조건 판정이 가능한 첫 날짜(시작일 + windowDays) 이후여야 한다
    expect(r.commonStart).toBe('2099-01-08')
  })

  it('uses the later availableAt when base observation became available later', () => {
    const rel = [
      { date: '2099-01-01', value: 100, availableAt: '2099-02-05T00:00:00Z' },
      { date: '2099-01-29', value: 115, availableAt: '2099-01-30T00:00:00Z' },
    ]
    const sig = conditionSignals(rel, { indicatorId: 'x', windowDays: 28, direction: 'up', threshold: 10, diffUnit: 'k' })
    expect(sig[0].availableAt).toBe('2099-02-05T00:00:00Z')
  })
})
