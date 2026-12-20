// 일지 카드: 자동 첨부된 '관찰 사실'과 사용자가 쓴 '해석'을 시각적으로 분리 (AC-11)
import type { ReactNode } from 'react'
import { Link } from 'react-router'
import type { EvidenceIndicator, Hypotheses, JournalEntry, Observation, ReviewTrigger } from '../lib/journal'
import { CHANGE_TYPE_LABEL, DECISION_LABEL } from '../lib/journal'
import { formatKst, formatValue } from '../lib/format'
import type { Catalog } from '../lib/types'
import { DeltaText } from './Status'
import { Badge, Segmented, TextArea, TextInput, cx } from './ui'

export function FactBlock({ title = '관찰 사실', children, note }: { title?: string; children: ReactNode; note?: ReactNode }) {
  return (
    <div className="rounded-[var(--radius-card)] border border-fact-line/60 border-l-4 border-l-fact-line bg-fact p-3">
      <div className="mb-1 flex flex-wrap items-center gap-2 text-xs font-bold text-muted">
        <span aria-hidden>🔒</span>
        {title} · 앱이 자동 첨부 · 수정 불가
      </div>
      {children}
      {note && <div className="mt-2 text-xs text-muted">{note}</div>}
    </div>
  )
}

export function ThoughtBlock({ title = '내 해석', children, meta }: { title?: string; children: ReactNode; meta?: ReactNode }) {
  return (
    <div className="rounded-[var(--radius-card)] border border-thought-line/50 border-l-4 border-l-thought-line bg-thought p-3">
      <div className="mb-1 flex flex-wrap items-center gap-2 text-xs font-bold text-thought-line">
        <span aria-hidden>✎</span>
        {title} · 내가 쓴 추론
        {meta}
      </div>
      {children}
    </div>
  )
}

export function EvidenceList({ items }: { items: EvidenceIndicator[] }) {
  return (
    <ul className="flex flex-col gap-2">
      {items.map((e) => (
        <li key={e.id} className="text-sm">
          <div className="font-semibold">{e.name}</div>
          {e.publication_policy === 'link_only' || e.data_validity === 'restricted_link_only' ? (
            <div className="text-muted">출처 링크만 보관 (권리 제한으로 수치 미보관)</div>
          ) : e.compare ? (
            <div className="flex flex-wrap items-baseline gap-x-2">
              <span className="num">
                {e.compare.start_date ?? '—'} {formatValue(e.compare.start_value, e.unit, e.value_decimals)} → {e.compare.end_date} {formatValue(e.compare.end_value, e.unit, e.value_decimals)}
              </span>
              <DeltaText delta={e.compare.delta} diffUnit={e.diff_unit} />
            </div>
          ) : (
            <div className="num">
              {e.observation_date} {formatValue(e.current_value, e.unit, e.value_decimals)}
            </div>
          )}
          {e.backfill && <div className="text-xs text-muted">연구용 복원 구간 값(공식 빈티지·보수적 발표 지연 적용)</div>}
        </li>
      ))}
    </ul>
  )
}

