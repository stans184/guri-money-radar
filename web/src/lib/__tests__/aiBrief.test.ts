// 'AI로 더 알아보기' 복사 내용: 지금 보는 구간의 핵심이 담기고, 권리 제한 지표는 수치가 없으며, 투자 권유를 막는 조건이 붙는다
import { describe, expect, it } from 'vitest'
import { buildChangeBrief, buildIndicatorBrief, buildMacroBrief, rangeStats, thinPoints } from '../aiBrief'
import type { Point } from '../compute'
import type { Catalog, CatalogIndicator, DataCard, SourceLinkCard, Summary } from '../types'

function ind(id: string, extra: Partial<CatalogIndicator> = {}): CatalogIndicator {
  return {
    id,
    name: `지표 ${id}`,
    topic: 'rates',
    phase: 1,
    frequency: 'daily',
    publication_policy: 'public_series',
    measurement_type: 'ratio',
    measures_what: '무엇을 재는지',
    plain_summary: '한 줄 요약',
    interpretation_limits: ['한계 하나'],
    common_misreadings: ['오독 하나'],
    pair_with_indicators: [],
    unit: '%',
    diff_unit: 'bp',
    value_decimals: 2,
    risk_direction: 'two_sided',
    source: { provider: 'FRED', series_id: id.toUpperCase(), url: `https://fred.example/${id}` },
    release: { kind: 'daily' },
    background: { why: '왜 보는지 설명', key_points: ['핵심 하나'], episodes: ['2022년 사례'], refs: [{ label: '참고', url: 'https://ref.example' }] },
    ...extra,
  }
}

function pts(n: number, start = '2026-01-01', f = (i: number) => 4 + Math.sin(i / 5)): Point[] {
  const out: Point[] = []
  const d = new Date(start + 'T00:00:00Z')
  for (let i = 0; i < n; i++) {
    out.push({ date: d.toISOString().slice(0, 10), value: Math.round(f(i) * 100) / 100, availableAt: d.toISOString(), backfill: false, revised: false })
    d.setUTCDate(d.getUTCDate() + 1)
  }
  return out
}

const summary = { decision_at: '2026-12-20T02:00:00Z', snapshot_id: 'snap_20261220T110000KST' }

const dataCard: DataCard = {
  id: 'dgs10',
  name: '10년 명목금리',
  frequency: 'daily',
  unit: '%',
  diff_unit: 'bp',
  value_decimals: 2,
  publication_policy: 'public_series',
  card_kind: 'data',
  state: { data_validity: 'valid', schedule_state: 'on_schedule' },
  observation_date: '2026-12-18',
  current_value: 4.15,
  comparisons: { '28d': { label: '28일 전', target_date: '2026-11-20', compare_date: '2026-11-20', prev_value: 4.3, delta: -15, diff_unit: 'bp' } },
}

const linkCard: SourceLinkCard = {
  id: 'vix',
  name: 'VIX',
  publication_policy: 'link_only',
  card_kind: 'source_link',
  state: { data_validity: 'restricted_link_only', schedule_state: 'on_schedule' },
  source: { provider: 'Cboe', series_id: 'VIX', url: 'https://cboe.example/vix', rights_label: '출처 링크만' },
}

const catalog: Catalog = {
  schema_version: '1',
  rule_version: '1',
  checked_at: '2026-12-20',
  topics: [],
  indicators: [ind('dgs10', { pair_with_indicators: ['vix'] }), ind('vix', { publication_policy: 'link_only' })],
}

const localVix: DataCard = { ...dataCard, id: 'vix', publication_policy: 'link_only', current_value: 87.65 }

describe('thinPoints', () => {
  it('keeps every row for short ranges', () => {
    const p = pts(63)
    expect(thinPoints(p).rows).toHaveLength(63)
    expect(thinPoints(p).note).toBeNull()
  })

  it('thins long ranges to at most 100 rows, keeping first and last', () => {
    const p = pts(1300)
    const { rows, note } = thinPoints(p)
    expect(rows.length).toBeLessThanOrEqual(100)
    expect(rows[0]).toBe(p[0])
    expect(rows[rows.length - 1]).toBe(p[p.length - 1])
    expect(note).toContain('1300')
  })
})

