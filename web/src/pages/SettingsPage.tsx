// 설정: 개인 백업 내보내기·가져오기(AC-19), 저장 한계 고지, 설치 안내, 자료 권리, 앱 정보
import { useEffect, useRef, useState } from 'react'
import { PageTitle } from '../components/Layout'
import { InstallGuide, StorageNoticeText } from '../components/Notices'
import { Badge, Button, Card, Confirm, Details, ExternalLink, SectionTitle, useToast } from '../components/ui'
import { BackupError, backupFileName, exportBackup, importBackup, type ImportReport } from '../lib/backup'
import { db, getUi, putUi, requestPersistence } from '../lib/db'
import { formatKst } from '../lib/format'
import { useApp } from '../lib/store'

const ERROR_LABEL: Record<string, string> = {
  not_json: 'JSON 형식이 아닙니다.',
  wrong_format: 'Guri Money Radar 백업 파일이 아닙니다.',
  unsupported_version: '지원하지 않는 백업 버전입니다.',
  invalid_structure: '파일 구조가 올바르지 않습니다.',
  invalid_entry: '기록 항목이 손상되었습니다.',
  invalid_selfcheck: '자기 점검 항목이 손상되었습니다.',
  duplicate_id: '같은 기록 ID가 두 번 들어 있습니다.',
  count_mismatch: '항목 수가 맞지 않습니다 (손상된 파일).',
  checksum_mismatch: '체크섬이 맞지 않습니다 (손상되었거나 편집된 파일).',
  write_failed: '저장 중 오류가 발생했습니다.',
}

export default function SettingsPage() {
  return (
    <div className="flex flex-col gap-4">
      <PageTitle sub="개인 기록은 이 기기에만 저장됩니다">설정</PageTitle>
      <BackupCard />
      <StorageCard />
      <Card>
        <SectionTitle>홈 화면 설치</SectionTitle>
        <InstallGuide />
      </Card>
      <RightsCard />
      <AboutCard />
      <DangerCard />
    </div>
  )
}

function download(name: string, text: string) {
  const blob = new Blob([text], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 2000)
}

