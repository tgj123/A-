import { useLayoutEffect, useMemo, useRef, type ReactNode } from 'react'
import { gsap } from 'gsap'
import { PLAYBACK } from '../playback/playbackModel'
import type { ViewMode } from '../playback/presentationRoute'
import { getReportEdition } from '../utils/reportEdition'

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
  mode, tradingDate, elapsed, reducedMotion, children,
}: OpeningBriefProps & { children: ReactNode }) {
  const root = useRef<HTMLDivElement>(null)
  const animation = useRef<gsap.core.Timeline | null>(null)
  const edition = useMemo(() => getReportEdition(mode, tradingDate), [mode, tradingDate])

  useLayoutEffect(() => {
    if (reducedMotion || !root.current) return
    const context = gsap.context(() => {
      const pieces = root.current!.querySelectorAll('[data-enter]')
      const seconds = PLAYBACK.entrance / 1000
      const duration = seconds * 0.55
      const timeline = gsap.timeline({ paused: true })
      timeline.fromTo(pieces, { opacity: 0, y: 14 }, {
        opacity: 1, y: 0, duration,
        stagger: (seconds - duration) / Math.max(1, pieces.length - 1),
        ease: 'power2.out',
      }, 0)
      // Child motion shares the same seekable clock as the parent and exit animation.
      timeline.fromTo('[data-enter-side="left"]', { x: -12 }, { x: 0, duration: seconds * 0.55, ease: 'power2.out' }, seconds * 0.2)
      timeline.fromTo('[data-enter-side="right"]', { x: 12 }, { x: 0, duration: seconds * 0.55, ease: 'power2.out' }, seconds * 0.2)
      timeline.to(pieces, {
        opacity: 0, y: -18, duration: 0.36, stagger: 0.035, ease: 'power2.in',
      }, PLAYBACK.overview / 1000)
      animation.current = timeline
    }, root)
    return () => { animation.current = null; context.revert() }
  }, [mode, reducedMotion])

  useLayoutEffect(() => {
    animation.current?.time(elapsed / 1000, true)
  }, [elapsed, mode, reducedMotion])

  return (
    <div className="opening-brief" ref={root}>
      <div className="opening-dateline" data-enter>
        <time dateTime={edition.date}>{edition.dateLabel}</time>
        <span>{edition.session}</span>
      </div>
      {children}
    </div>
  )
}