describe('buildIndicatorBrief', () => {
  it('shows overdue when a device reopens an old snapshot after the release grace period', () => {
    const card = { ...dataCard, next_expected_at: '2026-12-21T00:00:00Z' }
    const text = buildIndicatorBrief({ ind: catalog.indicators[0], card, catalog, cards: [card], summary, focus: 'understand', now: new Date('2026-12-25T00:00:00Z') })
    expect(text).toContain('갱신 누락')
  })

  it('keeps local link-only observations out of the chart, comparisons and related indicators', () => {
    const common = { catalog, cards: [dataCard, localVix], summary, focus: 'understand' as const }
    const direct = buildIndicatorBrief({ ...common, ind: catalog.indicators[1], card: localVix, points: pts(2, '2026-01-01', () => 87.65) })
    const paired = buildIndicatorBrief({ ...common, ind: catalog.indicators[0], card: dataCard })
    for (const text of [direct, paired]) {
      expect(text).not.toContain('87.65')
      expect(text).toContain('https://fred.example/vix')
    }
    expect(direct).not.toContain('```csv')
    expect(direct).not.toContain('−15bp')
    expect(paired).toContain('4.15%')
  })

  it('carries the visible range, its high/low and the raw table', () => {
    const p = pts(40, '2026-11-01', (i) => (i === 10 ? 5 : i === 20 ? 3 : 4))
    const stats = rangeStats(p, '%', 'bp')!
    expect(stats.max.date).toBe('2026-11-11')
    const text = buildIndicatorBrief({ ind: catalog.indicators[0], card: dataCard, catalog, cards: [dataCard, linkCard], summary, focus: 'understand', period: '3m', points: p, selectedDate: '2026-11-21', question: '왜 내렸을까?' })
    expect(text).toContain('지금 보고 있는 차트 (3개월)')
    expect(text).toContain(`구간: ${p[0].date} ~ ${p[39].date} (관측 40개)`)
    expect(text).toContain('최고 5.00% (2026-11-11)')
    expect(text).toContain('최저 3.00% (2026-11-21)')
    expect(text).toContain('화면에서 고정한 날짜: 2026-11-21')
    expect(text).toContain('```csv')
    expect(text).toContain('2026-11-11,5.00')
    expect(text).toContain('특히 이 질문에 답해 주세요: “왜 내렸을까?”')
    expect(text).toContain('28일 전 대비 (2026-11-20, 4.30%): −15bp')
    expect(text).toContain('왜 보는지 설명')
    expect(text).toContain('https://fred.example/dgs10')
  })

  it('always asks the AI not to give buy/sell advice or certain causes', () => {
    for (const focus of ['understand', 'causes', 'history', 'perspectives'] as const) {
      const text = buildIndicatorBrief({ ind: catalog.indicators[0], card: dataCard, catalog, cards: [dataCard], summary, focus, points: pts(10) })
      expect(text).toContain('매수·매도 추천, 가격·금리 예측, 투자 판단은 하지 말아 주세요.')
      expect(text).toContain('원인을 단정하지 말고')
      expect(text).not.toMatch(/매수하세요|매도하세요|사세요|파세요/)
    }
  })

  it('includes multi-perspective prompt and reference gauge ticks when provided', () => {
    const withGauge = ind('dgs10', {
      reference_gauge: { min: 2.5, max: 6.0, ticks: [{ at: 4.5, label: '4.5%' }, { at: 5.0, label: '5.0%' }], note: '참고 눈금' },
    })
    const text = buildIndicatorBrief({
      ind: withGauge,
      card: dataCard,
      catalog: { ...catalog, indicators: [withGauge] },
      cards: [dataCard],
      summary,
      focus: 'perspectives',
      points: pts(10),
    })
    expect(text).toContain('부탁드리는 것 (다중 관점)')
    expect(text).toContain('네 가지 관점')
    expect(text).toContain('참고 기준선: 4.5% · 5.0%')
  })

  it('never puts values for a link-only indicator, only the source link', () => {
    const text = buildIndicatorBrief({ ind: catalog.indicators[1], card: linkCard, catalog, cards: [dataCard, linkCard], summary, focus: 'understand' })
    expect(text).toContain('권리 제한')
    expect(text).toContain('https://cboe.example/vix')
    expect(text).not.toContain('```csv')
    expect(text).not.toContain('관측:')
    // 같이 보는 지표로 나올 때도 수치 없이 링크만
    const pair = buildIndicatorBrief({ ind: catalog.indicators[0], card: dataCard, catalog, cards: [dataCard, linkCard], summary, focus: 'understand', points: pts(5) })
    expect(pair).toMatch(/지표 vix: 권리 제한으로 수치 미제공 — 출처에서 직접 확인 https:\/\/cboe\.example\/vix/)
  })

  it('falls back to 3y percentile with Korean reason when 5y percentile is withheld', () => {
    const card3y: DataCard = {
      ...dataCard,
      percentiles: { pct_5y: null, pct_5y_reason: 'insufficient_history_3y_only', pct_3y: { value: 64.2, window: '3y', n: 756 } },
    }
    const text = buildIndicatorBrief({ ind: catalog.indicators[0], card: card3y, catalog, cards: [card3y], summary, focus: 'understand', points: pts(5) })
    expect(text).toContain('지난 3년 중 위치: 백분위 64.2 (관측 756개')
    expect(text).toContain('최근 3년 이력만 제공')
  })
})

