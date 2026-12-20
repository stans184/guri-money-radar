import { useEffect, useState } from 'react'
import { getUi, putUi } from '../lib/db'
import { Button, Confirm } from './ui'

type Platform = 'ios' | 'samsung' | 'android' | 'other'

export function detectPlatform(ua = navigator.userAgent): Platform {
  if (/iPhone|iPad|iPod/i.test(ua) || (/Macintosh/.test(ua) && 'ontouchend' in document)) return 'ios'
  if (/SamsungBrowser/i.test(ua)) return 'samsung'
  if (/Android/i.test(ua)) return 'android'
  return 'other'
}

export function isStandalone(): boolean {
  return window.matchMedia?.('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true
}

/** 기기별 홈 화면 설치 안내. 설치 없이도 모든 핵심 기능 사용 가능. */
export function InstallGuide({ compact }: { compact?: boolean }) {
  const platform = detectPlatform()
  const standalone = isStandalone()
  const steps: Record<Platform, string[]> = {
    ios: ['Safari 아래쪽(또는 위쪽)의 공유 버튼 □↑ 을 누릅니다.', '‘홈 화면에 추가’를 누릅니다.', '‘웹 앱으로 열기’가 보이면 켠 뒤 ‘추가’를 누릅니다.', '홈 화면의 ‘구리 레이더’ 아이콘으로 실행합니다.'],
    samsung: ['삼성 인터넷 아래쪽 메뉴(≡)를 누릅니다.', '‘현재 페이지 추가’ → ‘홈 화면’을 누릅니다.', '홈 화면의 아이콘으로 실행합니다.'],
    android: ['Chrome 오른쪽 위 메뉴(⋮)를 누릅니다.', '‘앱 설치’ 또는 ‘홈 화면에 추가’를 누릅니다.', '홈 화면의 아이콘으로 실행합니다.'],
    other: ['브라우저 메뉴에서 ‘설치’ 또는 ‘바로가기 만들기’를 선택합니다.'],
  }
  return (
    <div className="surface-adaptive rounded-[var(--radius-card)] p-4 text-sm">
      <div className="mb-1 font-bold">홈 화면에 추가하기 {standalone && <span className="ml-1 text-ok">— 지금 홈 화면 앱으로 실행 중</span>}</div>
      {!compact && <p className="mb-2 text-muted">설치하지 않아도 모든 기능을 쓸 수 있습니다. 다만 Safari 탭과 홈 화면 앱은 기록 저장 공간이 서로 다를 수 있습니다.</p>}
      <ol className="list-decimal pl-5">
        {steps[platform].map((s) => (
          <li key={s}>{s}</li>
        ))}
      </ol>
    </div>
  )
}

export const STORAGE_NOTICE_KEY = 'storage_notice_ack_v1'

/** 첫 기록 시 저장 한계·호스트 경계 고지 */
export function StorageNoticeText() {
  return (
    <div className="flex flex-col gap-2 text-sm leading-relaxed">
      <p>
        <strong>기록은 이 기기에만 저장됩니다.</strong> 저장소·서버·공개 파일·링크로 전송되지 않습니다.
      </p>
      <ul className="list-disc pl-5">
        <li>브라우저 데이터 삭제, 저장 공간 회수, 기기 변경으로 기록이 사라질 수 있습니다.</li>
        <li>Safari 탭과 홈 화면 앱, 삼성 인터넷과 Chrome, 두 휴대폰 사이에는 자동으로 동기화되지 않습니다.</li>
        <li>정기적으로 ‘설정 → 개인 백업 내보내기’로 파일을 보관하세요.</li>
        <li>
          같은 GitHub Pages 주소(stans184.github.io)의 다른 프로젝트와 저장 공간 출처를 공유하므로 <strong>계좌 정보·인증 정보·필요자금·잔액은 입력하지 마세요.</strong>
        </li>
      </ul>
    </div>
  )
}

export function useStorageNotice(): { needAck: () => Promise<boolean>; dialog: React.ReactNode } {
  const [open, setOpen] = useState(false)
  const [resolver, setResolver] = useState<((v: boolean) => void) | null>(null)
  const needAck = async () => {
    const ack = await getUi<boolean>(STORAGE_NOTICE_KEY).catch(() => false)
    if (ack) return true
    return new Promise<boolean>((resolve) => {
      setResolver(() => resolve)
      setOpen(true)
    })
  }
  const dialog = (
    <Confirm
      open={open}
      title="첫 기록 전에 알아 두세요"
      body={<StorageNoticeText />}
      confirmLabel="이해했어요, 저장"
      onConfirm={async () => {
        await putUi(STORAGE_NOTICE_KEY, true).catch(() => undefined)
        setOpen(false)
        resolver?.(true)
      }}
      onCancel={() => {
        setOpen(false)
        resolver?.(false)
      }}
    />
  )
  return { needAck, dialog }
}

export function SavedOnDevice({ savedAt, error }: { savedAt: string | null; error: string | null }) {
  if (error) return <span className="text-xs font-semibold text-danger">이 기기에 저장 실패 — 내용을 복사해 두세요</span>
  return <span className="text-xs text-muted">이 기기에 저장됨{savedAt ? ` · ${new Date(savedAt).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' })}` : ''}</span>
}

export function InstallTip() {
  const [show, setShow] = useState(false)
  useEffect(() => {
    getUi<boolean>('install_tip_dismissed').then((d) => setShow(!d && !isStandalone())).catch(() => undefined)
  }, [])
  if (!show) return null
  return (
    <div className="flex flex-col gap-2">
      <InstallGuide compact />
      <Button
        kind="ghost"
        onClick={() => {
          setShow(false)
          void putUi('install_tip_dismissed', true)
        }}
      >
        안내 닫기
      </Button>
    </div>
  )
}
