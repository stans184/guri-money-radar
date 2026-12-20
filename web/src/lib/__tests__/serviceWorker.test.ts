import { afterEach, expect, it, vi } from 'vitest'

// Exercise the production entry point without mounting the entire app.
vi.mock('react-dom/client', () => ({ createRoot: () => ({ render() {} }) }))
vi.mock('../store', () => ({ refresh: async () => {}, setSwUpdateReady() {} }))

afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

it('AC-18: first install and updates accepted in another tab do not reload this tab', async () => {
  vi.stubEnv('PROD', true)
  const reload = vi.fn()
  const page = Object.assign(new EventTarget(), { location: { reload } })
  const registration = Object.assign(new EventTarget(), { waiting: null })
  const workers = Object.assign(new EventTarget(), { register: async () => registration })
  vi.stubGlobal('window', page)
  vi.stubGlobal('navigator', { serviceWorker: workers })
  await import('../../main')
  page.dispatchEvent(new Event('load'))
  await Promise.resolve()
  workers.dispatchEvent(new Event('controllerchange'))
  workers.dispatchEvent(new Event('controllerchange'))
  expect(reload).not.toHaveBeenCalled()
})

it('reloads once after this tab applies an update, even when a worker disappears before the click', async () => {
  const { applyWaitingUpdate } = await import('../serviceWorker')
  const reload = vi.fn()
  vi.stubGlobal('window', { location: { reload } })
  let waiting: { postMessage: (message: { type: string }) => void } | null = null
  const workers = Object.assign(new EventTarget(), { getRegistration: async () => ({ waiting }) })
  vi.stubGlobal('navigator', { serviceWorker: workers })
  expect(await applyWaitingUpdate()).toBe(false)
  workers.dispatchEvent(new Event('controllerchange'))
  expect(reload).not.toHaveBeenCalled()
  waiting = { postMessage: ({ type }) => {
    if (type === 'GMR_SKIP_WAITING') workers.dispatchEvent(new Event('controllerchange'))
  } }
  expect(await applyWaitingUpdate()).toBe(true)
  workers.dispatchEvent(new Event('controllerchange'))
  expect(reload).toHaveBeenCalledTimes(1)
})
