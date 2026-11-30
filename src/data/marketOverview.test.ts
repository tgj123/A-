import { describe, expect, it } from 'vitest'
import {
  getOverviewTotals,
  getBreadthSegments,
  parseIndexQuotes,
  parseMainFlow,
  parseTencentIndexQuotes,
} from './marketOverview'

describe('parseTencentIndexQuotes', () => {
  it('识别沪港日期与报价，不把缺失的涨跌家数当作零', () => {
    const row = Array.from({ length: 36 }, () => '')
    row[3] = '3664.28'
    row[30] = '20261130143751'
    row[31] = '57.79'
    row[32] = '1.60'
    row[35] = '3664.28/123/999301898047'
    const hk = [...row]
    hk[30] = '2026/11/30 14:37:52'
    const quotes = parseTencentIndexQuotes(`v_sh000001="${row.join('~')}";v_hkHSI="${hk.join('~')}";`)
    expect(quotes).toMatchObject([
      { code: '000001', date: '2026-11-30', time: '14:37', value: 3664.28, change: 1.6, turnover: 999301898047, rising: null, falling: null, unchanged: null },
      { code: 'HSI', date: '2026-11-30', time: '14:37', turnover: null },
    ])
  })
})

const epoch = Date.parse('2026-11-17T03:30:00Z') / 1000
const payload = {
  data: {
    diff: [
      {
        f12: '000001',
        f14: '上证指数',
        f2: 3602.07,
        f3: -0.01,
        f4: -0.36,
        f6: 100,
        f104: 10,
        f105: 20,
        f106: 3,
        f124: epoch,
      },
      {
        f12: '399001',
        f14: '深证成指',
        f2: 10764.88,
        f3: 0.69,
        f6: 200,
        f104: 30,
        f105: 40,
        f106: 2,
        f124: epoch,
      },
      {
        f12: '399006',
        f14: '创业板指',
        f2: 2336.8,
        f3: 0.72,
        f6: 80,
        f104: 15,
        f105: 25,
        f106: 1,
        f124: epoch,
      },
    ],
  },
}

describe('real market overview', () => {
  it('uses the quote timestamp in Asia/Shanghai, not the computer date', () => {
    expect(parseIndexQuotes(payload)[0]).toMatchObject({
      date: '2026-11-17',
      time: '11:30',
      value: 3602.07,
      change: -0.01,
      changeAmount: -0.36,
    })
  })
  it('reads STAR 50 and both Hong Kong indices without adding them to A-share totals', () => {
    const quotes = parseIndexQuotes({
      data: {
        diff: [
          ...payload.data.diff,
          ...['000688', 'HSI', 'HSTECH'].map((f12) => ({
            f12,
            f2: 1234.56,
            f3: 1.23,
            f4: 15.2,
            f6: 99999,
            f104: 100,
            f105: 100,
            f106: 100,
            f124: epoch,
          })),
        ],
      },
    })
    expect(quotes.map((q) => q.code)).toEqual([
      '000001',
      '399001',
      '399006',
      '000688',
      'HSI',
      'HSTECH',
    ])
    expect(quotes[5]).toMatchObject({
      value: 1234.56,
      changeAmount: 15.2,
      change: 1.23,
    })
    expect(getOverviewTotals(quotes, '2026-11-17')).toEqual({
      turnover: 300,
      rising: 40,
      falling: 60,
      unchanged: 5,
    })
  })
  it('supports the two additional benchmarks without double-counting their constituents', () => {
    const quotes = parseIndexQuotes({
      data: {
        diff: [
          ...payload.data.diff,
          ...['000300', '000016'].map((f12) => ({
            f12,
            f2: 4000,
            f3: 1.2,
            f4: 48,
            f6: 99999,
            f104: 300,
            f105: 100,
            f106: 50,
            f124: epoch,
          })),
        ],
      },
    })
    expect(quotes.map((q) => q.code)).toContain('000300')
    expect(quotes.map((q) => q.code)).toContain('000016')
    expect(getOverviewTotals(quotes, '2026-11-17').turnover).toBe(300)
  })
  it('converts market breadth into a proportional bar with all three groups', () => {
    const segments = getBreadthSegments({
      rising: 25,
      falling: 65,
      unchanged: 10,
    })
    expect(segments).toEqual({ rising: 25, falling: 65, unchanged: 10 })
    expect(
      getBreadthSegments({ rising: 0, falling: 10, unchanged: 0 }),
    ).toEqual({ rising: 0, falling: 100, unchanged: 0 })
  })
  it('never fabricates breadth proportions for incomplete or empty counts', () => {
    expect(
      getBreadthSegments({ rising: null, falling: 10, unchanged: 0 }),
    ).toBeNull()
    expect(
      getBreadthSegments({ rising: 0, falling: 0, unchanged: 0 }),
    ).toBeNull()
    expect(
      getBreadthSegments({ rising: -1, falling: 2, unchanged: 0 }),
    ).toBeNull()
    expect(
      getBreadthSegments({ rising: NaN, falling: 2, unchanged: 0 }),
    ).toBeNull()
  })
  it('keeps missing absolute changes unavailable instead of deriving rounded values', () => {
    expect(parseIndexQuotes(payload)[1].changeAmount).toBeNull()
    expect(
      parseIndexQuotes({ data: { diff: [{ f12: 'HSTECH', f4: '-' }] } })[0]
        .changeAmount,
    ).toBeNull()
  })
  it('does not double-count ChiNext in Shenzhen turnover or breadth', () => {
    expect(getOverviewTotals(parseIndexQuotes(payload), '2026-11-17')).toEqual({
      turnover: 300,
      rising: 40,
      falling: 60,
      unchanged: 5,
    })
  })
  it('keeps genuinely missing values null, not zero', () => {
    const quotes = parseIndexQuotes({
      data: {
        diff: [
          { f12: '000001', f2: '-', f3: ' ', f6: '', f104: -1, f105: null },
        ],
      },
    })
    expect(quotes[0]).toMatchObject({
      value: null,
      change: null,
      turnover: null,
      rising: null,
      falling: null,
    })
    expect(getOverviewTotals(quotes, '2026-11-17').turnover).toBeNull()
  })
  it('rejects incomplete exchange pairs and cross-day values', () => {
    const quotes = parseIndexQuotes(payload)
    expect(
      getOverviewTotals(quotes.slice(0, 1), '2026-11-17').turnover,
    ).toBeNull()
    expect(getOverviewTotals(quotes, '2026-11-16').rising).toBeNull()
  })
  it('returns unavailable for malformed or absent quote payloads', () => {
    expect(parseIndexQuotes(null)).toEqual([])
    expect(parseIndexQuotes({ data: {} })).toEqual([])
  })
  it('combines main flow only at an identical actual timestamp', () => {
    expect(
      parseMainFlow([
        ['2026-11-17 11:29,10', '2026-11-17 11:30,20'],
        ['2026-11-17 11:29,-5', '2026-11-17 11:31,-100'],
      ]),
    ).toEqual({ date: '2026-11-17', time: '11:29', value: 5 })
  })
  it('does not report partial-exchange main flow as the market total', () => {
    expect(parseMainFlow([['2026-11-17 11:30,1']])).toBeNull()
    expect(
      parseMainFlow([['2026-11-17 11:30,'], ['2026-11-17 11:30,2']]),
    ).toBeNull()
    expect(parseMainFlow([['2026-11-17 11:30,1'], []])).toBeNull()
  })
})
