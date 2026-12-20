import { afterEach, expect, it, vi } from 'vitest'
import { _resetMemoryForTests, getSeries, getSnapshotSummary, refreshData } from '../data'
import { getState, refresh } from '../store'

const sid = 'snap_20990115T073000KST'
const older = 'snap_20990114T073000KST'
const decision = '2099-01-15T07:30:00+09:00'

function serve(snapshot_id = sid, decision_at = decision) {
  const meta = { snapshot_id, decision_at, series_ids: ['dgs10', 'nfci'], build_mode: 'public' }
  const summary = { ...meta, indicators: meta.series_ids.map((id) => ({ id, card_kind: 'data', current_value: 4 })) }
  const series = { snapshot_id, decision_at, indicator_id: 'dgs10', rows: [['2099-01-12', 4, '2099-01-13T01:00:00Z', 0]] }
  const responses: Record<string, unknown> = {
    'latest.json': { ...meta, summary: `snapshots/${snapshot_id}/summary.json` },
    [`snapshots/${snapshot_id}/summary.json`]: summary,
    'catalog.json': { indicators: [{ id: 'dgs10' }, { id: 'nfci' }] },
    'learning_cases.json': { cases: [], indicator_questions: [] },
    'series/dgs10.json': series,
    'series/nfci.json': { ...series, indicator_id: 'nfci' },
    'snapshots/index.json': { snapshots: [{ snapshot_id: older }] },
    [`snapshots/${older}/summary.json`]: { ...summary, snapshot_id: older, decision_at: '2099-01-14T07:30:00+09:00' },
  }
  vi.stubGlobal('fetch', async (url: string) => Response.json(responses[url.split('data/')[1].split('?')[0]]))
  return { summary, series }
}

function memoryCache() {
  const saved = new Map<string, Response>()
  const cache = {
    put: async (key: string, value: Response) => saved.set(key, value),
    match: async (key: string) => saved.get(key)?.clone(),
    keys: async () => Array.from(saved.keys(), (key) => new Request(new URL(key, location.origin))),
    delete: async (req: Request) => saved.delete(req.url.slice(location.origin.length)),
  }
  vi.stubGlobal('caches', { open: async () => cache })
  return cache
}

afterEach(() => {
  vi.unstubAllGlobals()
  _resetMemoryForTests()
})

it.each(['wrong indicator', 'wrong cutoff', 'missing rows', 'invalid availability', 'inconsistent series list'])(
  'keeps the last usable snapshot on %s', async (problem) => {
    memoryCache()
    serve(older, '2099-01-14T07:30:00+09:00')
    expect((await refreshData()).syncState).toBe('online_fresh')
    _resetMemoryForTests()
    const { series, summary } = serve()
    if (problem === 'wrong indicator') series.indicator_id = 'dfii10'
    if (problem === 'wrong cutoff') series.decision_at = '2099-01-13T00:00:00Z'
    if (problem === 'missing rows') series.rows = []
    if (problem === 'invalid availability') series.rows[0][2] = 'invalid'
    if (problem === 'inconsistent series list') summary.series_ids = ['nfci']
    expect(await refreshData()).toMatchObject({ syncState: 'refresh_failed', summary: { snapshot_id: older } })
    vi.stubGlobal('fetch', async () => { throw new Error('offline') })
    expect((await getSeries('dgs10', older, '2099-01-14T07:30:00+09:00')).snapshot_id).toBe(older)
  },
)

it.each(['denied', 'quota'])('keeps online data usable when the Cache API fails (%s)', async (failure) => {
  const cache = memoryCache()
  const fail = async () => { throw new Error(failure) }
  if (failure === 'denied') vi.stubGlobal('caches', { open: fail })
  else cache.put = fail
  serve()
  const result = await refreshData()
  expect(result.syncState).toBe('online_fresh')
  if (!('latest' in result)) throw new Error('no bundle')
  expect((await getSeries('nfci', sid, decision)).indicator_id).toBe('nfci')
  expect((await getSnapshotSummary(older, result))?.snapshot_id).toBe(older)
})

it('rejects an invalid clock on a lazy-loaded series even when the snapshot ID matches', async () => {
  serve()
  vi.stubGlobal('fetch', async () => Response.json({ indicator_id: 'nfci', snapshot_id: sid, decision_at: 'invalid', rows: [] }))
  await expect(getSeries('nfci', sid, decision)).rejects.toThrow()
})

it('keeps a newer in-memory snapshot if saving it failed and the network then disconnects', async () => {
  const cache = memoryCache()
  serve(older, '2099-01-14T07:30:00+09:00')
  await refresh()
  cache.put = async () => { throw new Error('quota') }
  serve()
  await refresh()
  expect(getState().bundle?.summary.snapshot_id).toBe(sid)
  vi.stubGlobal('fetch', async () => { throw new Error('offline') })
  await refresh()
  expect(getState().syncState).toBe('refresh_failed')
  expect(getState().bundle?.summary.snapshot_id).toBe(sid)
})
