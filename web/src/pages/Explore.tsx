// 탐색 탭: 거시·반도체 주제 목록 → 출처·원값·비교 기준·변화 분해 차트
import { Link } from 'react-router'
import { DataGate, PageTitle } from '../components/Layout'
import { DeltaPill, Sparkline, StateBadges, ValueText } from '../components/Status'
import { Badge, Card, GroupHeader, InsetList, RowLink } from '../components/ui'
import { useApp } from '../lib/store'
import { useNow } from '../lib/hooks'
import type { DataCard, IndicatorCard } from '../lib/types'
import { MEASUREMENT_LABEL } from '../lib/format'

export default function ExplorePage() {
  return (
    <DataGate>
      <Explore />
    </DataGate>
  )
}

function Explore() {
  const b = useApp().bundle!
  const now = useNow()
  const byTopic = new Map<string, IndicatorCard[]>()
  for (const c of b.summary.indicators) {
    const t = c.topic ?? 'other'
    byTopic.set(t, [...(byTopic.get(t) ?? []), c])
  }
  const catalog = new Map(b.catalog.indicators.map((i) => [i.id, i]))
  const areas: { id: 'macro' | 'semis_ai' | 'crypto'; name: string }[] = [
    { id: 'macro', name: '거시경제' },
    { id: 'semis_ai', name: '반도체·AI' },
    { id: 'crypto', name: '비트코인' },
  ]
  return (
    <div className="flex flex-col gap-6">
      <PageTitle sub="숫자를 누르면 단위·비교일·출처와 '왜 봐야 하나'를 볼 수 있습니다. 점선 표시는 권리 제한으로 출처 링크만 제공하는 자료입니다.">탐색</PageTitle>

      <section>
        <GroupHeader>학습 사례</GroupHeader>
        <Card className="overflow-hidden p-0">
          <InsetList>
            {b.cases.cases.map((c) => (
              <li key={c.id}>
                <RowLink to={`/case/${c.id}`}>
                  <span className="block text-xs font-semibold text-muted">{c.short_title}</span>
                  <span className="block font-semibold leading-snug">{c.title}</span>
                </RowLink>
              </li>
            ))}
          </InsetList>
        </Card>
      </section>

      {areas.map((area) => (
        <section key={area.id} className="flex flex-col gap-4">
          <h2 className="px-1 text-[1.375rem] font-bold">{area.name}</h2>
          {b.catalog.topics
            .filter((t) => t.area === area.id)
            .sort((a, b2) => a.order - b2.order)
            .map((t) => {
              const items = byTopic.get(t.id) ?? []
              if (!items.length) return null
              return (
                <div key={t.id}>
                  <GroupHeader>{t.name}</GroupHeader>
                  <Card className="overflow-hidden p-0">
                    <InsetList>
                      {items.map((c) => (
                        <li key={c.id}>
                          <IndicatorRow card={c} now={now} release={catalog.get(c.id)?.release} measurement={catalog.get(c.id)?.measurement_type} />
                        </li>
                      ))}
                    </InsetList>
                  </Card>
                </div>
              )
            })}
        </section>
      ))}

      <section>
        <GroupHeader>선택 진입</GroupHeader>
        <Card className="overflow-hidden p-0">
          <RowLink to="/lab">
            <span className="block font-semibold">연구 영역 열기</span>
            <span className="block text-xs leading-relaxed text-muted">과거 날짜 이후를 가리는 복습 모드, 조건별 분포·표본 수 비교처럼 직접 실험하는 기능입니다. 매매 신호를 제공하지 않습니다.</span>
          </RowLink>
        </Card>
      </section>
    </div>
  )
}

/** 주식 앱 목록처럼: 이름·관측일 | 작은 추이 | 값·변화 알약 */
function IndicatorRow({ card, now, release, measurement }: { card: IndicatorCard; now: Date; release?: { pending_window_hours?: number; grace_hours?: number }; measurement?: string }) {
  const isData = card.card_kind === 'data' && (card as DataCard).current_value !== undefined
  const d = card as DataCard
  const key = d.frequency === 'daily' ? '28d' : d.frequency === 'weekly' ? '4w' : '1m'
  const cmp = isData ? d.comparisons?.[key] : undefined
  return (
    <Link to={`/explore/${card.id}`} className="pressable flex min-h-[60px] items-center gap-3 px-4 py-2.5 no-underline">
      <div className="min-w-0 flex-1">
        <div className="font-semibold leading-snug">{card.short_name ?? card.name}</div>
        <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs text-muted">
          {isData ? <span className="num">{d.observation_date}</span> : <span>{MEASUREMENT_LABEL[measurement ?? ''] ?? ''}</span>}
          {isData && cmp && <span>· {cmp.label} 대비</span>}
          {card.card_kind !== 'source_link' && <StateBadges card={card} now={now} compact release={release} />}
        </div>
      </div>
      {isData && d.recent && d.recent.length > 2 && <Sparkline points={d.recent} className="hidden h-7 w-14 shrink-0 text-accent min-[400px]:block" />}
      <div className="flex shrink-0 flex-col items-end gap-1">
        {card.card_kind === 'source_link' ? (
          <Badge tone="link">출처 링크</Badge>
        ) : isData ? (
          <>
            <ValueText value={d.current_value} unit={d.unit} decimals={d.value_decimals} className="text-[0.9375rem]" />
            {cmp ? <DeltaPill delta={cmp.delta} diffUnit={d.diff_unit} className="text-xs" /> : null}
          </>
        ) : (
          <Badge tone="danger">수치 없음</Badge>
        )}
      </div>
    </Link>
  )
}
