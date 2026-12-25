// 거시 환경 한눈에 보기 (4축 비교 + 고정 참고 기준선 관측 체크리스트).
// 매매·현금 비중 지시나 종합 점수는 만들지 않으며, 갱신 누락·수집 실패·권리 제한 자료는 '미확인'으로 명시한다.
import { formatNumber, formatValue } from './format'
import { reasonLabel, scheduleOf } from './status'
import type { CatalogIndicator, DataCard, IndicatorCard, ScheduleState } from './types'

/** 2×2 거시 환경 프레임에 나란히 배치할 공개 4축 (금리 · 달러 · 금융환경 · 고용) */
export const MACRO_PILLAR_IDS = ['dgs10', 'dtwexbgs', 'nfci', 'ic4wsa'] as const

/** 함께 보면 좋지만 권리 제한으로 공개본에서 출처 링크만 제공하는 시장 지표 */
export const MACRO_RESTRICTED_LINK_IDS = ['vix', 'hy_oas', 'sp500', 'btc_usd'] as const

export type MacroCheckStatus = 'observed' | 'not_observed' | 'unconfirmed'

export interface MacroCheckItem {
  id: string
  indicatorId: string
  label: string
  ruleLabel: string
  status: MacroCheckStatus
  observedText: string
  observationDate?: string
  reason?: string
}

export interface MacroChecklistSummary {
  items: MacroCheckItem[]
  observedCount: number
  unconfirmedCount: number
  total: number
}

interface CheckRule {
  id: string
  indicatorId: string
  label: string
  ruleLabel: string
  evaluate: (card: DataCard) => { status: MacroCheckStatus; observedText: string; reason?: string }
}

const RULES: CheckRule[] = [
  {
    id: 'dgs10_high',
    indicatorId: 'dgs10',
    label: '10년 명목금리',
    ruleLabel: '5.00% 이상',
    evaluate: (card) => {
      const v = card.current_value!
      return {
        status: v >= 5.0 ? 'observed' : 'not_observed',
        observedText: formatValue(v, card.unit, card.value_decimals),
      }
    },
  },
  {
    id: 'dfii10_high',
    indicatorId: 'dfii10',
    label: '10년 실질금리',
    ruleLabel: '2.50% 이상',
    evaluate: (card) => {
      const v = card.current_value!
      return {
        status: v >= 2.5 ? 'observed' : 'not_observed',
        observedText: formatValue(v, card.unit, card.value_decimals),
      }
    },
  },
  {
    id: 'dtwexbgs_pct_high',
    indicatorId: 'dtwexbgs',
    label: '광의 달러인덱스',
    ruleLabel: '5년 백분위 80 이상',
    evaluate: (card) => {
      const p5 = card.percentiles?.pct_5y
      if (!p5 || typeof p5 !== 'object') {
        const why = typeof card.percentiles?.pct_5y_reason === 'string' ? reasonLabel(card.percentiles.pct_5y_reason) : '5년 이력 부족'
        return { status: 'unconfirmed', observedText: '미확인', reason: why }
      }
      return {
        status: p5.value >= 80 ? 'observed' : 'not_observed',
        observedText: `${formatValue(card.current_value, card.unit, card.value_decimals)} (5년 백분위 ${formatNumber(p5.value, 1)})`,
      }
    },
  },
  {
    id: 'nfci_tight',
    indicatorId: 'nfci',
    label: '금융환경지수 (NFCI)',
    ruleLabel: '0 초과 (장기 평균보다 긴축)',
    evaluate: (card) => {
      const v = card.current_value!
      return {
        status: v > 0 ? 'observed' : 'not_observed',
        observedText: formatValue(v, card.unit, card.value_decimals),
      }
    },
  },
]

function usablePublicCard(card: IndicatorCard | undefined, ind: CatalogIndicator | undefined, now: Date): { card?: DataCard; reason?: string } {
  if (!card || !ind) return { reason: '스냅샷에 없음' }
  if (ind.publication_policy !== 'public_series' || card.publication_policy !== 'public_series' || card.card_kind !== 'data') {
    return { reason: '공개본 출처 링크 전용' }
  }
  const d = card as DataCard
  if (d.state.data_validity !== 'valid' || d.current_value === undefined) {
    return { reason: reasonLabel(d.state.reason) || '관측치 미확인' }
  }
  const sched: ScheduleState = scheduleOf(d, now, ind.release)
  if (sched === 'overdue') {
    return { reason: '갱신 누락 (예정 시각 초과)' }
  }
  return { card: d }
}

/** 공개 거시 지표의 고정 참고 기준선 충족 여부를 점검한다 (AC-07: 유효하지 않거나 기한 초과면 '미확인'). */
export function evaluateMacroChecklist(
  cards: Map<string, IndicatorCard>,
  catalog: Map<string, CatalogIndicator>,
  now: Date,
): MacroChecklistSummary {
  const items: MacroCheckItem[] = RULES.map((rule) => {
    const ind = catalog.get(rule.indicatorId)
    const check = usablePublicCard(cards.get(rule.indicatorId), ind, now)
    if (!check.card) {
      return {
        id: rule.id,
        indicatorId: rule.indicatorId,
        label: rule.label,
        ruleLabel: rule.ruleLabel,
        status: 'unconfirmed',
        observedText: '미확인',
        reason: check.reason,
      }
    }
    const res = rule.evaluate(check.card)
    return {
      id: rule.id,
      indicatorId: rule.indicatorId,
      label: rule.label,
      ruleLabel: rule.ruleLabel,
      status: res.status,
      observedText: res.observedText,
      observationDate: check.card.observation_date,
      reason: res.reason,
    }
  })

  return {
    items,
    observedCount: items.filter((i) => i.status === 'observed').length,
    unconfirmedCount: items.filter((i) => i.status === 'unconfirmed').length,
    total: items.length,
  }
}