function BackupCard() {
  const [toast, show] = useToast()
  const [last, setLast] = useState<string | null>(null)
  const [report, setReport] = useState<ImportReport | null>(null)
  const [importError, setImportError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)
  useEffect(() => {
    getUi<string>('last_backup_at').then((v) => setLast(v ?? null)).catch(() => undefined)
  }, [])

  const doExport = async (share: boolean) => {
    setBusy(true)
    try {
      const file = await exportBackup()
      const text = JSON.stringify(file, null, 1)
      const name = backupFileName()
      const f = new File([text], name, { type: 'application/json' })
      if (share && navigator.canShare?.({ files: [f] })) {
        await navigator.share({ files: [f], title: name })
      } else {
        download(name, text)
      }
      const now = new Date().toISOString()
      await putUi('last_backup_at', now)
      setLast(now)
      show(`기록 ${file.entry_count}개를 백업 파일로 만들었습니다`)
    } catch (e) {
      if ((e as Error)?.name !== 'AbortError') show('백업 파일을 만들지 못했습니다', 'danger')
    } finally {
      setBusy(false)
    }
  }

  const onFile = async (f: File | undefined) => {
    if (!f) return
    setBusy(true)
    setReport(null)
    setImportError(null)
    try {
      const text = await f.text()
      const r = await importBackup(text)
      setReport(r)
    } catch (e) {
      const code = e instanceof BackupError ? e.code : 'write_failed'
      setImportError(`${ERROR_LABEL[code] ?? code} 기존 기록은 바뀌지 않았습니다.`)
    } finally {
      setBusy(false)
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  const canShareFiles = typeof navigator !== 'undefined' && 'canShare' in navigator
  return (
    <Card>
      <SectionTitle hint={last ? `마지막 백업 ${formatKst(last)}` : '아직 백업 없음'}>개인 백업</SectionTitle>
      <p className="mb-3 text-sm text-muted">기록·복기·자기 점검을 버전이 명시된 JSON 파일로 내보냅니다. 파일은 이 기기 밖 어디로도 자동 전송되지 않습니다. 다른 브라우저나 기기에서 가져오면 같은 기록이 중복 없이 합쳐집니다.</p>
      <div className="flex flex-wrap gap-2">
        <Button kind="primary" disabled={busy} onClick={() => doExport(false)}>
          백업 파일 내보내기
        </Button>
        {canShareFiles && (
          <Button disabled={busy} onClick={() => doExport(true)}>
            파일 공유로 보내기
          </Button>
        )}
        <Button disabled={busy} onClick={() => fileRef.current?.click()}>
          백업 파일 가져오기
        </Button>
        <input ref={fileRef} type="file" accept="application/json,.json" className="hidden" onChange={(e) => void onFile(e.target.files?.[0])} aria-label="백업 파일 선택" />
      </div>
      {report && (
        <div role="status" className="mt-3 rounded-xl border border-ok/40 bg-raised p-3 text-sm">
          <div className="font-semibold text-ok">가져오기 완료</div>
          <ul className="mt-1 list-disc pl-5">
            <li>새로 추가한 기록 {report.added}개</li>
            <li>기존 기록에 합친 복기 {report.merged_reviews}개</li>
            <li>이미 같은 상태라 건너뛴 기록 {report.unchanged}개</li>
            {report.selfchecks_added > 0 && <li>추가한 자기 점검 {report.selfchecks_added}개</li>}
            {report.conflicts > 0 && <li className="text-warn">최초 기록 내용이 서로 다른 기록 {report.conflicts}개 — 이 기기의 원본을 유지했습니다</li>}
          </ul>
        </div>
      )}
      {importError && (
        <div role="alert" className="mt-3 rounded-xl border border-danger/40 bg-danger-soft p-3 text-sm text-danger">
          가져오지 못했습니다: {importError}
        </div>
      )}
      {toast}
    </Card>
  )
}

function StorageCard() {
  const [est, setEst] = useState<{ usage?: number; quota?: number } | null>(null)
  const [persisted, setPersisted] = useState<boolean | null>(null)
  useEffect(() => {
    navigator.storage?.estimate?.().then(setEst).catch(() => undefined)
    navigator.storage?.persisted?.().then(setPersisted).catch(() => undefined)
  }, [])
  const mb = (n?: number) => (n === undefined ? '—' : `${(n / 1024 / 1024).toFixed(1)}MB`)
  return (
    <Card>
      <SectionTitle>저장 위치와 한계</SectionTitle>
      <StorageNoticeText />
      <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
        <span>
          사용 {mb(est?.usage)} / 허용 {mb(est?.quota)}
        </span>
        <Badge tone={persisted ? 'ok' : 'neutral'}>{persisted ? '영구 저장 허용됨' : persisted === false ? '브라우저가 공간 회수 가능' : '영구 저장 상태 확인 불가'}</Badge>
        {persisted === false && (
          <Button kind="ghost" onClick={() => requestPersistence().then((v) => setPersisted(!!v))}>
            영구 저장 요청
          </Button>
        )}
      </div>
    </Card>
  )
}

function RightsCard() {
  const b = useApp().bundle
  if (!b) return null
  const restricted = b.catalog.indicators.filter((i) => i.publication_policy === 'link_only')
  const cited = b.catalog.indicators.filter((i) => i.publication_policy === 'public_series' && i.source.citation)
  return (
    <Card>
      <SectionTitle>자료 출처와 권리</SectionTitle>
      <p className="text-sm text-muted">공개본은 재배포가 허용된 자료만 수치로 제공합니다. 권리 확인이 필요한 자료는 원 출처 링크만 보여주며, 이는 오류가 아닙니다.</p>
      <Details summary={`출처 링크만 제공하는 자료 (${restricted.length})`}>
        <ul className="flex flex-col gap-1">
          {restricted.map((i) => (
            <li key={i.id}>
              <ExternalLink href={i.source.url}>{i.short_name ?? i.name}</ExternalLink> <span className="text-xs text-muted">{i.source.rights_label}</span>
            </li>
          ))}
        </ul>
      </Details>
      <div className="mt-2">
        <Details summary={`인용 표기가 필요한 자료 (${cited.length})`}>
          <ul className="flex flex-col gap-1 text-xs">
            {cited.map((i) => (
              <li key={i.id}>{i.source.citation}</li>
            ))}
          </ul>
        </Details>
      </div>
    </Card>
  )
}

function AboutCard() {
  const app = useApp()
  const b = app.bundle
  return (
    <Card>
      <SectionTitle>앱 정보</SectionTitle>
      <dl className="grid gap-1 text-sm">
        <div>
          <dt className="inline text-muted">공개 스냅샷 </dt>
          <dd className="num inline">{b?.summary.snapshot_id ?? '없음'}</dd>
        </div>
        <div>
          <dt className="inline text-muted">기준 시각 </dt>
          <dd className="inline">{formatKst(b?.summary.decision_at)}</dd>
        </div>
        <div>
          <dt className="inline text-muted">규칙 버전 </dt>
          <dd className="inline">{b?.summary.rule_version ?? '—'}</dd>
        </div>
        <div>
          <dt className="inline text-muted">마지막 확인 </dt>
          <dd className="inline">{formatKst(app.lastCheckedAt)}</dd>
        </div>
        {b?.summary.build_mode === 'fixture' && (
          <div>
            <Badge tone="warn">가상 테스트 자료(2099년)</Badge>
          </div>
        )}
      </dl>
      <p className="mt-2 text-xs text-muted">매수·매도 의견, 원인 단정, 종합 점수는 제공하지 않습니다. 투자 자문이 아닙니다.</p>
    </Card>
  )
}

function DangerCard() {
  const [open, setOpen] = useState(false)
  const [toast, show] = useToast()
  return (
    <Card>
      <SectionTitle>이 기기의 기록 전체 삭제</SectionTitle>
      <p className="text-sm text-muted">먼저 백업 파일을 만들어 두세요. 공개 자료 캐시는 지우지 않습니다.</p>
      <div className="mt-2">
        <Button kind="danger" onClick={() => setOpen(true)}>
          기록 전체 삭제
        </Button>
      </div>
      <Confirm
        open={open}
        danger
        title="이 기기의 모든 기록을 삭제할까요?"
        body="일지·복기·초안·자기 점검이 이 기기에서 모두 지워지며 되돌릴 수 없습니다. 백업 파일이 있으면 가져오기로 복원할 수 있습니다."
        confirmLabel="모두 삭제"
        onCancel={() => setOpen(false)}
        onConfirm={async () => {
          try {
            const d = await db()
            const tx = d.transaction(['entries', 'drafts', 'selfchecks'], 'readwrite')
            await Promise.all([tx.objectStore('entries').clear(), tx.objectStore('drafts').clear(), tx.objectStore('selfchecks').clear()])
            await tx.done
            show('이 기기의 기록을 삭제했습니다')
          } catch {
            show('삭제하지 못했습니다', 'danger')
          } finally {
            setOpen(false)
          }
        }}
      />
      {toast}
    </Card>
  )
}
