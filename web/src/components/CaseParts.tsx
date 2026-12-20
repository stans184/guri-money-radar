// 학습 사례 공통 조각: 먼저 생각해 보기(적지 않음) → 나머지 자료 펼치기, 그리고 AI 로 넘기기
import { AskAIButton, type BriefBuilder } from './AskAI'
import { Button, Card, SectionTitle } from './ui'

export function ThinkFirst({ prompt, unsureLabel, revealed, onReveal }: { prompt: string; unsureLabel: string; revealed: boolean; onReveal: () => void }) {
  return (
    <Card>
      <SectionTitle>먼저 생각해 보기</SectionTitle>
      <p className="text-[0.9375rem] leading-relaxed">{prompt}</p>
      {!revealed ? (
        <>
          <p className="mt-1 text-xs leading-relaxed text-muted">적어 두지 않아도 됩니다. 머릿속으로 가설 하나를 정한 뒤 다음 자료를 펼쳐 비교해 보세요.</p>
          <div className="mt-3 flex flex-col gap-2">
            <Button kind="primary" onClick={onReveal} className="w-full">
              생각해 봤어요 — 다음 자료 펼치기
            </Button>
            <Button onClick={onReveal} className="w-full">
              {unsureLabel}
            </Button>
          </div>
        </>
      ) : (
        <p className="mt-2 text-sm font-semibold text-ok">다음 자료를 펼쳤습니다. 처음 생각과 무엇이 같고 다른지 비교해 보세요.</p>
      )}
    </Card>
  )
}

export function CaseAskCard({ build, revealed }: { build: BriefBuilder; revealed: boolean }) {
  return (
    <Card>
      <SectionTitle>AI로 더 알아보기</SectionTitle>
      <p className="mb-3 text-sm leading-relaxed text-muted">
        {revealed ? '이 사례의 수치·비교 구간·경쟁 설명·해석 경계를 복사해 쓰고 있는 AI에 이어서 물어봅니다.' : '지금 펼친 자료까지만 복사합니다. 먼저 생각해 본 뒤 나머지를 펼치면 더 많은 내용이 담깁니다.'}
      </p>
      <AskAIButton kind={revealed ? 'primary' : 'secondary'} build={build} className="w-full" />
    </Card>
  )
}
