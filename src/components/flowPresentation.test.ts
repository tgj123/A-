import { describe, expect, it } from 'vitest'
import { getFlowConnectorOpacity, getFlowLabelReveal, getFlowPixelRatio } from './flowPresentation'

describe('recording presentation', () => {
  it('only boosts undersampled recordings within the 2× renderer cap', () => {
    expect(getFlowPixelRatio(322, 1, true)).toBe(2)
    expect(getFlowPixelRatio(322, 1, false)).toBe(1)
    expect(getFlowPixelRatio(885, 1, true)).toBe(1)
    expect(getFlowPixelRatio(322, 3, true)).toBe(2)
  })

  it('reveals labels top to bottom and shows every row by the end of the handoff', () => {
    const states = (transition: number) => Array.from({ length: 32 }, (_, rank) => getFlowLabelReveal(transition, rank, 32))
    expect(states(0).every(v => v === 0)).toBe(true)
    const midpoint = states(.5)
    expect(midpoint[0]).toBeGreaterThan(midpoint[10])
    expect(midpoint[10]).toBeGreaterThan(0)
    expect(midpoint.at(-1)).toBe(0)
    expect(states(1).every(v => v === 1)).toBe(true)
    expect(getFlowLabelReveal(1, 0, 1)).toBe(1)
  })

  it('never draws an orphan connector and keeps early connector contrast lower', () => {
    expect(getFlowConnectorOpacity(.125, 0)).toBe(0)
    expect(getFlowConnectorOpacity(.125, 1)).toBeLessThan(getFlowConnectorOpacity(1, 1))
  })
})
