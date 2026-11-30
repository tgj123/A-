import { useCallback, useEffect, useRef, useState } from 'react'
import { clamp, getPlaybackFrame, TOTAL_DURATION } from './playbackModel'

/** One monotonic clock drives the entire presentation, including every sector. */
export function usePlayback(ready: boolean) {
  const [elapsed, setElapsed] = useState(0)
  const [running, setRunning] = useState(true)
  const [hidden, setHidden] = useState(document.hidden)
  const [reducedMotion, setReducedMotion] = useState(
    () => window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  )
  const elapsedRef = useRef(0)
  const clockVersion = useRef(0)
  const [seekVersion, setSeekVersion] = useState(0)
  const seek = useCallback((time: number) => {
    // Invalidate already-queued frames immediately, before React effect cleanup.
    clockVersion.current++
    elapsedRef.current = clamp(time, 0, TOTAL_DURATION)
    setElapsed(elapsedRef.current)
    setSeekVersion((value) => value + 1)
  }, [])
  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)')
    const motion = () => setReducedMotion(media.matches)
    const visibility = () => setHidden(document.hidden)
    media.addEventListener('change', motion)
    document.addEventListener('visibilitychange', visibility)
    return () => {
      media.removeEventListener('change', motion)
      document.removeEventListener('visibilitychange', visibility)
    }
  }, [])
  // Reduced-motion users see the finished data; manual playback remains available.
  useEffect(() => {
    if (ready && reducedMotion) {
      seek(TOTAL_DURATION)
      setRunning(false)
    }
  }, [ready, reducedMotion, seek])
  useEffect(() => {
    if (!ready || !running || hidden || elapsedRef.current >= TOTAL_DURATION)
      return
    const version = clockVersion.current
    let frame = 0
    const origin = performance.now() - elapsedRef.current
    const tick = (now: number) => {
      if (version !== clockVersion.current) return
      const next = clamp(now - origin, elapsedRef.current, TOTAL_DURATION)
      // 不用毫秒阈值跳帧，否则刷新间隔的微小波动会造成节奏不均。
      elapsedRef.current = next
      setElapsed(next)
      if (next < TOTAL_DURATION) frame = requestAnimationFrame(tick)
      else setRunning(false)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [ready, running, hidden, seekVersion])
  const restart = useCallback(() => {
    seek(0)
    setRunning(true)
  }, [seek])
  const toggle = useCallback(() => {
    if (elapsedRef.current >= TOTAL_DURATION) {
      seek(0)
      setRunning(true)
    } else setRunning((value) => !value)
  }, [seek])
  return {
    ...getPlaybackFrame(elapsed),
    running,
    reducedMotion,
    seek,
    restart,
    toggle,
  }
}
