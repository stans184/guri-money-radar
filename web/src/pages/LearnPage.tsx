// 학습 탭: 학습 사례, 각자의 AI 로 더 알아보는 방법, 선택 진입 연구 영역
import { DataGate, PageTitle } from '../components/Layout'
import { IconCopy, IconSparkle } from '../components/icons'
import { Card, GroupHeader, InsetList, RowLink } from '../components/ui'
import { useApp } from '../lib/store'

export default function LearnPage() {
  return (
    <DataGate>
      <Learn />
    </DataGate>
  )
}

const STEPS = [
  { title: '차트를 고릅니다', text: '탐색에서 지표를 열고 기간을 고르세요. 차트를 탭해 날짜를 고정하면 그 날짜도 함께 담깁니다.' },
  { title: 'AI로 더 알아보기 → 복사', text: '흐름 이해 · 원인 찾기 · 과거 비교 중 물어볼 방향을 고르고 복사합니다. 무엇이 담기는지 미리 보기로 확인할 수 있습니다.' },
  { title: '쓰는 AI 앱에 붙여 넣기', text: 'ChatGPT, Claude, Gemini 등 평소 쓰는 AI 앱의 입력창에 붙여 넣고 이어서 질문하세요. 휴대폰에서는 ‘AI 앱으로 보내기’로 바로 넘길 수도 있습니다.' },
]

const TIPS = [
  '웹 검색이 되는 AI를 쓰면 같은 기간의 뉴스·발표까지 찾아 달라고 할 수 있습니다.',
  'AI가 말한 숫자·날짜는 복사한 자료나 원 출처와 다시 맞춰 보세요. 그럴듯하지만 틀린 답이 나올 수 있습니다.',
  '“이 설명을 약하게 만드는 자료는 무엇인가요?”처럼 반대 근거를 물어보면 한쪽으로 쏠린 해석을 줄일 수 있습니다.',
  '계좌·잔액·보유 종목 같은 개인 금융 정보는 붙여 넣지 마세요. 이 앱은 투자 판단을 돕지 않습니다.',
]

function Learn() {
  const b = useApp().bundle!
  return (
    <div className="flex flex-col gap-6">
      <PageTitle sub="사례로 숫자 읽는 연습을 하고, 더 궁금한 점은 각자 쓰는 AI로 이어서 알아보세요.">학습</PageTitle>

      <section>
        <GroupHeader>학습 사례</GroupHeader>
        <Card className="overflow-hidden p-0">
          <InsetList>
            {b.cases.cases.map((c) => (
              <li key={c.id}>
                <RowLink to={`/case/${c.id}`}>
                  <span className="block text-xs font-semibold text-muted">{c.short_title}</span>
                  <span className="block font-semibold leading-snug">{c.title}</span>
                </RowLink>
              </li>
            ))}
          </InsetList>
        </Card>
      </section>

      <section>
        <GroupHeader>AI로 더 알아보는 법</GroupHeader>
        <Card>
          <div className="mb-3 flex items-center gap-2">
            <IconSparkle className="h-5 w-5 text-accent" />
            <h2 className="text-[1.0625rem] font-semibold">앱은 자료를 정리하고, 분석은 각자의 AI로</h2>
          </div>
          <p className="text-sm leading-relaxed text-muted">이 앱은 AI에 연결하지 않습니다. 대신 지금 보고 있는 차트의 기간·수치·배경 설명을 한 번에 복사해, 쓰고 있는 AI에게 넘길 수 있게 해 줍니다.</p>
          <ol className="mt-4 flex flex-col gap-3">
            {STEPS.map((s, i) => (
              <li key={s.title} className="flex gap-3">
                <span aria-hidden className="num flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-accent-soft text-sm font-bold text-accent">
                  {i + 1}
                </span>
                <div>
                  <div className="font-semibold">{s.title}</div>
                  <p className="text-sm leading-relaxed text-muted">{s.text}</p>
                </div>
              </li>
            ))}
          </ol>
          <div className="mt-4 rounded-xl bg-raised p-3">
            <div className="mb-1 flex items-center gap-1.5 text-[0.8125rem] font-semibold text-muted">
              <IconCopy className="h-4 w-4" />잘 물어보는 요령
            </div>
            <ul className="list-disc pl-5 text-sm leading-relaxed">
              {TIPS.map((t) => (
                <li key={t}>{t}</li>
              ))}
            </ul>
          </div>
        </Card>
      </section>

      <section>
        <GroupHeader>선택 진입</GroupHeader>
        <Card className="overflow-hidden p-0">
          <RowLink to="/lab">
            <span className="block font-semibold">연구 영역 열기</span>
            <span className="block text-xs leading-relaxed text-muted">과거 날짜 이후를 가리는 복습 모드, 조건별 분포·표본 수 비교처럼 직접 실험하는 기능입니다. 매매 신호를 제공하지 않습니다.</span>
          </RowLink>
        </Card>
      </section>
    </div>
  )
}
