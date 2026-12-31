import { useCallback, useEffect, useRef } from 'react'

interface TranscriptScrollMetrics {
  scrollTop: number
  scrollHeight: number
  clientHeight: number
}

interface TranscriptScrollChange {
  metrics: TranscriptScrollMetrics
  previousScrollTop: number
  following: boolean
}

const FOLLOW_THRESHOLD_PX = 24
const AT_END_PX = 1
const SCROLL_AWAY_KEYS = new Set(['ArrowUp', 'PageUp', 'Home'])

function distanceToEnd({ scrollTop, scrollHeight, clientHeight }: TranscriptScrollMetrics): number {
  return scrollHeight - scrollTop - clientHeight
}

export function shouldFollowTranscript(metrics: TranscriptScrollMetrics): boolean {
  return distanceToEnd(metrics) <= FOLLOW_THRESHOLD_PX
}

// Decides from a scroll event whether new streamed text should keep pulling the
// transcript to the end. Any upward move away from the very end stops following,
// even a small one inside the follow threshold (TOL-619).
export function nextTranscriptFollow({ metrics, previousScrollTop, following }: TranscriptScrollChange): boolean {
  if (distanceToEnd(metrics) <= AT_END_PX) return true
  if (metrics.scrollTop < previousScrollTop) return false
  if (metrics.scrollTop > previousScrollTop) return shouldFollowTranscript(metrics)
  return following
}

export function isScrollAwayIntent(event: { type: string; deltaY?: number; key?: string }): boolean {
  if (event.type === 'wheel') return (event.deltaY ?? 0) < 0
  return SCROLL_AWAY_KEYS.has(event.key ?? '')
}

function afterLayout(callback: () => void) {
  if (typeof window.requestAnimationFrame === 'function') window.requestAnimationFrame(callback)
  else callback()
}

export function useTranscriptFollow(messages: unknown, onScrollStateChange?: (scrolled: boolean) => void) {
  const containerRef = useRef<HTMLDivElement>(null)
  const followingRef = useRef(true)
  const lastScrollTopRef = useRef(0)
  const onScrollStateChangeRef = useRef(onScrollStateChange)

  useEffect(() => {
    onScrollStateChangeRef.current = onScrollStateChange
  }, [onScrollStateChange])

  const handleScroll = useCallback(() => {
    const element = containerRef.current
    if (!element) return
    followingRef.current = nextTranscriptFollow({
      metrics: element,
      previousScrollTop: lastScrollTopRef.current,
      following: followingRef.current,
    })
    lastScrollTopRef.current = element.scrollTop
    onScrollStateChangeRef.current?.(element.scrollTop > 1)
  }, [])

  // Wheel and key input arrive before their scroll event, so a token streamed in
  // between can no longer pull the reader back to the end.
  useEffect(() => {
    const element = containerRef.current
    if (!element) return
    const handleScrollIntent = (event: WheelEvent | KeyboardEvent) => {
      if (element.scrollTop > 0 && isScrollAwayIntent(event)) followingRef.current = false
    }
    element.addEventListener('wheel', handleScrollIntent, { passive: true })
    element.addEventListener('keydown', handleScrollIntent)
    return () => {
      element.removeEventListener('wheel', handleScrollIntent)
      element.removeEventListener('keydown', handleScrollIntent)
    }
  }, [])

  useEffect(() => {
    void messages
    const element = containerRef.current
    if (element && followingRef.current) {
      element.scrollTop = element.scrollHeight
      lastScrollTopRef.current = element.scrollTop
    }
    afterLayout(handleScroll)
  }, [messages, handleScroll])

  return { containerRef, handleScroll }
}