export function ObservationView({ obs, catalog }: { obs: Observation; catalog?: Catalog }) {
  const sources = obs.sources
  return (
    <FactBlock
      note={
        <>
          기준 시각 {formatKst(obs.decision_at)} · 스냅샷 <span className="num">{obs.snapshot_id}</span> · 규칙 v{obs.rule_version}
          {obs.reproduction_limited && (
            <div className="mt-1 font-semibold text-warn">재현 제한: 원자료 보관이 허용되지 않은 지표는 출처·기준일·해석만 보관했습니다.</div>
          )}
        </>
      }
    >
      {obs.evidence_snapshot.case_example && (
        <div className="mb-2 rounded-lg bg-surface/70 p-2 text-xs">
          <span className="font-semibold">{obs.evidence_snapshot.case_example.label}</span> — {obs.evidence_snapshot.case_example.notice}
        </div>
      )}
      <EvidenceList items={obs.evidence_snapshot.indicators} />
      {obs.evidence_snapshot.decomposition && (
        <div className="mt-2 rounded-lg bg-surface/70 p-2 text-sm">
          <span className="font-semibold">산술 분해</span>:{' '}
          <span className="num">
            {fmtBp(obs.evidence_snapshot.decomposition.total_delta)} = {obs.evidence_snapshot.decomposition.part_deltas.map(fmtBp).join(' + ')}
          </span>
          {obs.evidence_snapshot.decomposition.residual !== null && Math.abs(obs.evidence_snapshot.decomposition.residual) > 0.0001 && (
            <span className="ml-1 text-xs text-muted">(반올림 차이 {fmtBp(obs.evidence_snapshot.decomposition.residual)})</span>
          )}
        </div>
      )}
      <div className="mt-2 text-xs text-muted">
        출처:{' '}
        {sources.map((s, i) => (
          <span key={s.series_id + i}>
            {i > 0 && ', '}
            <a href={s.url} target="_blank" rel="noopener noreferrer" className="underline">
              {s.series_id}
            </a>
          </span>
        ))}
        {catalog && null}
      </div>
    </FactBlock>
  )
}

function fmtBp(v: number | null): string {
  if (v === null || v === undefined) return '미확인'
  const s = v > 0 ? '+' : v < 0 ? '−' : '±'
  return `${s}${Math.abs(Math.round(v * 10) / 10)}bp`
}

export function HypothesesEditor({
  value,
  onChange,
  disabled,
  suggestions,
  catalog,
  reviewDefault,
}: {
  value: Hypotheses
  onChange: (h: Hypotheses) => void
  disabled?: boolean
  suggestions?: { alternatives?: string[]; distinguishing?: string[] }
  catalog: Catalog
  reviewDefault?: ReviewTrigger
}) {
  const set = (patch: Partial<Hypotheses>) => onChange({ ...value, ...patch, updated_at: new Date().toISOString() })
  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-muted">둘 중 하나를 억지로 고르지 않아도 됩니다. 상승·하락을 맞히는 칸은 없습니다.</p>
      <TextArea label="설명 A (내 설명)" value={value.explanation_a.text} disabled={disabled} onChange={(t) => set({ explanation_a: { ...value.explanation_a, text: t } })} placeholder="예: 실질금리 상승이 더 큰 부분이었다" />
      <TextArea label="설명 A의 근거" value={value.explanation_a.evidence} disabled={disabled} onChange={(t) => set({ explanation_a: { ...value.explanation_a, evidence: t } })} rows={1} />
      <TextArea
        label="대안 설명 B (내 설명이 틀려도 같은 그림이 나올 수 있는 이유)"
        value={value.alternative_b.text}
        disabled={disabled}
        onChange={(t) => set({ alternative_b: { ...value.alternative_b, text: t } })}
        hint={suggestions?.alternatives?.length ? <SuggestionChips items={suggestions.alternatives} onPick={(t) => set({ alternative_b: { ...value.alternative_b, text: t } })} disabled={disabled} /> : undefined}
      />
      <TextArea label="설명 B의 근거" value={value.alternative_b.evidence} disabled={disabled} onChange={(t) => set({ alternative_b: { ...value.alternative_b, evidence: t } })} rows={1} />
      <TextArea
        label="두 설명을 가를 다음 관측"
        value={value.distinguishing_observation}
        disabled={disabled}
        onChange={(t) => set({ distinguishing_observation: t })}
        hint={suggestions?.distinguishing?.length ? <SuggestionChips items={suggestions.distinguishing} onPick={(t) => set({ distinguishing_observation: t })} disabled={disabled} /> : undefined}
      />
      <TextArea label="부족한 자료 (없으면 무엇이 필요한지)" value={value.missing_data} disabled={disabled} onChange={(t) => set({ missing_data: t })} placeholder="예: 같은 기간의 장기 기대인플레이션 설문" />
      <div className="flex flex-col gap-1">
        <span className="text-sm font-semibold">현재 판단 상태</span>
        <Segmented
          label="판단 상태"
          value={value.judgement}
          onChange={(v) => !disabled && set({ judgement: v })}
          options={[
            { value: 'open', label: '검토 중' },
            { value: 'hold', label: '판단 보류 (자료 부족)' },
          ]}
        />
      </div>
      <ReviewTriggerPicker value={value.review_trigger} onChange={(t) => set({ review_trigger: t })} catalog={catalog} disabled={disabled} fallback={reviewDefault} />
    </div>
  )
}

