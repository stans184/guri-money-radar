// AC-17: 공개 질문 링크에는 질문 ID + snapshot_id + 기간만 담긴다
import { describe, expect, it } from 'vitest'
import { buildSharePath, buildShareUrl, parseShareParams } from '../share'

describe('public question link (AC-17)', () => {
  it('contains only public question id, snapshot id and period', () => {
    const path = buildSharePath({ questionId: 'case_a_rates', snapshotId: 'snap_20991015T073000KST', period: '4w' })
    expect(path).toBe('#/q/case_a_rates?s=snap_20991015T073000KST&p=4w')
    const url = new URL(buildShareUrl({ questionId: 'case_a_rates', snapshotId: 'snap_20991015T073000KST', period: '4w' }, 'https://stans184.github.io', '/guri-money-radar/'))
    expect(url.pathname).toBe('/guri-money-radar/')
    expect(url.search).toBe('')
    const params = new URLSearchParams(url.hash.split('?')[1])
    expect([...params.keys()].sort()).toEqual(['p', 's'])
  })

  it('refuses arbitrary text that could carry personal notes', () => {
    expect(() => buildSharePath({ questionId: '내 메모', snapshotId: 'snap_20991015T073000KST', period: '4w' })).toThrow()
    expect(() => buildSharePath({ questionId: 'case_a_rates', snapshotId: 'snap_x', period: '4w' })).toThrow()
    expect(() => buildSharePath({ questionId: 'case_a_rates', snapshotId: 'snap_20991015T073000KST', period: 'my note' })).toThrow()
  })

  it('parses only valid links and ignores extra parameters', () => {
    const p = parseShareParams('q_dgs10_why', new URLSearchParams('s=snap_20991015T073000KST&p=1y&note=secret'))
    expect(p).toEqual({ questionId: 'q_dgs10_why', snapshotId: 'snap_20991015T073000KST', period: '1y' })
    expect(parseShareParams('q_dgs10_why', new URLSearchParams('s=bad'))).toBeNull()
    expect(parseShareParams('../x', new URLSearchParams('s=snap_20991015T073000KST'))).toBeNull()
  })
})
