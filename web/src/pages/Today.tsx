// 오늘 탭: 지난번 정상 스냅샷 이후 변화 한 가지 + 기준 시각 + 확인 대기·갱신 누락 자료
// 매수·매도 의견, 원인 단정, 종합 점수는 표시하지 않는다 (SPECSHEET §3.4).
import { useCallback, useMemo, useState } from 'react'
import { Link } from 'react-router'
import { DataGate, PageTitle } from '../components/Layout'
import { DeltaPill, GaugeBar, SourceLinkCardView, Sparkline, StateBadges, ValueText } from '../components/Status'
import { Badge, Button, Card, Details, ExternalLink, GroupHeader, InsetList, LinkButton, RowLink, SectionTitle } from '../components/ui'
import { IconSparkle } from '../components/icons'
import { InstallTip } from '../components/Notices'
import { AskAISheet, currentAppUrl, type BriefBuilder } from '../components/AskAI'
import { useApp } from '../lib/store'
import { buildChangeBrief, buildMacroBrief } from '../lib/aiBrief'
import { CHANGE_TYPE_LABEL, formatKst, formatNumber } from '../lib/format'
import { evaluateMacroChecklist, MACRO_PILLAR_IDS, MACRO_RESTRICTED_LINK_IDS } from '../lib/macroFrame'
import { checksAt, DOMAIN_LABEL, formatAlertReason, reasonLabel, scheduleOf } from '../lib/status'
import { useNow } from '../lib/hooks'
import { isDataCard, useCatalogMap, useCards } from '../lib/useData'
import type { CatalogIndicator, DataCard, DiffChange, IndicatorCard, Summary } from '../lib/types'

export default function TodayPage() {
  return (
    <DataGate>
      <Today />
    </DataGate>
  )
}

