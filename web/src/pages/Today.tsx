// 오늘 탭: 지난번 정상 스냅샷 이후 변화 한 가지 + 기준 시각 + 확인 대기·갱신 누락 자료
// 매수·매도 의견, 원인 단정, 종합 점수는 표시하지 않는다 (SPECSHEET §3.4).
import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { DataGate, PageTitle } from '../components/Layout'
import { DeltaText, SourceLinkCardView, Sparkline, StateBadges, ValueText, scheduleOf } from '../components/Status'
import { Badge, Button, Card, Details, LinkButton, SectionTitle, Sheet } from '../components/ui'
import { InstallTip } from '../components/Notices'
import { useApp } from '../lib/store'
import { CHANGE_TYPE_LABEL, isReviewDue } from '../lib/journal'
import { listEntries } from '../lib/db'
import { formatKst, todayKst } from '../lib/format'
import { reasonLabel } from '../lib/status'
import { useNow } from '../lib/hooks'
import { isDataCard, useCatalogMap, useCards } from '../lib/useData'
import type { DiffChange, Summary } from '../lib/types'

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
  const [dueCount, setDueCount] = useState(0)
  const headline = s.diff_since_previous.headline

  useEffect(() => {
    listEntries()
      .then((es) => setDueCount(es.filter((e) => isReviewDue(e, s, todayKst()).due).length))
      .catch(() => undefined)
  }, [s])

  const waiting = useMemo(() => {
    return s.indicators
      .map((c) => ({ c, sched: scheduleOf(c, now, catalog.get(c.id)?.release) }))
      .filter(({ c, sched }) => sched !== 'on_schedule' || (c.state.data_validity !== 'valid' && c.state.data_validity !== 'restricted_link_only'))
  }, [s, now, catalog])

  return (
    <div className="flex flex-col gap-4">
      <PageTitle sub="숫자를 먼저 보고, 왜 그런지 스스로 질문해 보세요. 짧게 보는 날엔 기록하지 않아도 됩니다.">오늘</PageTitle>

      <Card>
        <SectionTitle hint={`기준 시각 ${formatKst(s.decision_at)}`}>지난 정상 자료 이후 변화 한 가지</SectionTitle>
        {headline ? <Headline change={headline} summary={s} /> : <p className="text-sm text-muted">지난 정상 스냅샷 이후 새로 발표되거나 정정된 공개 자료가 없습니다.</p>}
        {headline && (
          <div className="mt-3 flex flex-wrap gap-2">
            <Button kind="primary" onClick={() => setAskOpen(true)}>
              왜 달라졌을까?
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
                    <Link to={`/explore/${c.indicator_id}`} className="flex flex-wrap items-baseline justify-between gap-2 rounded-lg p-1 no-underline">
                      <span className="font-semibold">{card?.short_name ?? card?.name ?? c.indicator_id}</span>
                      <span className="flex flex-wrap items-center gap-2">
                        <Badge tone={c.change_type === 'revision' ? 'warn' : 'accent'}>{CHANGE_TYPE_LABEL[c.change_type === 'initial' ? 'new_release' : c.change_type]}</Badge>
                        {c.delta !== undefined && c.diff_unit && <DeltaText delta={c.delta} diffUnit={c.diff_unit} />}
                      </span>
                    </Link>
                  </li>
                )
              })}
          </ul>
        </Details>
      )}

      <Card>
        <SectionTitle hint="현재 시각과 다음 발표 예정 시각을 이 기기에서 직접 비교">확인 대기 · 갱신 누락 자료</SectionTitle>
        {waiting.length === 0 ? (
          <p className="text-sm text-muted">모든 자료가 일정대로입니다.</p>
        ) : (
          <ul className="flex flex-col divide-y divide-line">
            {waiting.map(({ c }) => (
              <li key={c.id} className="flex flex-col gap-1 py-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Link to={`/explore/${c.id}`} className="font-semibold no-underline">
                    {c.short_name ?? c.name}
                  </Link>
                  <StateBadges card={c} now={now} compact release={catalog.get(c.id)?.release} />
                </div>
                <div className="text-xs text-muted">
                  {'observation_date' in c && c.observation_date ? `마지막 관측 ${c.observation_date} · ` : ''}
                  다음 예정 {formatKst('next_expected_at' in c ? c.next_expected_at : null)}
                  {c.state.reason ? ` · ${reasonLabel(c.state.reason)}` : ''}
                  {c.card_kind === 'source_link' ? ' · 수동 확인 항목(출처 링크)' : ''}
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <CoDeterioration summary={s} />

      <Card>
        <SectionTitle>연습할 질문</SectionTitle>
        <div className="flex flex-col gap-2">
          {b.cases.cases.map((c) => (
            <Link key={c.id} to={`/case/${c.id}`} className="tap flex flex-col rounded-xl border border-line bg-raised p-3 no-underline">
              <span className="text-xs font-semibold text-muted">{c.short_title}</span>
              <span className="font-semibold">{c.title}</span>
            </Link>
          ))}
        </div>
      </Card>

      {dueCount > 0 && (
        <Link to="/review" className="tap flex items-center justify-between rounded-2xl border border-warn/40 bg-warn-soft p-4 font-semibold no-underline">
          <span>확인 시점이 된 질문 {dueCount}개</span>
          <span aria-hidden>→</span>
        </Link>
      )}

      <InstallTip />

      <Sheet open={askOpen} onClose={() => setAskOpen(false)} title="어떤 질문으로 시작할까요?">
        {headline && <QuestionPicker indicatorId={headline.indicator_id} onPicked={() => setAskOpen(false)} />}
      </Sheet>
    </div>
  )
}

function Headline({ change, summary }: { change: DiffChange; summary: Summary }) {
  const card = summary.indicators.find((c) => c.id === change.indicator_id)
  if (!card) return null
  if (!isDataCard(card)) return <SourceLinkCardView card={card as never} />
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-lg font-bold">{card.short_name ?? card.name}</span>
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
          <ValueText value={change.to_value} unit={card.unit} decimals={card.value_decimals} className="text-xl" />
          <DeltaText delta={change.delta} diffUnit={change.diff_unit ?? card.diff_unit} className="text-lg" />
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

export function QuestionPicker({ indicatorId, onPicked }: { indicatorId: string; onPicked: () => void }) {
  const b = useApp().bundle!
  const nav = useNavigate()
  const qs = b.cases.indicator_questions.filter((q) => q.indicator_id === indicatorId)
  const go = (to: string) => {
    onPicked()
    nav(to)
  }
  return (
    <div className="flex flex-col gap-2">
      {qs.map((q) => (
        <button key={q.id} type="button" onClick={() => go(q.case_id ? `/case/${q.case_id}?q=${q.id}` : `/note/${indicatorId}?q=${q.id}`)} className="tap rounded-xl border border-line bg-raised p-3 text-left font-semibold">
          {q.text}
        </button>
      ))}
      <button type="button" onClick={() => go(`/note/${indicatorId}`)} className="tap rounded-xl border border-dashed border-line p-3 text-left">
        내 질문을 직접 쓰기
      </button>
    </div>
  )
}

function CoDeterioration({ summary }: { summary: Summary }) {
  const ch = summary.checks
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
                <span>{k === 'credit' ? '신용' : k === 'earnings' ? '실적' : '고용'}</span>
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
              <span className="text-xs text-muted">사유: {alert.reasons.join(', ')}</span>
            </p>
          ) : (
            <p className="text-sm">{alert.status === 'active' ? '동반 악화가 관측된 영역이 있습니다. 각 지표를 직접 열어 확인하세요.' : '동반 악화가 관측된 영역이 없습니다.'}</p>
          )}
        </div>
      </div>
    </Details>
  )
}
