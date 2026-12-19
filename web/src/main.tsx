import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { HashRouter } from 'react-router'
import App from './App'
import './index.css'
import { refresh, setSwUpdateReady } from './lib/store'

// 서비스 워커: 범위를 /guri-money-radar/ 로 엄격히 한정 (같은 호스트 타 프로젝트 영향 없음)
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register(`${import.meta.env.BASE_URL}sw.js`, { scope: import.meta.env.BASE_URL })
      .then((reg) => {
        const check = () => {
          if (reg.waiting && navigator.serviceWorker.controller) setSwUpdateReady(true)
        }
        check()
        reg.addEventListener('updatefound', () => {
          reg.installing?.addEventListener('statechange', check)
        })
      })
      .catch(() => undefined)
    // 사용자가 '새 버전 적용'을 누른 경우에만 새 SW 가 활성화되며, 그때 한 번 다시 연다
    let reloaded = false
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (reloaded) return
      reloaded = true
      window.location.reload()
    })
  })
}

// 앱을 열 때·포그라운드 복귀·재연결 시 최신 공개 스냅샷 조회 (작성 중 화면은 강제 새로고침하지 않음)
void refresh()
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') void refresh()
})
window.addEventListener('online', () => void refresh())
window.addEventListener('offline', () => void refresh())

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <HashRouter>
      <App />
    </HashRouter>
  </StrictMode>,
)
