const entrance = 800 // 模块入场时长（毫秒）
const overviewHold = 600 // 入场完成后的首页停留时长（毫秒），1000 = 1 秒

export const PLAYBACK = {
  entrance,
  overviewHold,
  overview: entrance + overviewHold,
  transition: 1000,
  overlap: 350,
  chart: 6500,
  hold: 1000,
} as const
// /am and /all start on the chart itself, without an opening scene.
export const STUDIO_PLAYBACK = {
  entrance: 0,
  overviewHold: 0,
  overview: 0,
  transition: 0,
  overlap: 0,
  chart: 7500,
  hold: 1600,
} as const
export const STUDIO_LABEL_ENTRANCE = 510

/** Front-load a little screen time without skipping any of the time series. */
export function getStudioChartProgress(rawProgress: number): number {
  const p = clamp(rawProgress)
  return p + .11 * (1 - p) * (1 - (1 - p) ** 26)
}

type PlaybackTiming = { [K in keyof typeof PLAYBACK]: number }

export function getPlaybackBoundaries(timing: PlaybackTiming) {
  const transitionEnd = timing.overview + timing.transition
  const chartStart = transitionEnd - timing.overlap
  const chartEnd = chartStart + timing.chart
  return { transitionEnd, chartStart, chartEnd, duration: chartEnd + timing.hold }
}

// Curve growth begins before the last overview cards leave: no empty interstitial.
const defaultBoundaries = getPlaybackBoundaries(PLAYBACK)
export const TRANSITION_END = defaultBoundaries.transitionEnd
export const CHART_START = defaultBoundaries.chartStart
export const TOTAL_DURATION = defaultBoundaries.duration
export type PlaybackPhase =
  'overview' | 'transition' | 'chart' | 'hold' | 'complete'
export const clamp = (value: number, min = 0, max = 1) =>
  Math.min(max, Math.max(min, value))

export function getPlaybackFrame(elapsed: number, timing: PlaybackTiming = PLAYBACK) {
  const { transitionEnd, chartStart, chartEnd, duration } = getPlaybackBoundaries(timing)
  const time = clamp(elapsed, 0, duration)
  const phase: PlaybackPhase =
    time < timing.overview
      ? 'overview'
      : time < transitionEnd
        ? 'transition'
        : time < chartEnd
          ? 'chart'
          : time < duration
            ? 'hold'
            : 'complete'
  const transition = timing.transition > 0 ? clamp((time - timing.overview) / timing.transition) : 1
  return {
    phase,
    elapsed: time,
    progress: time / duration,
    chartProgress: clamp((time - chartStart) / timing.chart),
    transition: transition * transition * (3 - 2 * transition),
  }
}
