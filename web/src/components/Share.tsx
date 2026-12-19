import { useState } from 'react'
import { buildShareUrl } from '../lib/share'
import { Button } from './ui'

/** 질문 링크 복사: 공개 질문 ID + 공개 snapshot_id + 선택 기간만 (개인 메모·답변 제외) */
export function ShareButton({ questionId, snapshotId, period }: { questionId: string; snapshotId: string; period: string }) {
  const [state, setState] = useState<'idle' | 'copied' | 'manual'>('idle')
  let url = ''
  try {
    url = buildShareUrl({ questionId, snapshotId, period })
  } catch {
    return null
  }
  const copy = async () => {
    try {
      if (navigator.share && /Android|iPhone|iPad/i.test(navigator.userAgent)) {
        await navigator.share({ title: 'Guri Money Radar 질문', url })
        setState('copied')
        return
      }
      await navigator.clipboard.writeText(url)
      setState('copied')
    } catch {
      setState('manual')
    }
  }
  return (
    <div className="flex flex-col gap-1">
      <div className="flex flex-wrap items-center gap-2">
        <Button onClick={copy}>질문 링크 복사</Button>
        <span className="text-xs text-muted">{state === 'copied' ? '복사했습니다 — 개인 메모는 담기지 않습니다' : '질문·기준 스냅샷·기간만 담깁니다'}</span>
      </div>
      {state === 'manual' && <input readOnly value={url} onFocus={(e) => e.currentTarget.select()} className="tap w-full rounded-lg border border-line bg-raised px-2 text-xs" aria-label="질문 링크" />}
    </div>
  )
}
