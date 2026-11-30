import { describe, expect, it } from 'vitest'
import { parseCapitalFlow, selectCapitalSnapshot } from './marketOverview'

const row = (time: string, values = '10,-6,-4,3,7', date = '2026-11-17') => date + ' ' + time + ',' + values

describe('capital opening data', () => {
  it('retains all five API fields in their order, combining exact exchange timestamps', () => {
    expect(parseCapitalFlow([[row('11:30')], [row('11:30', '20,-12,-8,6,14')]])).toEqual([
      { date: '2026-11-17', time: '11:30', main: 30, small: -18, medium: -12, large: 9, superLarge: 21 },
    ])
  })
  it('does not publish single-exchange totals or mismatched minute/date pairs', () => {
    expect(parseCapitalFlow([[row('11:30')]])).toEqual([])
    expect(parseCapitalFlow([[row('11:30')], [row('11:29')]])).toEqual([])
    expect(parseCapitalFlow([[row('11:30')], [row('11:30', undefined, '2026-11-16')]])).toEqual([])
  })
  it('keeps missing, empty, non-finite fields unavailable but real zero valid', () => {
    const [point] = parseCapitalFlow([[row('11:30', '0,,NaN,3,Infinity')], [row('11:30', '0,6,2,3,7')]])
    expect(point).toMatchObject({ main: 0, small: null, medium: null, large: 6, superLarge: null })
    expect(parseCapitalFlow([[row('11:30', ',,,,')], [row('11:30')]])).toEqual([])
  })
  it('requires a valid calendar date and timestamp', () => {
    for (const stamp of ['2026-02-30 11:30', '2026-11-17 11:99', 'bad']) {
      expect(parseCapitalFlow([[stamp + ',1,2,3,4,5'], [stamp + ',1,2,3,4,5']])).toEqual([])
    }
  })
  it('selects actual common morning/latest timestamps without copying afternoon into morning', () => {
    const rows = [row('15:00'), row('11:29'), row('13:01'), row('11:30', undefined, '2026-11-16')]
    const points = parseCapitalFlow([rows, rows])
    expect(selectCapitalSnapshot(points, '2026-11-17', true)?.time).toBe('11:29')
    expect(selectCapitalSnapshot(points, '2026-11-17', false)?.time).toBe('15:00')
    expect(selectCapitalSnapshot(points, '2026-11-18', false)).toBeNull()
    expect(selectCapitalSnapshot(points.filter(p => p.time >= '13:00'), '2026-11-17', true)).toBeNull()
  })
  it('rejects points outside market hours and does not mutate its input', () => {
    const rows = [row('15:01'), row('12:00'), row('09:10'), row('11:30'), row('09:31')]
    const points = parseCapitalFlow([rows, rows])
    const original = [...points]
    expect(selectCapitalSnapshot(points, '2026-11-17', false)?.time).toBe('11:30')
    expect(points).toEqual(original)
  })
})
