import { describe, expect, it } from 'vitest'
import { buildChartTimeline, sampleSeries } from './chartModel'
import type { SectorFlow } from '../types'

describe('shared sector minute timeline', () => {
  const points = [
    { time: '09:30', value: 0 },
    { time: '09:32', value: 20 },
    { time: '09:33', value: 5 },
  ]
  it('interpolates missing minutes, rather than stretching each sector by its own length', () => {
    expect(sampleSeries(points, ['09:30', '09:31', '09:32', '09:33'])).toEqual([
      0, 10, 20, 5,
    ])
  })
  it('keeps actual endpoints and never mutates the source values', () => {
    const original = structuredClone(points)
    expect(sampleSeries(points, ['09:29', '09:30', '09:33', '09:34'])).toEqual([
      0, 0, 5, 5,
    ])
    expect(points).toEqual(original)
  })
  it('compresses the lunch break without fabricating intermediate market timestamps', () => {
    const sectors = [
      {
        minuteFlow: [
          { time: '11:30', value: 1 },
          { time: '13:00', value: 2 },
        ],
      },
      {
        minuteFlow: [
          { time: '09:30', value: 0 },
          { time: '11:30', value: 4 },
        ],
      },
    ] as SectorFlow[]
    expect(buildChartTimeline(sectors)).toEqual(['09:30', '11:30', '13:00'])
  })
  it('keeps one-point datasets valid for the chart renderer', () => {
    const timeline = buildChartTimeline([
      { minuteFlow: [{ time: '10:00', value: -5 }] },
    ] as SectorFlow[])
    expect(timeline).toEqual(['10:00', '10:00'])
    expect(sampleSeries([{ time: '10:00', value: -5 }], timeline)).toEqual([
      -5, -5,
    ])
  })
})
