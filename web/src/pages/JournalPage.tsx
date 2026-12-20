// 내 기록: 관찰 사실과 내 해석이 분리된 일지 카드 목록 (이 기기에만 저장)
import { useEffect, useMemo, useState } from 'react'
import { PageTitle } from '../components/Layout'
import { EntryListCard } from '../components/JournalBlocks'
import { Empty, LinkButton, Segmented } from '../components/ui'
import { getUi } from '../lib/db'
import { isReviewDue } from '../lib/journal'
import { todayKst } from '../lib/format'
import { useApp } from '../lib/store'
import { useEntries } from '../lib/useJournal'

type Filter = 'all' | 'due' | 'hold' | 'unsure'

export default function JournalPage() {
  const { entries, error } = useEntries()
  const summary = useApp().bundle?.summary ?? null
  const [filter, setFilter] = useState<Filter>('all')
  const [lastBackup, setLastBackup] = useState<string | null | undefined>(undefined)
  useEffect(() => {
    getUi<string>('last_backup_at').then((v) => setLastBackup(v ?? null)).catch(() => setLastBackup(null))
  }, [])
  const today = todayKst()
  const rows = useMemo(
    () =>
      (entries ?? [])
        .map((e) => ({ e, due: isReviewDue(e, summary, today) }))
        .filter(({ e, due }) => (filter === 'due' ? due.due : filter === 'hold' ? e.hypotheses.judgement === 'hold' : filter === 'unsure' ? e.initial_thought.is_unsure : true)),
    [entries, summary, today, filter],
  )
  const backupOld = entries && entries.length > 0 && (lastBackup === null || (lastBackup && Date.now() - new Date(lastBackup).getTime() > 30 * 86400_000))

  return (
    <div className="flex flex-col gap-4">
      <PageTitle sub="자동 첨부된 관찰 사실(🔒)과 내가 쓴 해석(✎)이 나뉘어 저장됩니다. 이 기기에만 저장됨.">내 기록</PageTitle>
      {backupOld && (
        <div className="rounded-[var(--radius-card)] border border-warn/40 bg-warn-soft p-3 text-sm">
          {lastBackup ? '마지막 백업 후 30일이 지났습니다.' : '아직 백업 파일을 만든 적이 없습니다.'} 브라우저 데이터 삭제나 기기 변경에 대비해 백업해 두세요.{' '}
          <LinkButton to="/settings" kind="ghost" className="px-1">
            백업 열기
          </LinkButton>
        </div>
      )}
      <Segmented
        label="기록 거르기"
        value={filter}
        onChange={setFilter}
        options={[
          { value: 'all', label: '전체' },
          { value: 'due', label: '복기 대기' },
          { value: 'hold', label: '판단 보류' },
          { value: 'unsure', label: '모르겠다로 시작' },
        ]}
      />
      {error && <p className="text-sm text-danger">이 기기의 기록을 읽지 못했습니다: {error}</p>}
      {entries === null && !error ? (
        <div className="h-24 animate-pulse rounded-[var(--radius-card)] bg-raised" />
      ) : rows.length === 0 ? (
        <Empty>
          {entries && entries.length ? (
            '조건에 맞는 기록이 없습니다.'
          ) : (
            <div className="flex flex-col items-center gap-3">
              <span>아직 기록이 없습니다. 한 줄이면 충분합니다.</span>
              <LinkButton to="/case/case_a_rates" kind="primary">
                사례 A로 첫 기록 남기기
              </LinkButton>
            </div>
          )}
        </Empty>
      ) : (
        <ul className="flex flex-col gap-3">
          {rows.map(({ e, due }) => (
            <li key={e.id}>
              <EntryListCard entry={e} due={due.due ? due.why : undefined} />
            </li>
          ))}
        </ul>
      )}
      <p className="text-xs text-muted">기록 횟수나 연속 기록 일수는 채점하지 않습니다.</p>
    </div>
  )
}