describe('buildChangeBrief', () => {
  it('withholds local headline and secondary changes while retaining public revisions', () => {
    const restricted = { indicator_id: 'vix', change_type: 'new_release', to_date: '2026-12-18', to_value: 87.65, delta: 72.34, diff_unit: 'bp' }
    const revision = { indicator_id: 'dgs10', change_type: 'revision', revisions: [{ observation_date: '2026-12-17', old_value: 4.11, new_value: 4.12 }] }
    for (const headline of [restricted, revision]) {
      const s = {
        ...summary, build_mode: 'local', indicators: [dataCard, localVix],
        diff_since_previous: { previous_decision_at: '2026-12-19T02:00:00Z', headline, changes: [restricted, revision] },
      } as Summary
      const text = buildChangeBrief({ summary: s, catalog, focus: 'causes' })
      expect(text).not.toMatch(/87\.65|72\.34/)
      expect(text).toContain('https://fred.example/vix')
      expect(text).toContain('2026-12-17 4.11% → 4.12%')
    }
  })

  it('lists the headline and other changes with dates and deltas', () => {
    const s = {
      ...summary,
      schema_version: '1',
      rule_version: '1',
      generated_at: summary.decision_at,
      build_mode: 'public',
      indicators: [dataCard],
      series_ids: ['dgs10'],
      diff_since_previous: {
        previous_snapshot_id: 'snap_20261219T110000KST',
        previous_decision_at: '2026-12-19T02:00:00Z',
        headline: { indicator_id: 'dgs10', change_type: 'new_release', from_date: '2026-12-17', from_value: 4.1, to_date: '2026-12-18', to_value: 4.15, delta: 5, diff_unit: 'bp' },
        changes: [{ indicator_id: 'dgs10', change_type: 'new_release', from_date: '2026-12-17', from_value: 4.1, to_date: '2026-12-18', to_value: 4.15, delta: 5, diff_unit: 'bp' }],
      },
      checks: {
        volatility: {},
        co_deterioration: {
          domains: {
            credit: { state: 'not_deteriorating', label: '악화 미관측' },
            employment: { state: 'unconfirmed', label: '아직 확인되지 않음', reason: 'next_release_pending_release' },
            earnings: { state: 'unconfirmed', label: '아직 확인되지 않음', reason: 'link_only_public_build' },
          },
          causal_conclusion: null,
          notice: '인과 결론 없음',
        },
        alert: { status: 'cleared', shown_status: 'cleared', reasons: [], previous_valid: null, name: '점검', inputs: [] },
      },
      pipeline: { run_id: null, scheduled_at: null, validation_warnings: [] },
    } as unknown as Summary
    const text = buildChangeBrief({ summary: s, catalog, focus: 'causes' })
    expect(text).toContain('가장 눈에 띄는 변화')
    expect(text).toContain('2026-12-17 4.10% → 2026-12-18 4.15% (+5bp)')
    expect(text).toContain('원인 찾기')
    expect(text).toContain('- 신용: 악화 미관측')
    expect(text).toContain('- 고용: 아직 확인되지 않음 (다음 발표 대기 중)')
    expect(text).toContain('- 실적: 아직 확인되지 않음 (공개본 출처 링크 전용)')
  })
})