function Today() {
  const app = useApp()
  const b = app.bundle!
  const s = b.summary
  const now = useNow()
  const cards = useCards()
  const catalog = useCatalogMap()
  const [askOpen, setAskOpen] = useState(false)
  const [macroAskOpen, setMacroAskOpen] = useState(false)
  const headline = s.diff_since_previous.headline
  const headlineQuestion = headline ? (b.cases.indicator_questions.find((q) => q.indicator_id === headline.indicator_id)?.text ?? null) : null
  const build: BriefBuilder = useCallback((focus, question) => buildChangeBrief({ summary: s, catalog: b.catalog, focus, question, appUrl: currentAppUrl('/'), now: new Date() }), [s, b.catalog])
  const buildMacro: BriefBuilder = useCallback((focus, question) => buildMacroBrief({ summary: s, catalog: b.catalog, focus, question, appUrl: currentAppUrl('/'), now: new Date() }), [s, b.catalog])

  const waiting = useMemo(() => {
    return s.indicators
      .map((c) => ({ c, sched: scheduleOf(c, now, catalog.get(c.id)?.release) }))
      .filter(({ c, sched }) => sched !== 'on_schedule' || (c.state.data_validity !== 'valid' && c.state.data_validity !== 'restricted_link_only'))
  }, [s, now, catalog])

  return (
    <div className="flex flex-col gap-4">
      <PageTitle eyebrow={todayLabel()} sub="숫자를 먼저 보고, 왜 그런지 스스로 질문해 보세요. 더 궁금하면 쓰고 있는 AI에 자료를 그대로 넘겨 이어서 물어볼 수 있습니다.">
        오늘
      </PageTitle>

      <Card>
        <SectionTitle hint={`기준 시각 ${formatKst(s.decision_at)}`}>지난 정상 자료 이후 변화 한 가지</SectionTitle>
        {headline ? <Headline change={headline} summary={s} /> : <p className="text-sm text-muted">지난 정상 스냅샷 이후 새로 발표되거나 정정된 공개 자료가 없습니다.</p>}
        {headline && (
          <div className="mt-3 flex flex-wrap gap-2">
            <Button kind="primary" onClick={() => setAskOpen(true)}>
              <IconSparkle className="h-[18px] w-[18px]" />
              왜 달라졌을까? AI에게
            </Button>
            <LinkButton to={`/explore/${headline.indicator_id}`}>자료 열어 보기</LinkButton>
          </div>
        )}
        <p className="mt-3 text-xs text-muted">
          {s.diff_since_previous.previous_decision_at ? `비교 기준: 이전 정상 스냅샷 ${formatKst(s.diff_since_previous.previous_decision_at)}` : '이전 정상 스냅샷이 없어 최근 4주(28일) 변화를 보여줍니다.'} · 원인을 단정하지 않습니다.
        </p>
      </Card>

      {s.diff_since_previous.changes.length > 1 && (
        <Details summary={`그 밖의 변화 ${s.diff_since_previous.changes.length - 1}건 (신규 발표·정정 구분)`}>
          <ul className="flex flex-col gap-2">
            {s.diff_since_previous.changes
              .filter((c) => c.indicator_id !== headline?.indicator_id)
              .map((c) => {
                const card = cards.get(c.indicator_id)
                return (
                  <li key={c.indicator_id}>
                    <Link to={`/explore/${c.indicator_id}`} className="pressable -mx-2 flex flex-wrap items-center justify-between gap-2 rounded-lg px-2 py-2 no-underline">
                      <span className="font-semibold">{card?.short_name ?? card?.name ?? c.indicator_id}</span>
                      <span className="flex flex-wrap items-center gap-2">
                        <Badge tone={c.change_type === 'revision' ? 'warn' : 'accent'}>{CHANGE_TYPE_LABEL[c.change_type === 'initial' ? 'new_release' : c.change_type]}</Badge>
                        {c.delta !== undefined && c.diff_unit && <DeltaPill delta={c.delta} diffUnit={c.diff_unit} />}
                      </span>
                    </Link>
                  </li>
                )
              })}
          </ul>
        </Details>
      )}

      <MacroEnvironmentCard cards={cards} catalog={catalog} now={now} onAskAI={() => setMacroAskOpen(true)} />

      <section>
        <GroupHeader>확인 대기 · 갱신 누락 자료</GroupHeader>
        <Card className="overflow-hidden p-0">
          {waiting.length === 0 ? (
            <p className="px-4 py-3 text-sm text-muted">모든 자료가 일정대로입니다.</p>
          ) : (
            <InsetList>
              {waiting.map(({ c }) => (
                <li key={c.id}>
                  <RowLink to={`/explore/${c.id}`}>
                    <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
                      <span className="font-semibold">{c.short_name ?? c.name}</span>
                      <StateBadges card={c} now={now} compact release={catalog.get(c.id)?.release} />
                    </div>
                    <div className="mt-0.5 text-xs leading-relaxed text-muted">
                      {'observation_date' in c && c.observation_date ? `마지막 관측 ${c.observation_date} · ` : ''}
                      다음 예정 {formatKst('next_expected_at' in c ? c.next_expected_at : null)}
                      {c.state.reason ? ` · ${reasonLabel(c.state.reason)}` : ''}
                      {c.card_kind === 'source_link' ? ' · 수동 확인 항목(출처 링크)' : ''}
                    </div>
                  </RowLink>
                </li>
              ))}
            </InsetList>
          )}
        </Card>
        <p className="px-4 pt-1.5 text-xs text-muted">현재 시각과 다음 발표 예정 시각을 이 기기에서 직접 비교합니다.</p>
      </section>

      <CoDeterioration ch={checksAt(s, catalog, now)} catalog={catalog} />

      <InstallTip />

      <AskAISheet open={askOpen} onClose={() => setAskOpen(false)} build={build} question={headlineQuestion} initialFocus="causes" title="왜 달라졌을까? AI로 알아보기" />
      <AskAISheet
        open={macroAskOpen}
        onClose={() => setMacroAskOpen(false)}
        build={buildMacro}
        question="금리·달러·금융환경·고용 네 축이 같은 방향을 가리키나요, 서로 엇갈리는 신호가 있나요?"
        initialFocus="perspectives"
        title="거시 환경 4축 AI로 알아보기"
      />
    </div>
  )
}

