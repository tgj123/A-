import { describe, expect, it } from 'vitest'
import { CHART_START, getPlaybackFrame, PLAYBACK, STUDIO_PLAYBACK, TOTAL_DURATION, TRANSITION_END } from './playbackModel'

describe('one presentation clock', () => {
  it('plays the studio chart for 8 seconds and retains the final hold', () => {
    expect(STUDIO_PLAYBACK.chart).toBe(8000)
    expect(getPlaybackFrame(8000, STUDIO_PLAYBACK).phase).toBe('hold')
    expect(getPlaybackFrame(9600, STUDIO_PLAYBACK).phase).toBe('complete')
  })
  it('allows a measured entrance and enough reading time for the opening card', () => {
    expect(PLAYBACK.entrance).toBeGreaterThanOrEqual(1000)
    expect(PLAYBACK.overviewHold).toBeGreaterThanOrEqual(1000)
  })
  it('derives the handoff from the editable entrance and reading hold settings', () => {
    expect(PLAYBACK.entrance).toBeGreaterThan(0)
    expect(PLAYBACK.overviewHold).toBeGreaterThanOrEqual(0)
    expect(PLAYBACK.overview).toBe(PLAYBACK.entrance + PLAYBACK.overviewHold)
    expect(CHART_START).toBe(PLAYBACK.overview + PLAYBACK.transition - PLAYBACK.overlap)
    expect(TRANSITION_END).toBe(PLAYBACK.overview + PLAYBACK.transition)
    expect(TOTAL_DURATION).toBe(CHART_START + PLAYBACK.chart + PLAYBACK.hold)
    expect(PLAYBACK.overlap).toBeGreaterThan(0)
    expect(PLAYBACK.overlap).toBeLessThan(PLAYBACK.transition)
  })
  it.each([
    [0, 'overview', 0],
    [PLAYBACK.overview - 1, 'overview', 0],
    [PLAYBACK.overview, 'transition', 0],
    [CHART_START, 'transition', 0],
    [TRANSITION_END, 'chart', PLAYBACK.overlap / PLAYBACK.chart],
    [CHART_START + PLAYBACK.chart / 2, 'chart', 0.5],
    [CHART_START + PLAYBACK.chart, 'hold', 1],
    [TOTAL_DURATION - 1, 'hold', 1],
    [TOTAL_DURATION, 'complete', 1],
  ] as const)('maps %i ms to %s with no independent sector clocks', (elapsed, phase, progress) => {
    expect(getPlaybackFrame(elapsed).phase).toBe(phase)
    expect(getPlaybackFrame(elapsed).chartProgress).toBe(progress)
  })
  it('starts the curves while the overview is still leaving, without an empty handoff', () => {
    const frame = getPlaybackFrame(CHART_START + PLAYBACK.overlap / 2)
    expect(frame.phase).toBe('transition')
    expect(frame.chartProgress).toBeGreaterThan(0)
    expect(frame.transition).toBeGreaterThan(0)
    expect(frame.transition).toBeLessThan(1)
  })
  it('clamps seek and replay boundaries', () => {
    expect(getPlaybackFrame(-100).elapsed).toBe(0)
    expect(getPlaybackFrame(99999).elapsed).toBe(TOTAL_DURATION)
    expect(getPlaybackFrame(PLAYBACK.overview + PLAYBACK.transition / 2).transition).toBe(0.5)
    expect(getPlaybackFrame(TRANSITION_END).transition).toBe(1)
  })
})
