// 지표 도움말: 첫 화면에는 측정 대상 / 흔한 오독 / 같이 볼 자료 3가지만, 산식·원문·수정 이력은 펼쳐서 (SPECSHEET §2.2)
import type { Catalog, CatalogIndicator, DataCard, RevisionJson } from '../lib/types'
import { FREQUENCY_LABEL, MEASUREMENT_LABEL, formatKst, formatValue } from '../lib/format'
import { Details, ExternalLink, Sheet, SheetAwareLink } from './ui'

export function IndicatorHelpSheet({
  open,
  onClose,
  indicator,
  catalog,
  card,
}: {
  open: boolean
  onClose: () => void
  indicator: CatalogIndicator | undefined
  catalog: Catalog
  card?: DataCard
}) {
  if (!indicator) return null
  return (
    <Sheet open={open} onClose={onClose} title={`${indicator.short_name ?? indicator.name} 도움말`}>
      <IndicatorHelpBody indicator={indicator} catalog={catalog} card={card} onNavigate={onClose} />
    </Sheet>
  )
}

export function IndicatorHelpBody({ indicator, catalog, card, onNavigate }: { indicator: CatalogIndicator; catalog: Catalog; card?: DataCard; onNavigate?: () => void }) {
  const pairs = indicator.pair_with_indicators.map((id) => catalog.indicators.find((i) => i.id === id)).filter(Boolean) as CatalogIndicator[]
  return (
    <div className="flex flex-col gap-3 text-[0.95rem] leading-relaxed">
      <div className="rounded-xl bg-raised p-3">
        <div className="text-xs font-semibold text-muted">측정 대상 · {MEASUREMENT_LABEL[indicator.measurement_type]}</div>
        <p className="mt-1">{indicator.measures_what}</p>
      </div>
      <div className="rounded-xl bg-raised p-3">
        <div className="text-xs font-semibold text-muted">흔한 오독</div>
        <ul className="mt-1 list-disc pl-5">
          {indicator.common_misreadings.map((m) => (
            <li key={m}>{m}</li>
          ))}
        </ul>
      </div>
      <div className="rounded-xl bg-raised p-3">
        <div className="text-xs font-semibold text-muted">같이 볼 자료</div>
        <div className="mt-1 flex flex-wrap gap-2">
          {pairs.map((p) => (
            <SheetAwareLink key={p.id} to={`/explore/${p.id}`} onNavigate={onNavigate} className="tap press-dim inline-flex items-center rounded-full bg-surface px-3.5 text-sm font-semibold text-accent no-underline shadow-[0_0_0_0.5px_var(--color-sep)]">
              {p.short_name ?? p.name}
            </SheetAwareLink>
          ))}
        </div>
      </div>

      <Details summary="해석의 한계 · 산식 · 원문 · 수정 이력">
        <div className="flex flex-col gap-3">
          <div>
            <div className="font-semibold">이 자료로 어디까지 해석할 수 있나</div>
            <ul className="mt-1 list-disc pl-5">
              {indicator.interpretation_limits.map((m) => (
                <li key={m}>{m}</li>
              ))}
            </ul>
          </div>
          <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
            <dt className="text-muted">단위</dt>
            <dd>
              {indicator.unit} (변화 단위 {indicator.diff_unit}
              {indicator.diff_unit === 'bp' && ', 1bp = 0.01%p'})
            </dd>
            <dt className="text-muted">주기</dt>
            <dd>{FREQUENCY_LABEL[indicator.frequency] ?? indicator.frequency}</dd>
            {indicator.formula_spec && (
              <>
                <dt className="text-muted">산식</dt>
                <dd className="num whitespace-normal">{indicator.formula_spec}</dd>
              </>
            )}
            <dt className="text-muted">원천</dt>
            <dd>
              {indicator.source.provider} · <span className="num">{indicator.source.series_id}</span>
            </dd>
            <dt className="text-muted">권리</dt>
            <dd>{indicator.source.rights_label}</dd>
            {indicator.history_note && (
              <>
                <dt className="text-muted">이력</dt>
                <dd>{indicator.history_note}</dd>
              </>
            )}
            {indicator.release_example && (
              <>
                <dt className="text-muted">발표 시차</dt>
                <dd>{indicator.release_example}</dd>
              </>
            )}
          </dl>
          {indicator.source.citation && <p className="text-xs text-muted">인용: {indicator.source.citation}</p>}
          <ExternalLink href={indicator.source.url}>원문 열기</ExternalLink>
          {card && <RevisionHistory revisions={card.revisions_recent ?? []} unit={card.unit} decimals={card.value_decimals} />}
        </div>
      </Details>
    </div>
  )
}

export function RevisionHistory({ revisions, unit, decimals }: { revisions: RevisionJson[]; unit: string; decimals: number }) {
  if (!revisions.length) return <p className="text-sm text-muted">최근 120일 안에 기록된 정정 이력이 없습니다.</p>
  return (
    <div>
      <div className="font-semibold">최근 정정 이력 (정정치는 덮어쓰지 않고 새 버전으로 추가)</div>
      <ul className="mt-1 flex flex-col gap-1">
        {revisions.map((r) => (
          <li key={r.observation_date} className="rounded-lg bg-raised p-2">
            <div className="num text-xs font-semibold">관측일 {r.observation_date}</div>
            <ol className="mt-0.5 text-sm">
              {r.versions.map((v, i) => (
                <li key={v.available_at} className="flex flex-wrap justify-between gap-2">
                  <span className="text-muted">{i === 0 ? '최초' : `정정 ${i}`} · {formatKst(v.available_at)}</span>
                  <span className="num font-semibold">{formatValue(v.value, unit, decimals)}</span>
                </li>
              ))}
            </ol>
          </li>
        ))}
      </ul>
    </div>
  )
}
