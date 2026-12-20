import { useEffect, useState } from 'react'
import { loadUi, saveUi } from '../lib/store'
import { Button } from './ui'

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
      {!compact && <p className="mb-2 text-muted">설치하지 않아도 모든 기능을 쓸 수 있습니다. 홈 화면에서 열면 앱처럼 전체 화면으로 열리고, 마지막으로 받은 자료를 오프라인에서도 볼 수 있습니다.</p>}
      <ol className="list-decimal pl-5">
        {steps[platform].map((s) => (
          <li key={s}>{s}</li>
        ))}
      </ol>
    </div>
  )
}

export function InstallTip() {
  const [show, setShow] = useState(false)
  useEffect(() => {
    loadUi<boolean>('install_tip_dismissed', false).then((d) => setShow(!d && !isStandalone()))
  }, [])
  if (!show) return null
  return (
    <div className="flex flex-col gap-2">
      <InstallGuide compact />
      <Button
        kind="ghost"
        onClick={() => {
          setShow(false)
          saveUi('install_tip_dismissed', true)
        }}
      >
        안내 닫기
      </Button>
    </div>
  )
}