describe('buildMacroBrief', () => {
  it('assembles public macro pillars and checklist while withholding restricted local values', () => {
    const dtwexbgs: DataCard = {
      ...dataCard,
      id: 'dtwexbgs',
      name: '미국 광의 달러인덱스 (연준 H.10)',
      short_name: '광의 달러인덱스',
      unit: '지수',
      diff_unit: '%',
      current_value: 126.4,
      percentiles: { pct_5y: { value: 85.2, window: '5y', n: 1250 } },
    }
    const dfii10: DataCard = { ...dataCard, id: 'dfii10', name: '10년 실질금리', current_value: 2.65 }
    const nfci: DataCard = { ...dataCard, id: 'nfci', name: 'NFCI', frequency: 'weekly', unit: '지수', diff_unit: 'pt', value_decimals: 3, current_value: -0.35 }
    const ic4wsa: DataCard = { ...dataCard, id: 'ic4wsa', name: '실업수당 청구', frequency: 'weekly', unit: '건', diff_unit: '건', value_decimals: 0, current_value: 215000 }
    const localHy: DataCard = { ...dataCard, id: 'hy_oas', publication_policy: 'link_only', current_value: 4.91 }
    const macroCatalog: Catalog = {
      ...catalog,
      indicators: [
        ind('dgs10'),
        ind('dfii10'),
        ind('dtwexbgs', { unit: '지수', diff_unit: '%' }),
        ind('nfci', { frequency: 'weekly', unit: '지수', diff_unit: 'pt', value_decimals: 3 }),
        ind('ic4wsa', { frequency: 'weekly', unit: '건', diff_unit: '건', value_decimals: 0 }),
        ind('vix', { publication_policy: 'link_only' }),
        ind('hy_oas', { publication_policy: 'link_only' }),
        ind('sp500', { publication_policy: 'link_only' }),
        ind('btc_usd', { publication_policy: 'link_only' }),
      ],
    }
    const s = {
      ...summary,
      schema_version: '1',
      rule_version: '1',
      generated_at: summary.decision_at,
      build_mode: 'local',
      indicators: [dataCard, dfii10, dtwexbgs, nfci, ic4wsa, localVix, localHy],
      series_ids: ['dgs10', 'dfii10', 'dtwexbgs', 'nfci', 'ic4wsa'],
      diff_since_previous: { previous_snapshot_id: null, previous_decision_at: null, headline: null, changes: [] },
      checks: {
        volatility: {},
        co_deterioration: { domains: {}, causal_conclusion: null, notice: '' },
        alert: { status: 'cleared', shown_status: 'cleared', reasons: [], previous_valid: null, name: '', inputs: [] },
      },
      pipeline: { run_id: null, scheduled_at: null, validation_warnings: [] },
    } as unknown as Summary

    const text = buildMacroBrief({ summary: s, catalog: macroCatalog, focus: 'understand', now: new Date('2026-12-20T03:00:00Z') })
    expect(text).toContain('오늘의 거시 환경 4축 요약')
    expect(text).toContain('관측 충족: 2/4')
    expect(text).toContain('126.40 지수')
    expect(text).toContain('5년 백분위 85.2')
    expect(text).toContain('매수·매도 추천, 가격·금리 예측, 투자 판단은 하지 말아 주세요.')
    // 로컬 빌드의 권리 제한 값은 절대 복사문에 나오지 않는다
    expect(text).not.toContain('87.65')
    expect(text).not.toContain('4.91')
    expect(text).toContain('https://fred.example/vix')
    expect(text).toContain('https://fred.example/hy_oas')
  })
})