function MacroEnvironmentCard({
  cards,
  catalog,
  now,
  onAskAI,
}: {
  cards: Map<string, IndicatorCard>
  catalog: Map<string, CatalogIndicator>
  now: Date
  onAskAI: () => void
}) {
  const checklist = useMemo(() => evaluateMacroChecklist(cards, catalog, now), [cards, catalog, now])
  const checkTone = checklist.observedCount >= 2 ? 'warn' : checklist.unconfirmedCount === checklist.total ? 'neutral' : 'ok'
  return (
    <Card>
      <SectionTitle
        hint={
          <Badge tone={checkTone}>
            기준선 관측 {checklist.observedCount}/{checklist.total}
            {checklist.unconfirmedCount > 0 ? ` · 미확인 ${checklist.unconfirmedCount}` : ''}
          </Badge>
        }
      >
        거시 환경 한눈에 보기
      </SectionTitle>
      <p className="mb-3 text-xs leading-relaxed text-muted">
        금리·달러·금융환경·고용 네 축을 나란히 놓고 서로 엇갈리는 날을 확인합니다. 하루 등락보다 여러 주 흐름을 비교하세요.
      </p>

      <div className="grid grid-cols-1 gap-2.5 min-[360px]:grid-cols-2">
        {MACRO_PILLAR_IDS.map((id) => {
          const ind = catalog.get(id)
          const card = cards.get(id)
          const ok = card && isDataCard(card) && card.publication_policy === 'public_series' && card.current_value !== undefined
          const d = ok ? (card as DataCard) : null
          const cmpKey = d?.frequency === 'daily' ? '28d' : '4w'
          const cmp = d?.comparisons?.[cmpKey]
          const p5 = d?.percentiles?.pct_5y
          const p5Val = p5 && typeof p5 === 'object' ? p5.value : null
          return (
            <Link
              key={id}
              to={`/explore/${id}`}
              className="pressable flex flex-col justify-between gap-2 rounded-xl bg-raised p-3 no-underline"
            >
              <div className="flex flex-col gap-0.5">
                <span className="text-[0.8125rem] font-semibold leading-snug">{ind?.short_name ?? ind?.name ?? id}</span>
                {d?.observation_date && (
                  <span className="num text-[0.6875rem] text-muted">
                    {d.observation_date}
                    {cmp ? ` · ${cmp.label} 대비` : ''}
                  </span>
                )}
              </div>

              {d ? (
                <div className="flex flex-col gap-1.5">
                  <div className="flex flex-wrap items-baseline justify-between gap-1">
                    <ValueText value={d.current_value} unit={d.unit} decimals={d.value_decimals} className="text-[1.0625rem]" />
                    {cmp && <DeltaPill delta={cmp.delta} diffUnit={d.diff_unit} className="px-1.5 py-[2px] text-[0.75rem]" />}
                  </div>
                  {ind?.reference_gauge ? (
                    <GaugeBar value={d.current_value} gauge={ind.reference_gauge} unit={d.unit} decimals={d.value_decimals} compact />
                  ) : p5Val !== null ? (
                    <div className="flex flex-col gap-1">
                      <div className="relative my-1 h-1.5 w-full rounded-full bg-fill">
                        <span aria-hidden className="absolute top-1/2 h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-accent ring-2 ring-surface" style={{ left: `${Math.max(0, Math.min(100, p5Val))}%` }} />
                      </div>
                      <div className="flex justify-between text-[0.6875rem] text-muted">
                        <span>5년 백분위</span>
                        <span className="num font-semibold">{formatNumber(p5Val, 0)} / 100</span>
                      </div>
                    </div>
                  ) : null}
                  <StateBadges card={d} now={now} compact release={ind?.release} />
                </div>
              ) : (
                <div className="flex flex-col gap-1 py-1">
                  <span className="text-sm font-semibold text-muted">미확인</span>
                  {card && <StateBadges card={card} now={now} compact release={ind?.release} />}
                </div>
              )}
            </Link>
          )
        })}
      </div>

      <div className="mt-3">
        <Details summary="고정 참고 기준선 점검 (4개 조건 · 매매 기준 아님)">
          <ul className="flex flex-col gap-1.5">
            {checklist.items.map((it) => (
              <li key={it.id} className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 text-xs">
                <Link to={`/explore/${it.indicatorId}`} className="font-semibold text-ink no-underline hover:underline">
                  {it.label} <span className="font-normal text-muted">({it.ruleLabel})</span>
                </Link>
                <span className="flex items-center gap-1.5">
                  <span className="num text-muted">{it.observedText}</span>
                  <Badge tone={it.status === 'observed' ? 'warn' : it.status === 'unconfirmed' ? 'neutral' : 'ok'}>
                    {it.status === 'observed' ? '관측됨' : it.status === 'unconfirmed' ? '미확인' : '기준선 아래'}
                  </Badge>
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs leading-relaxed text-muted">
            기준선은 자주 바꾸지 않고 흐름을 비교하기 위한 참고 눈금입니다. 갱신 누락·수집 실패·이력 부족 항목은 추정하지 않고 ‘미확인’으로 표시합니다.
          </p>
        </Details>
      </div>

      <div className="mt-3 rounded-xl border border-dashed border-accent/35 bg-link-soft/70 p-2.5">
        <div className="mb-1.5 text-[0.75rem] font-semibold text-muted">함께 볼 시장 지표 (권리 제한 · 공개본 미확인 → 원 출처에서 직접 확인)</div>
        <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs">
          {MACRO_RESTRICTED_LINK_IDS.map((id) => {
            const ind = catalog.get(id)
            if (!ind) return null
            return (
              <ExternalLink key={id} href={ind.source.url} className="text-xs">
                {ind.short_name ?? ind.name}
              </ExternalLink>
            )
          })}
        </div>
      </div>

      <div className="mt-3">
        <Button onClick={onAskAI} className="w-full">
          <IconSparkle className="h-[18px] w-[18px]" />
          거시 환경 4축 한 번에 AI에게
        </Button>
      </div>
    </Card>
  )
}

function Headline({ change, summary }: { change: DiffChange; summary: Summary }) {
  const card = summary.indicators.find((c) => c.id === change.indicator_id)
  if (!card) return null
  if (!isDataCard(card)) return <SourceLinkCardView card={card as never} />
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[1.25rem] font-bold">{card.short_name ?? card.name}</span>
        <Badge tone={change.change_type === 'revision' ? 'warn' : 'accent'}>
          {change.change_type === 'initial' ? '최근 4주' : CHANGE_TYPE_LABEL[change.change_type]}
        </Badge>
      </div>
      {change.from_value !== undefined && change.from_value !== null && change.to_value !== undefined ? (
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <span className="num text-muted">{change.from_date}</span>
          <ValueText value={change.from_value} unit={card.unit} decimals={card.value_decimals} />
          <span aria-hidden>→</span>
          <span className="num text-muted">{change.to_date}</span>
          <ValueText value={change.to_value} unit={card.unit} decimals={card.value_decimals} className="text-[1.5rem] tracking-tight" />
          <DeltaPill delta={change.delta} diffUnit={change.diff_unit ?? card.diff_unit} className="text-[0.9375rem]" />
        </div>
      ) : null}
      {change.revisions?.length ? (
        <div className="text-sm text-warn">
          정정: {change.revisions.map((r) => `${r.observation_date} ${r.old_value ?? '—'} → ${r.new_value}`).join(', ')}
        </div>
      ) : null}
      {card.recent && <Sparkline points={card.recent} className="text-accent" />}
      <div className="text-xs text-muted">
        출처 {card.name} · 실제 이용 가능 시각 {formatKst(card.available_at)}
        {card.backfill && ' · 연구용 복원 구간'}
      </div>
    </div>
  )
}

function CoDeterioration({ ch, catalog }: { ch: Summary['checks']; catalog: Map<string, import('../lib/types').CatalogIndicator> }) {
  const vol = ch.volatility
  const volObserved = Object.values(vol).some((v) => v.state === 'observed')
  const volUnavailable = Object.values(vol).every((v) => v.state === 'unavailable')
  const alert = ch.alert
  return (
    <Details summary="변동성·심리 급변 시 동반 악화 점검">
      <div className="flex flex-col gap-3">
        <div>
          <div className="font-semibold">변동성·심리 조건 (별도 조건)</div>
          <ul className="mt-1 list-disc pl-5">
            {Object.entries(vol).map(([k, v]) => (
              <li key={k}>
                {k === 'vix_spike' ? 'VIX 급등' : '공포·탐욕 지수 공포 방향 이동'}: {v.state === 'observed' ? '관측됨' : v.state === 'not_observed' ? '관측 안 됨' : '판정 불가'} <span className="text-xs text-muted">({v.direction_rule})</span>
              </li>
            ))}
          </ul>
          {volUnavailable && <p className="mt-1 text-xs text-muted">공개본은 VIX·공포·탐욕 지수를 출처 링크로만 제공하므로 변동성 조건을 판정하지 않습니다.</p>}
        </div>
        <div>
          <div className="font-semibold">신용 · 실적 · 고용 (각각 독립 표시){!volObserved && <span className="ml-1 text-xs font-normal text-muted">— 참고용</span>}</div>
          <ul className="mt-1 flex flex-col gap-1">
            {Object.entries(ch.co_deterioration.domains).map(([k, d]) => (
              <li key={k} className="flex flex-wrap justify-between gap-2">
                <span>{DOMAIN_LABEL[k] ?? k}</span>
                <span>
                  <Badge tone={d.state === 'deteriorating' ? 'danger' : d.state === 'unconfirmed' ? 'warn' : 'neutral'}>{d.label}</Badge>
                  {d.reason && <span className="ml-1 text-xs text-muted">{reasonLabel(d.reason)}</span>}
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-1 text-xs text-muted">{ch.co_deterioration.notice}</p>
        </div>
        <div className="rounded-lg bg-raised p-2">
          <div className="font-semibold">{alert.name}</div>
          {alert.status === 'held' ? (
            <p className="text-sm">
              <Badge tone="warn">판단 보류</Badge> 필수 입력 일부가 유효하지 않거나 예정 시각을 넘겨 정상 해제하지 않았습니다. 이전 유효 판정: <strong>{alert.previous_valid?.status === 'active' ? '점검 필요' : alert.previous_valid?.status === 'cleared' ? '악화 미관측' : '없음'}</strong>
              {alert.previous_valid?.decision_at && ` (${formatKst(alert.previous_valid.decision_at)})`}
              <br />
              <span className="text-xs text-muted">사유: {alert.reasons.map((r) => formatAlertReason(r, catalog)).join(', ')}</span>
            </p>
          ) : (
            <p className="text-sm">{alert.status === 'active' ? '동반 악화가 관측된 영역이 있습니다. 각 지표를 직접 열어 확인하세요.' : '동반 악화가 관측된 영역이 없습니다.'}</p>
          )}
        </div>
      </div>
    </Details>
  )
}

/** 12월 20일 일요일 (KST) */
function todayLabel(): string {
  return new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', month: 'long', day: 'numeric', weekday: 'long' }).format(new Date())
}
