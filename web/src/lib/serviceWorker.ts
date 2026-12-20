/** 이 탭에서 ‘새 버전 적용’을 누른 경우에만 새로고침을 예약한다. */
export async function applyWaitingUpdate(): Promise<boolean> {
  const workers = navigator.serviceWorker
  const reg = await workers?.getRegistration()
  if (!reg?.waiting) return false
  const reload = () => window.location.reload()
  workers.addEventListener('controllerchange', reload, { once: true })
  try {
    reg.waiting.postMessage({ type: 'GMR_SKIP_WAITING' })
  } catch (error) {
    workers.removeEventListener('controllerchange', reload)
    throw error
  }
  return true
}
