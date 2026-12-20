// 탐색 탭: 거시·반도체 주제 목록 → 출처·원값·비교 기준·변화 분해 차트
import { Link } from 'react-router'
import { DataGate, PageTitle } from '../components/Layout'
import { DeltaText, StateBadges, ValueText } from '../components/Status'
import { Badge, Card, SectionTitle } from '../components/ui'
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
    <div className="flex flex-col gap-4">
      <PageTitle sub="모든 수치에서 단위·비교일·출처를 열 수 있습니다. 점선 카드는 권리 제한으로 출처 링크만 제공하는 자료입니다.">탐색</PageTitle>

      <Card>
        <SectionTitle>학습 사례</SectionTitle>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {b.cases.cases.map((c) => (
            <Link key={c.id} to={`/case/${c.id}`} className="tap flex flex-col rounded-xl border border-line bg-raised p-3 no-underline">
              <span className="text-xs font-semibold text-muted">{c.short_title}</span>
              <span className="font-semibold">{c.title}</span>
            </Link>
          ))}
        </div>
      </Card>

      {areas.map((area) => (
        <section key={area.id} className="flex flex-col gap-3">
          <h2 className="text-lg font-extrabold">{area.name}</h2>
          {b.catalog.topics
            .filter((t) => t.area === area.id)
            .sort((a, b2) => a.order - b2.order)
            .map((t) => {
              const items = byTopic.get(t.id) ?? []
              if (!items.length) return null
              return (
                <Card key={t.id}>
                  <SectionTitle>{t.name}</SectionTitle>
                  <ul className="flex flex-col divide-y divide-line">
                    {items.map((c) => (
                      <li key={c.id}>
                        <Link to={`/explore/${c.id}`} className="tap flex flex-col gap-1 py-2 no-underline">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-semibold">{c.short_name ?? c.name}</span>
                            {c.card_kind === 'source_link' ? <Badge tone="link">출처 링크</Badge> : <StateBadges card={c} now={now} compact release={catalog.get(c.id)?.release} />}
                          </div>
                          {c.card_kind === 'data' && (c as DataCard).current_value !== undefined ? (
                            <RowValue card={c as DataCard} />
                          ) : (
                            <span className="text-xs text-muted">{MEASUREMENT_LABEL[catalog.get(c.id)?.measurement_type ?? ''] ?? ''}</span>
                          )}
                        </Link>
                      </li>
                    ))}
                  </ul>
                </Card>
              )
            })}
        </section>
      ))}

      <Card>
        <SectionTitle hint="선택 진입">연구 영역</SectionTitle>
        <p className="mb-2 text-sm text-muted">과거 날짜 이후를 가리는 복습 모드, 조건별 분포·표본 수 비교처럼 직접 실험하는 기능입니다. 매매 신호를 제공하지 않습니다.</p>
        <Link to="/lab" className="tap inline-flex items-center rounded-xl border border-line px-4 font-semibold no-underline">
          연구 영역 열기 →
        </Link>
      </Card>
    </div>
  )
}

function RowValue({ card }: { card: DataCard }) {
  const key = card.frequency === 'daily' ? '28d' : card.frequency === 'weekly' ? '4w' : '1m'
  const cmp = card.comparisons?.[key]
  return (
    <span className="flex flex-wrap items-baseline gap-x-3 text-sm">
      <span className="num text-muted">{card.observation_date}</span>
      <ValueText value={card.current_value} unit={card.unit} decimals={card.value_decimals} />
      {cmp && (
        <span className="text-xs">
          {cmp.label} 대비 <DeltaText delta={cmp.delta} diffUnit={card.diff_unit} />
        </span>
      )}
    </span>
  )
}
