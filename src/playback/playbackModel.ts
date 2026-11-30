const entrance = 850 // 模块入场时长（毫秒）
const overviewHold = 450 // 入场完成后的首页停留时长（毫秒），1000 = 1 秒

export const PLAYBACK = {
  entrance,
  overviewHold,
  overview: entrance + overviewHold,
  transition: 500,
  overlap: 250,
  chart: 6500,
  hold: 1000,
} as const
// Curve growth begins before the last overview cards leave: no empty interstitial.
export const TRANSITION_END = PLAYBACK.overview + PLAYBACK.transition
export const CHART_START = TRANSITION_END - PLAYBACK.overlap
export const TOTAL_DURATION = CHART_START + PLAYBACK.chart + PLAYBACK.hold
export type PlaybackPhase =
  'overview' | 'transition' | 'chart' | 'hold' | 'complete'
export const clamp = (value: number, min = 0, max = 1) =>
  Math.min(max, Math.max(min, value))

export function getPlaybackFrame(elapsed: number) {
  const time = clamp(elapsed, 0, TOTAL_DURATION)
  const chartEnd = CHART_START + PLAYBACK.chart
  const phase: PlaybackPhase =
    time < PLAYBACK.overview
      ? 'overview'
      : time < TRANSITION_END
        ? 'transition'
        : time < chartEnd
          ? 'chart'
          : time < TOTAL_DURATION
            ? 'hold'
            : 'complete'
  const transition = clamp((time - PLAYBACK.overview) / PLAYBACK.transition)
  return {
    phase,
    elapsed: time,
    progress: time / TOTAL_DURATION,
    chartProgress: clamp((time - CHART_START) / PLAYBACK.chart),
    transition: transition * transition * (3 - 2 * transition),
  }
}
