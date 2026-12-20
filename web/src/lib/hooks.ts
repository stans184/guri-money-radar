import { useEffect, useRef, useState, useCallback } from 'react'
import { loadUi, saveUi, peekUi } from './store'

/** 가상 키보드 높이(visualViewport)를 CSS 변수 --kb 로 반영 */
export function useKeyboardInset(): void {
  useEffect(() => {
    const vv = window.visualViewport
    if (!vv) return
    const update = () => {
      const kb = Math.max(0, window.innerHeight - vv.height - vv.offsetTop)
      document.documentElement.style.setProperty('--kb', `${Math.round(kb)}px`)
      document.documentElement.dataset.keyboard = kb > 120 ? 'open' : 'closed'
    }
    update()
    vv.addEventListener('resize', update)
    vv.addEventListener('scroll', update)
    return () => {
      vv.removeEventListener('resize', update)
      vv.removeEventListener('scroll', update)
    }
  }, [])
}

/** 요소 폭 재측정 (ResizeObserver) — 폴드 펼치기·접기, 분할 화면, 회전 */
export function useElementWidth<T extends HTMLElement>(): [React.RefObject<T | null>, number] {
  const ref = useRef<T | null>(null)
  const [w, setW] = useState(0)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const ro = new ResizeObserver((entries) => {
      for (const e of entries) setW(Math.round(e.contentRect.width))
    })
    ro.observe(el)
    setW(Math.round(el.getBoundingClientRect().width))
    return () => ro.disconnect()
  }, [])
  return [ref, w]
}

/** 기기명이 아닌 사용 가능 콘텐츠 폭으로 2열 전환 (720 CSS px, 양쪽 최소 폭 340px) */
export const TWO_COL_MIN = 720
export const COL_MIN = 340
export function isTwoColumn(width: number): boolean {
  return width >= TWO_COL_MIN && (width - 24) / 2 >= COL_MIN
}

/** IndexedDB 에 즉시 보존되는 초안 상태. 화면 배치와 무관하게 이어 쓰기. */
/** 이 기기 브라우저(localStorage)에 남기는 화면 설정 (기간·선택일 등) */
export function usePersistentUi<T>(key: string, fallback: T): [T, (v: T) => void] {
  const [v, setV] = useState<T>(() => peekUi<T>(key) ?? fallback)
  useEffect(() => {
    let alive = true
    loadUi<T>(key, fallback).then((x) => alive && setV(x))
    return () => {
      alive = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])
  const set = useCallback(
    (x: T) => {
      setV(x)
      saveUi(key, x)
    },
    [key],
  )
  return [v, set]
}

export function useNow(intervalMs = 60_000): Date {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const t = window.setInterval(() => setNow(new Date()), intervalMs)
    return () => window.clearInterval(t)
  }, [intervalMs])
  return now
}
