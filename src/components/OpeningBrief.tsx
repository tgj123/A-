import { useLayoutEffect, useRef, type ReactNode } from 'react'
import { gsap } from 'gsap'
import { PLAYBACK } from '../playback/playbackModel'
import type { ViewMode } from '../playback/presentationRoute'

export interface OpeningBriefProps {
  mode: ViewMode
  tradingDate: string
  elapsed: number
  reducedMotion: boolean
}

export const signed = (value: number) => `${value > 0 ? '+' : ''}${value.toFixed(2)}`
export const direction = (value: number | null | undefined) =>
  value == null || value === 0 ? '' : value > 0 ? 'positive' : 'negative'

/** Keep both intro layouts on the existing pause/replay clock. */
export function OpeningBrief({
  mode, elapsed, reducedMotion, children,
}: OpeningBriefProps & { children: ReactNode }) {
  const root = useRef<HTMLDivElement>(null)
  const animation = useRef<gsap.core.Timeline | null>(null)

  useLayoutEffect(() => {
    if (reducedMotion || !root.current) return
    const context = gsap.context(() => {
      const pieces = root.current!.querySelectorAll('[data-enter]')
      const seconds = PLAYBACK.entrance / 1000
      const timeline = gsap.timeline({ paused: true })
      const list = Array.from(pieces)
      const hero = root.current!.querySelector('[data-enter-hero]')
      // The headline and the featured figure establish the image immediately;
      // supporting figures follow on the same playback clock.
      list.forEach((piece, index) => {
        const start = index === 0 ? 0 : piece === hero ? .08 : .24 + (index - (hero ? 2 : 1)) * .25
        timeline.fromTo(piece, { opacity: 0, y: 16 }, {
          opacity: 1, y: 0, duration: Math.min(.42, seconds - start), ease: 'power3.out',
        }, start)
      })
      const exitStart = PLAYBACK.overview / 1000
      // Clear the supporting rows first; the featured figure stays for the next beat.
      list.slice().reverse().forEach((piece, index) => {
        timeline.to(piece, { opacity: 0, x: -28, duration: .42, ease: 'power2.in' }, exitStart + index * .065)
      })
      animation.current = timeline
    }, root)
    return () => { animation.current = null; context.revert() }
  }, [mode, reducedMotion])

  useLayoutEffect(() => {
    animation.current?.time(elapsed / 1000, true)
  }, [elapsed, mode, reducedMotion])

  return (
    <div className="opening-brief" ref={root}>
      {children}
    </div>
  )
}
