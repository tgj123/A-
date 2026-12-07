import { clamp } from '../playback/playbackModel'

/** Supersample a small desktop preview, without exceeding the existing 2× GPU budget. */
export function getFlowPixelRatio(width: number, deviceRatio: number, recording: boolean) {
  return clamp(Math.max(deviceRatio || 1, recording ? 860 / Math.max(width, 1) : 1), 1, 2)
}

/** Fade labels in from top to bottom on the shared transition clock. */
export function getFlowLabelReveal(transition: number, rank: number, count: number) {
  const start = .3 + (rank / Math.max(count - 1, 1)) * .3
  const local = clamp((transition - start) / .4)
  return 1 - (1 - local) ** 3
}

export function getFlowConnectorOpacity(progress: number, labelReveal: number) {
  // The early session has long connectors. Give them less contrast than real data.
  return labelReveal * (.18 + .19 * clamp((progress - .15) / .55))
}
