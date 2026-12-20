// '왜 봐야 하나' 카드: 지표가 시장·경제에서 맡는 역할, 알아둘 점, 지난 사례, 더 읽을 자료
import type { IndicatorBackground } from '../lib/types'
import { Card, Details, ExternalLink } from './ui'
import { IconBook, IconClock, IconLightbulb } from './icons'

export function BackgroundCard({ background, name }: { background: IndicatorBackground | undefined; name: string }) {
  if (!background) return null
  const episodes = background.episodes ?? []
  return (
    <Card>
      <div className="mb-2 flex items-center gap-2">
        <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-accent-soft text-accent" aria-hidden>
          <IconLightbulb className="h-[18px] w-[18px]" />
        </span>
        <h2 className="text-[1.0625rem] font-semibold">왜 봐야 하나</h2>
      </div>
      <p className="text-[0.9375rem] leading-relaxed">{background.why}</p>

      {background.key_points.length > 0 && (
        <ul className="mt-3 flex flex-col gap-2" aria-label={`${name} — 알아둘 점`}>
          {background.key_points.map((p) => (
            <li key={p} className="flex gap-2.5 text-sm leading-relaxed">
              <span aria-hidden className="mt-[0.55em] h-1.5 w-1.5 shrink-0 rounded-full bg-accent" />
              <span>{p}</span>
            </li>
          ))}
        </ul>
      )}

      <div className="mt-3">
        <Details summary={episodes.length ? `지난 사례 ${episodes.length}가지 · 출처 ${background.refs.length}건` : `출처 ${background.refs.length}건`}>
          <div className="flex flex-col gap-4">
            {episodes.length > 0 && (
              <section>
                <h3 className="mb-1.5 flex items-center gap-1.5 text-[0.8125rem] font-semibold text-muted">
                  <IconClock className="h-4 w-4" /> 지난 사례
                </h3>
                <ul className="flex flex-col gap-1.5">
                  {episodes.map((e) => (
                    <li key={e} className="leading-relaxed">
                      {e}
                    </li>
                  ))}
                </ul>
              </section>
            )}
            <section>
              <h3 className="mb-1.5 flex items-center gap-1.5 text-[0.8125rem] font-semibold text-muted">
                <IconBook className="h-4 w-4" /> 더 읽을 자료
              </h3>
              <ul className="flex flex-col gap-1.5">
                {background.refs.map((r) => (
                  <li key={r.url}>
                    <ExternalLink href={r.url} className="font-medium">
                      {r.label}
                    </ExternalLink>
                  </li>
                ))}
              </ul>
            </section>
            <p className="text-xs text-muted">조사 시점의 공개 자료를 정리한 배경 설명입니다. 매수·매도 판단이 아니며, 원인을 단정하지 않습니다.</p>
          </div>
        </Details>
      </div>
    </Card>
  )
}
