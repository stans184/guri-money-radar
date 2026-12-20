// 'AI로 더 알아보기': 화면의 핵심 내용을 글로 만들어 복사·공유한다.
// 앱은 어떤 AI 에도 연결하지 않는다 — 사용자가 쓰는 AI 앱(ChatGPT·Claude·Gemini 등)에 직접 붙여 넣는다.
import { useEffect, useMemo, useState } from 'react'
import { FOCUS_LABEL, type AiFocus } from '../lib/aiBrief'
import { IconCheck, IconCopy, IconShare, IconSparkle } from './icons'
import { Button, Segmented, Sheet, cx } from './ui'

export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text)
      return true
    }
  } catch {
    /* 아래 대체 방식 */
  }
  try {
    const ta = document.createElement('textarea')
    ta.value = text
    ta.setAttribute('readonly', '')
    ta.style.position = 'fixed'
    ta.style.top = '0'
    ta.style.opacity = '0'
    document.body.appendChild(ta)
    ta.select()
    ta.setSelectionRange(0, text.length)
    const ok = document.execCommand('copy')
    ta.remove()
    return ok
  } catch {
    return false
  }
}

/** 지금 화면 기준으로 글을 만드는 함수: 시트를 열 때와 관점을 바꿀 때 다시 부른다 */
export type BriefBuilder = (focus: AiFocus, question: string | null) => string

export function AskAISheet({
  open,
  onClose,
  build,
  question,
  initialFocus = 'understand',
  title = 'AI로 더 알아보기',
}: {
  open: boolean
  onClose: () => void
  build: BriefBuilder
  question?: string | null
  initialFocus?: AiFocus
  title?: string
}) {
  const [focus, setFocus] = useState<AiFocus>(initialFocus)
  const [q, setQ] = useState<string | null>(question ?? null)
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle')
  useEffect(() => {
    if (open) {
      setQ(question ?? null)
      setFocus(initialFocus)
      setState('idle')
    }
  }, [open, question, initialFocus])
  const text = useMemo(() => (open ? build(focus, q) : ''), [open, build, focus, q])
  useEffect(() => setState('idle'), [text])
  const canShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function'

  const copy = async () => setState((await copyText(text)) ? 'copied' : 'failed')
  const share = async () => {
    try {
      await navigator.share({ title, text })
    } catch {
      /* 사용자가 취소 */
    }
  }

  return (
    <Sheet open={open} onClose={onClose} title={title}>
      <div className="flex flex-col gap-4">
        <p className="text-[0.9375rem] leading-relaxed">
          지금 보는 자료의 <b>기간·수치·배경 설명</b>을 한 번에 복사합니다. ChatGPT, Claude, Gemini처럼 쓰고 있는 AI 앱에 붙여 넣어 이어서 물어보세요.
        </p>

        <div>
          <div className="mb-1.5 text-[0.8125rem] font-semibold text-muted">무엇을 물어볼까요?</div>
          <Segmented label="물어볼 방향" value={focus} onChange={setFocus} className="w-full" options={(Object.keys(FOCUS_LABEL) as AiFocus[]).map((f) => ({ value: f, label: FOCUS_LABEL[f] }))} />
        </div>

        {q && (
          <div className="flex items-start gap-2 rounded-xl bg-accent-soft p-3 text-sm">
            <span className="flex-1 leading-relaxed">
              <span className="font-semibold">함께 물어볼 질문</span> · {q}
            </span>
            <button type="button" onClick={() => setQ(null)} className="tap -my-2 -mr-2 shrink-0 px-2 text-[0.8125rem] font-semibold text-accent">
              빼기
            </button>
          </div>
        )}

        <div>
          <div className="mb-1.5 flex items-baseline justify-between text-[0.8125rem]">
            <span className="font-semibold text-muted">복사될 내용 미리 보기</span>
            <span className="num text-muted">{text.length.toLocaleString('ko-KR')}자</span>
          </div>
          <pre tabIndex={0} aria-label="복사될 내용" className="max-h-[34vh] select-text overflow-auto whitespace-pre-wrap break-words rounded-xl bg-raised p-3 font-sans text-xs leading-relaxed text-ink/85">
            {text}
          </pre>
        </div>

        <div className="flex flex-col gap-2">
          <Button kind="primary" onClick={copy} className="w-full">
            {state === 'copied' ? <IconCheck className="h-[18px] w-[18px]" /> : <IconCopy className="h-[18px] w-[18px]" />}
            {state === 'copied' ? '복사했어요' : '복사하기'}
          </Button>
          {canShare && (
            <Button onClick={share} className="w-full">
              <IconShare className="h-[18px] w-[18px]" />
              AI 앱으로 보내기
            </Button>
          )}
          <p role="status" aria-live="polite" className={cx('min-h-[1.25rem] text-center text-[0.8125rem]', state === 'failed' ? 'text-danger' : 'text-muted')}>
            {state === 'copied' ? '이제 AI 앱을 열고 입력창에 붙여 넣으세요.' : state === 'failed' ? '자동 복사가 막혀 있습니다. 미리 보기를 길게 눌러 전체 선택 후 복사하세요.' : ''}
          </p>
        </div>

        <ul className="list-disc pl-5 text-xs leading-relaxed text-muted">
          <li>이 앱은 AI에 직접 연결하지 않고, 복사한 내용을 어디에도 저장하거나 보내지 않습니다.</li>
          <li>AI 답변은 틀릴 수 있습니다. 숫자와 날짜는 출처에서 다시 확인하세요.</li>
          <li>계좌·잔액 같은 개인 금융 정보는 함께 붙여 넣지 마세요. 투자 판단의 근거로 쓰지 마세요.</li>
        </ul>
      </div>
    </Sheet>
  )
}

/** 버튼 + 시트 한 벌 */
export function AskAIButton({ build, label = 'AI로 더 알아보기', kind = 'secondary', className, question }: { build: BriefBuilder; label?: string; kind?: 'primary' | 'secondary'; className?: string; question?: string | null }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button kind={kind} onClick={() => setOpen(true)} className={className}>
        <IconSparkle className="h-[18px] w-[18px]" />
        {label}
      </Button>
      <AskAISheet open={open} onClose={() => setOpen(false)} build={build} question={question} />
    </>
  )
}

/** 지금 화면의 공유용 주소 (해시 라우터 기준) */
export function currentAppUrl(path: string): string {
  if (typeof window === 'undefined') return ''
  return `${window.location.origin}${window.location.pathname}#${path}`
}
