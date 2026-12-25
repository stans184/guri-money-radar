import { describe, expect, it } from 'vitest'
import { evaluateMacroChecklist } from '../macroFrame'
import type { CatalogIndicator, DataCard, IndicatorCard } from '../types'

function makeInd(id: string, extra: Partial<CatalogIndicator> = {}): CatalogIndicator {
  return {
    id,
    name: id,
    topic: 'rates_liquidity',
    phase: 1,
    frequency: 'daily',
    publication_policy: 'public_series',
    measurement_type: 'price',
    measures_what: '',
    plain_summary: '',
    interpretation_limits: [],
    common_misreadings: [],
    pair_with_indicators: [],
    unit: '%',
    diff_unit: 'bp',
    value_decimals: 2,
    risk_direction: 'context_dependent',
    source: { provider: 'FRED', series_id: id.toUpperCase(), url: `https://fred.example/${id}` },
    release: { kind: 'daily_next_bd', pending_window_hours: 3, grace_hours: 36 },
    ...extra,
  }
}

function makeCard(id: string, value: number, extra: Partial<DataCard> = {}): DataCard {
  return {
    id,
    name: id,
    frequency: 'daily',
    unit: '%',
    diff_unit: 'bp',
    value_decimals: 2,
    publication_policy: 'public_series',
    card_kind: 'data',
    state: { data_validity: 'valid', schedule_state: 'on_schedule' },
    observation_date: '2026-12-18',
    next_expected_at: '2026-12-22T06:30:00+09:00',
    current_value: value,
    ...extra,
  }
}

describe('evaluateMacroChecklist', () => {
  const now = new Date('2026-12-20T12:00:00+09:00')

  const baseCatalog = new Map<string, CatalogIndicator>([
    ['dgs10', makeInd('dgs10')],
    ['dfii10', makeInd('dfii10')],
    ['dtwexbgs', makeInd('dtwexbgs', { unit: '지수', diff_unit: '%' })],
    ['nfci', makeInd('nfci', { frequency: 'weekly', unit: '지수', diff_unit: 'pt', value_decimals: 3 })],
  ])

  it('counts observed thresholds accurately without treating valid below-threshold items as unconfirmed', () => {
    const cards = new Map<string, IndicatorCard>([
      ['dgs10', makeCard('dgs10', 5.05)],
      ['dfii10', makeCard('dfii10', 2.4)],
      ['dtwexbgs', makeCard('dtwexbgs', 127.5, { unit: '지수', diff_unit: '%', percentiles: { pct_5y: { value: 88.4, window: '5y', n: 1250 } } })],
      ['nfci', makeCard('nfci', -0.45, { frequency: 'weekly', unit: '지수', diff_unit: 'pt', value_decimals: 3 })],
    ])
    const res = evaluateMacroChecklist(cards, baseCatalog, now)
    expect(res.total).toBe(4)
    expect(res.observedCount).toBe(2)
    expect(res.unconfirmedCount).toBe(0)
    expect(res.items.find((i) => i.indicatorId === 'dgs10')?.status).toBe('observed')
    expect(res.items.find((i) => i.indicatorId === 'dfii10')?.status).toBe('not_observed')
    expect(res.items.find((i) => i.indicatorId === 'dtwexbgs')?.status).toBe('observed')
    expect(res.items.find((i) => i.indicatorId === 'nfci')?.status).toBe('not_observed')
  })

  it('marks overdue, fetch_failed, missing-percentile, and restricted cards as unconfirmed', () => {
    const cards = new Map<string, IndicatorCard>([
      // 기한 초과(overdue): 예정 시각 + 36h 유예 초과
      ['dgs10', makeCard('dgs10', 5.2, { next_expected_at: '2026-12-17T06:30:00+09:00' })],
      // 수집 실패
      ['dfii10', makeCard('dfii10', 2.9, { state: { data_validity: 'fetch_failed', schedule_state: 'on_schedule', reason: 'fetch_failed' } })],
      // 5년 백분위 보류
      ['dtwexbgs', makeCard('dtwexbgs', 129.0, { unit: '지수', diff_unit: '%', percentiles: { pct_5y: null, pct_5y_reason: 'insufficient_history' } })],
      // 권리 제한 카드가 로컬 값으로 들어와도 공개본 규칙상 미확인 처리
      ['nfci', makeCard('nfci', 0.5, { publication_policy: 'link_only', unit: '지수', diff_unit: 'pt', value_decimals: 3 })],
    ])
    const res = evaluateMacroChecklist(cards, baseCatalog, now)
    expect(res.observedCount).toBe(0)
    expect(res.unconfirmedCount).toBe(4)
    expect(res.items.every((i) => i.status === 'unconfirmed' && i.observedText === '미확인')).toBe(true)
  })
})
