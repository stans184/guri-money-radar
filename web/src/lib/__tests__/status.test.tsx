import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router'
import { afterEach, expect, it, vi } from 'vitest'
import TodayPage from '../../pages/Today'
import { buildChangeBrief } from '../aiBrief'
import { getState, refresh } from '../store'

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

it('AC-07: holds an expired cached decision on Today and marks the domain unconfirmed in the AI brief', async () => {
  const latest = { snapshot_id: 'snap_20990101T090000KST', decision_at: '2099-01-01T00:00:00Z', series_ids: ['nfci'], summary: 'summary.json' }
  const data: Record<string, unknown> = {
    'latest.json': latest,
    'catalog.json': { indicators: [{ id: 'nfci', name: '금융환경', release: { grace_hours: 2 } }] },
    'learning_cases.json': { cases: [], indicator_questions: [] },
    'summary.json': {
      ...latest,
      indicators: [{ id: 'nfci', name: '금융환경', card_kind: 'data', current_value: 0, next_expected_at: '2099-01-02T00:00:00Z',
        state: { data_validity: 'valid', schedule_state: 'on_schedule' } }],
      diff_since_previous: { headline: null, changes: [] },
      checks: {
        volatility: {},
        co_deterioration: { domains: { credit: { indicator_id: 'nfci', state: 'not_deteriorating', label: '악화 미관측' } } },
        alert: { name: '점검', status: 'cleared', shown_status: 'cleared', previous_valid: { status: 'active' }, reasons: [], inputs: ['nfci'] },
      },
    },
  }
  vi.stubGlobal('fetch', async (url: string) => Response.json(data[url.split('data/')[1].split('?')[0]]))
  await refresh()
  const bundle = getState().bundle!
  const render = () => {
    const container = document.createElement('div')
    container.innerHTML = renderToStaticMarkup(<MemoryRouter><TodayPage /></MemoryRouter>)
    return container.textContent
  }
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2099-01-02T02:00:00Z'))
  expect(render()).not.toContain('판단 보류')
  vi.setSystemTime(new Date('2099-01-02T02:00:01Z'))
  const html = render()
  expect(html).toContain('판단 보류')
  expect(html).toContain('2099-01-01 09:00 KST')
  expect(html).toContain('이전 유효 판정: 악화 미관측')
  expect(html).toContain('금융환경: 예정 시각 초과')
  const brief = buildChangeBrief({ ...bundle, focus: 'understand', now: new Date() })
  expect(brief).toContain('신용: 아직 확인되지 않음')
  expect(brief).toContain('다음 발표 예정 시각 초과')
  expect(bundle.summary.checks.alert.status).toBe('cleared')
})
