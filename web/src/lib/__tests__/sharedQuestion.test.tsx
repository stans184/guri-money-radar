import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, expect, it, vi } from 'vitest'
import IndicatorPage from '../../pages/IndicatorPage'
import SharedQuestionPage from '../../pages/SharedQuestion'
import { refresh } from '../store'
import { _resetMemoryForTests } from '../data'
import type { Point } from '../compute'

// jsdom lacks ECharts' canvas. Render the actual points passed to the chart.
vi.mock('../../components/Chart', () => ({
  default: ({ series }: { series: { points: Point[] }[] }) => <output>{series[0].points.map((p) => p.date).join(',')}</output>,
}))

afterEach(() => {
  vi.unstubAllGlobals()
  _resetMemoryForTests()
})

it('AC-17: opens an archived indicator question using the same snapshot for the card, chart and AI brief', async () => {
  const current = 'snap_20990415T073000KST'
  const archived = 'snap_20990408T073000KST'
  const id = 'ic4wsa'
  const ind = {
    id, name: '청구', publication_policy: 'public_series', unit: '건', diff_unit: '건', value_decimals: 0, frequency: 'weekly',
    pair_with_indicators: [], common_misreadings: [], interpretation_limits: [], source: { url: 'https://example.org', provider: 'FRED' },
  }
  const summary = (snapshot_id: string, day: string, value: number) => ({
    snapshot_id, decision_at: day + 'T07:30:00+09:00', series_ids: [id], build_mode: 'public',
    indicators: [{ ...ind, card_kind: 'data', observation_date: day, current_value: value, state: { data_validity: 'valid', schedule_state: 'on_schedule' } }],
  })
  const latest = summary(current, '2099-04-15', 998)
  const data: Record<string, unknown> = {
    'latest.json': { ...latest, summary: `snapshots/${current}/summary.json` },
    'catalog.json': { indicators: [ind] },
    'learning_cases.json': { cases: [], indicator_questions: [{ id: 'q_ic4wsa_why', indicator_id: id, text: '청구 변화는?', case_id: null }] },
    'snapshots/index.json': { snapshots: [{ snapshot_id: archived }, { snapshot_id: current }] },
    [`snapshots/${current}/summary.json`]: latest,
    [`snapshots/${archived}/summary.json`]: summary(archived, '2099-04-08', 512),
    'series/ic4wsa.json': {
      indicator_id: id, snapshot_id: current, decision_at: latest.decision_at,
      rows: [
        ['2099-01-07', 432, '2099-01-06T22:00:00Z', 0],
        ['2099-01-14', 467, '2099-01-13T22:00:00Z', 0],
        ['2099-04-08', 512, '2099-04-07T22:00:00Z', 0],
        ['2099-04-08', 513, '2099-04-14T22:00:00Z', 0],
        ['2099-04-15', 998, '2099-04-14T22:00:00Z', 0],
      ],
    },
  }
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal('fetch', async (url: string) => Response.json(data[url.split('data/')[1].split('?')[0]]))
  await refresh()
  const container = document.createElement('div')
  const root = createRoot(container)
  try {
    await act(async () => root.render(
      <MemoryRouter initialEntries={[`/q/q_ic4wsa_why?s=${archived}&p=3m`]}>
        <Routes>
          <Route path="/q/:questionId" element={<SharedQuestionPage />} />
          <Route path="/explore/:indicatorId" element={<IndicatorPage />} />
        </Routes>
      </MemoryRouter>,
    ))
    expect(container.textContent).toContain('512')
    expect(container.textContent).not.toContain('998')
    expect(container.querySelector('output')?.textContent).toBe('2099-01-07,2099-01-14,2099-04-08')
    const ask = [...container.querySelectorAll('button')].find((b) => b.textContent.includes('이 질문으로'))
    await act(async () => ask!.click())
    const brief = container.querySelector('pre')?.textContent
    expect(brief).toContain(archived)
    expect(brief).toContain('청구 변화는?')
    expect(brief).toContain('2099-04-08,512')
    expect(brief).toContain('2099-01-07,432')
    expect(brief).not.toMatch(/513|998/)
  } finally {
    await act(async () => root.unmount())
  }
})
