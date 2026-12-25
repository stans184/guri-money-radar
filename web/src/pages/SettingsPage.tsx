// 설정: 개인정보 방침(기록 저장 안 함), 이전 버전 기록 내보내기·삭제, 설치 안내, 자료 권리, 앱 정보
import { useEffect, useState } from 'react'
import { PageTitle } from '../components/Layout'
import { InstallGuide } from '../components/Notices'
import { Badge, Button, Card, Confirm, Details, ExternalLink, SectionTitle, useToast } from '../components/ui'
import { deleteLegacy, exportLegacy, hasLegacyRecords, legacySummary, type LegacySummary } from '../lib/legacy'
import { formatKst } from '../lib/format'
import { SYNC_LABEL } from '../lib/status'
import { getState, refresh, useApp } from '../lib/store'

export default function SettingsPage() {
  return (
    <div className="flex flex-col gap-4">
      <PageTitle sub="이 앱은 개인 기록을 저장하지 않습니다">설정</PageTitle>
      <PrivacyCard />
      <LegacyCard />
      <Card>
        <SectionTitle>홈 화면 설치</SectionTitle>
        <InstallGuide />
      </Card>
      <RightsCard />
      <AboutCard />
    </div>
  )
}

function PrivacyCard() {
  const [toast, show] = useToast()
  const resetUi = () => {
    try {
      Object.keys(window.localStorage)
        .filter((k) => k.startsWith('gmr-ui:'))
        .forEach((k) => window.localStorage.removeItem(k))
      show('화면 설정을 초기화했습니다. 다시 열면 기본값으로 보입니다.')
    } catch {
      show('초기화하지 못했습니다', 'danger')
    }
  }
  return (
    <Card>
      <SectionTitle>기록과 AI</SectionTitle>
      <ul className="list-disc pl-5 text-sm leading-relaxed">
        <li>일지·메모·답변을 저장하지 않습니다. 서버나 공개 파일로 보내는 개인 정보도 없습니다.</li>
        <li>기간 선택, 고정한 날짜 같은 화면 설정만 이 기기 브라우저에 남습니다.</li>
        <li>
          ‘AI로 더 알아보기’는 화면의 공개 자료를 <b>복사만</b> 합니다. 이 앱은 어떤 AI에도 연결하지 않으며, 분석은 각자 쓰는 AI 앱에서 이뤄집니다.
        </li>
        <li>AI 앱에 붙여 넣을 때 계좌·잔액·인증 정보 같은 개인 금융 정보는 함께 넣지 마세요.</li>
      </ul>
      <div className="mt-3">
        <Button kind="ghost" onClick={resetUi} className="-ml-3">
          화면 설정 초기화
        </Button>
      </div>
      {toast}
    </Card>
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

/** 이전 버전에서 이 기기에 남긴 기록이 있을 때만 보인다 */
function LegacyCard() {
  const [summary, setSummary] = useState<LegacySummary | null>(null)
  const [confirm, setConfirm] = useState(false)
  const [toast, show] = useToast()
  useEffect(() => {
    legacySummary()
      .then(setSummary)
      .catch(() => setSummary(null))
  }, [])
  if (!hasLegacyRecords(summary)) return toast
  const s = summary!
  const total = s.entries + s.selfchecks + s.drafts
  const exportFile = async () => {
    const text = await exportLegacy()
    if (!text) return show('내보낼 기록을 찾지 못했습니다', 'danger')
    download(`guri-money-radar-이전기록-${new Date().toISOString().slice(0, 10)}.json`, text)
    show('파일로 내보냈습니다')
  }
  return (
    <Card>
      <SectionTitle>이전 버전 기록</SectionTitle>
      <p className="text-sm leading-relaxed">
        이 기기에 이전 버전에서 쓴 기록 {total}개(일지 {s.entries} · 자기 점검 {s.selfchecks} · 작성 중 초안 {s.drafts})가 남아 있습니다. 이제 앱에서 열어 볼 수 없으니, 필요하면 파일로 내보낸 뒤 지워 주세요.
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button kind="primary" onClick={exportFile}>
          파일로 내보내기
        </Button>
        <Button kind="danger" onClick={() => setConfirm(true)}>
          이 기기에서 지우기
        </Button>
      </div>
      <Confirm
        open={confirm}
        danger
        title="이전 기록을 지울까요?"
        body={`이 기기에 남은 이전 기록 ${total}개가 지워지며 되돌릴 수 없습니다. 내보낸 파일이 있어도 앱으로 다시 가져올 수는 없습니다.`}
        confirmLabel="지우기"
        onCancel={() => setConfirm(false)}
        onConfirm={async () => {
          setConfirm(false)
          if (await deleteLegacy()) {
            setSummary(null)
            show('이전 기록을 지웠습니다')
          } else show('지우지 못했습니다. 이 앱을 연 다른 탭을 닫고 다시 시도하세요.', 'danger')
        }}
      />
      {toast}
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
  const [busy, setBusy] = useState(false)
  const [toast, show] = useToast()
  const checkNow = async () => {
    setBusy(true)
    try {
      await refresh()
      const sync = getState().syncState
      if (sync === 'online_fresh') show('최신 공개 자료를 확인했습니다')
      else if (sync === 'offline_cached') show(SYNC_LABEL.offline_cached)
      else if (sync !== 'loading') show(SYNC_LABEL[sync], 'danger')
    } finally {
      setBusy(false)
    }
  }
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
      <div className="mt-3">
        <Button onClick={checkNow} disabled={busy}>
          {busy ? '확인 중…' : '지금 자료 새로 확인'}
        </Button>
      </div>
      <p className="mt-2 text-xs text-muted">매수·매도 의견, 원인 단정, 종합 점수는 제공하지 않습니다. 투자 자문이 아닙니다.</p>
      {toast}
    </Card>
  )
}
