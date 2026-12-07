import { describe, expect, it } from 'vitest'
import { getPlaybackBoundaries, getPlaybackFrame, getStudioChartProgress, PLAYBACK, STUDIO_PLAYBACK } from './playbackModel'
import { isStudioRoute } from './presentationRoute'

describe('light recording studio', () => {
  it.each(['/am', '/ALL/'])('enables the studio for %s', (path) => {
    expect(isStudioRoute(path)).toBe(true)
  })

  it.each(['/', '/pm', '/capital', '/capital/am', '/capital/all', '/arena', '/flow'])('does not change %s', (path) => {
    expect(isStudioRoute(path)).toBe(false)
  })

  it('opens on the chart and holds only after drawing the final minute', () => {
    const { chartStart, chartEnd, transitionEnd, duration } = getPlaybackBoundaries(STUDIO_PLAYBACK)
    expect({ chartStart, chartEnd, transitionEnd, duration }).toEqual({
      chartStart: 0, chartEnd: 9400, transitionEnd: 0, duration: 11000,
    })
    expect(getPlaybackFrame(0, STUDIO_PLAYBACK)).toMatchObject({ phase: 'chart', chartProgress: 0, transition: 1 })
    expect(getPlaybackFrame(150, STUDIO_PLAYBACK).chartProgress).toBeGreaterThan(0)
    expect(getPlaybackFrame(chartEnd - 1, STUDIO_PLAYBACK).phase).toBe('chart')
    expect(getPlaybackFrame(chartEnd, STUDIO_PLAYBACK)).toMatchObject({ phase: 'hold', chartProgress: 1 })
    expect(getPlaybackFrame(duration, STUDIO_PLAYBACK)).toMatchObject({ phase: 'complete', chartProgress: 1 })
  })

  it('front-loads movement without jumping over the opening or changing the end', () => {
    expect(getStudioChartProgress(0)).toBe(0)
    expect(getStudioChartProgress(.05)).toBeGreaterThan(.05)
    expect(getStudioChartProgress(1)).toBe(1)
    for (let i = 1; i <= 1000; i++) {
      expect(getStudioChartProgress(i / 1000)).toBeGreaterThan(getStudioChartProgress((i - 1) / 1000))
    }
  })

  it('preserves the default overview and its transition', () => {
    expect(getPlaybackFrame(0).phase).toBe('overview')
    expect(getPlaybackFrame(PLAYBACK.overview)).toMatchObject({ phase: 'transition', chartProgress: 0 })
  })
})
