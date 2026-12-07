import { describe, expect, it } from 'vitest'
import { getCapitalReadings, selectCapitalHighlight } from './capitalReadings'
import type { CapitalSnapshot } from './marketOverview'

const snapshot: CapitalSnapshot = {
  date: '2026-11-17', time: '11:30', main: 300,
  superLarge: 100, large: 200, medium: 400, small: -700,
}

describe('capital order-size readings', () => {
  it('maps each API field to its own order-size label, not investor identities', () => {
    expect(getCapitalReadings(snapshot).map(({ id, label, value }) => ({ id, label, value }))).toEqual([
      { id: 'superLarge', label: '超大单', value: 100 },
      { id: 'large', label: '大单', value: 200 },
      { id: 'medium', label: '中单', value: 400 },
      { id: 'small', label: '小单', value: -700 },
    ])
    expect(getCapitalReadings(snapshot).every(r => r.basis === '净流入')).toBe(true)
  })
  it('does not require main flow to show the independently returned order-size fields', () => {
    expect(getCapitalReadings({ ...snapshot, main: null }).map(r => r.value)).toEqual([100, 200, 400, -700])
  })
  it('does not infer missing sizes from the main flow or other sizes', () => {
    expect(getCapitalReadings({ ...snapshot, superLarge: null, small: null }).map(r => r.value)).toEqual([null, 200, 400, null])
  })
  it('preserves genuine zero and rejects missing or non-finite amounts independently', () => {
    expect(getCapitalReadings({ ...snapshot, superLarge: 0, large: Infinity, medium: NaN, small: null }).map(r => r.value)).toEqual([0, null, null, null])
    expect(getCapitalReadings(null).every(r => r.value === null)).toBe(true)
  })
})

describe('opening capital highlight', () => {
  it('uses the largest absolute net reading, regardless of sign', () => {
    expect(selectCapitalHighlight(getCapitalReadings(snapshot))).toMatchObject({ id: 'small', value: -700 })
  })

  it('keeps the first real reading on ties and accepts zero without inventing missing data', () => {
    expect(selectCapitalHighlight(getCapitalReadings({ ...snapshot, superLarge: null, large: 0, medium: null, small: 0 })))
      .toMatchObject({ id: 'large', value: 0 })
    expect(selectCapitalHighlight(getCapitalReadings(null))).toBeNull()
  })
})