function SuggestionChips({ items, onPick, disabled }: { items: string[]; onPick: (t: string) => void; disabled?: boolean }) {
  return (
    <span className="mt-1 flex flex-wrap gap-1">
      <span className="text-xs">예시:</span>
      {items.map((t) => (
        <button key={t} type="button" disabled={disabled} onClick={() => onPick(t)} className="tap rounded-full bg-fill px-2 text-left text-xs">
          {t}
        </button>
      ))}
    </span>
  )
}

export function ReviewTriggerPicker({ value, onChange, catalog, disabled, fallback }: { value: ReviewTrigger; onChange: (t: ReviewTrigger) => void; catalog: Catalog; disabled?: boolean; fallback?: ReviewTrigger }) {
  const options = catalog.indicators.filter((i) => i.publication_policy === 'public_series')
  return (
    <div className="flex flex-col gap-2">
      <span className="text-sm font-semibold">다시 볼 날짜 또는 발표 이벤트</span>
      <Segmented
        label="복기 시점 종류"
        value={value.type}
        onChange={(t) => !disabled && onChange(t === 'release' ? { type: 'release', indicator_id: value.indicator_id ?? fallback?.indicator_id ?? 'dgs10', label: fallback?.label } : t === 'date' ? { type: 'date', date: value.date ?? '' } : { type: 'none' })}
        options={[
          { value: 'release', label: '다음 발표 후' },
          { value: 'date', label: '날짜 지정' },
          { value: 'none', label: '정하지 않음' },
        ]}
      />
      {value.type === 'date' && <TextInput label="다시 볼 날짜" type="date" value={value.date ?? ''} onChange={(d) => onChange({ type: 'date', date: d })} />}
      {value.type === 'release' && (
        <label className="flex flex-col gap-1 text-sm font-semibold">
          발표를 기다릴 지표
          <select
            disabled={disabled}
            value={value.indicator_id}
            onChange={(e) => onChange({ type: 'release', indicator_id: e.target.value })}
            className="tap rounded-xl border border-transparent bg-raised px-3 text-base font-normal"
          >
            {options.map((o) => (
              <option key={o.id} value={o.id}>
                {o.short_name ?? o.name}
              </option>
            ))}
          </select>
        </label>
      )}
    </div>
  )
}

export function EntryListCard({ entry, due }: { entry: JournalEntry; due?: string }) {
  const last = entry.reviews[entry.reviews.length - 1]
  return (
    <Link to={`/journal/${entry.id}`} className="pressable surface-adaptive block rounded-[var(--radius-card)] p-4 no-underline">
      <div className="mb-1 flex flex-wrap items-center gap-2 text-xs text-muted">
        <span>{formatKst(entry.created_at)}</span>
        {entry.initial_thought.is_unsure && <Badge>모르겠다로 시작</Badge>}
        {entry.hypotheses.judgement === 'hold' && <Badge tone="warn">판단 보류</Badge>}
        {last && <Badge tone="accent">복기 {entry.reviews.length}회 · 최근 {DECISION_LABEL[last.decision_update]}</Badge>}
        {due && <Badge tone="warn">복기 대기: {due}</Badge>}
      </div>
      <div className="font-semibold">{entry.initial_thought.question_text}</div>
      <div className={cx('mt-1 line-clamp-2 text-sm', entry.initial_thought.text ? 'text-ink' : 'text-muted')}>
        “{entry.initial_thought.text || entry.initial_thought.open_questions[0] || '아직 모르겠어요'}”
      </div>
    </Link>
  )
}

export { CHANGE_TYPE_LABEL }
