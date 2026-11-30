import { afterEach, expect, it, vi } from 'vitest'
import { getOverviewTotals, loadMarketOverview } from './marketOverview'

const date = '2026-11-30'
const signal = new AbortController().signal
const response = (body: unknown) => vi.stubGlobal('fetch', vi.fn(async () => Response.json(body)))
const quote = (f12: string, time: string) => ({
  f12, f2: 3000, f104: 100, f105: 80, f106: 10,
  f124: Date.parse(`${date}T${time}+08:00`) / 1000,
})

afterEach(() => vi.unstubAllGlobals())

it('combines captured breadth even when exchange capital is missing', async () => {
  response({ date, session: 'midday', quoteRows: [quote('000001', '11:30:00'), quote('399001', '11:30:00')], capitalSeries: [null, []] })
  const market = await loadMarketOverview(date, 'midday', signal)
  expect(getOverviewTotals(market.quotes, date)).toMatchObject({ rising: 200, falling: 160, unchanged: 20 })
  expect(market.capitalFlow).toEqual([])
  expect(fetch).toHaveBeenCalledExactlyOnceWith(`/market-overview-api/snapshot?date=${date}&session=midday`, expect.any(Object))
})

it.each([null, { date, session: 'close' }, { date: '2026-11-27', session: 'midday' }])('ignores an absent or mismatched snapshot: %j', async (snapshot) => {
  response(snapshot)
  expect(await loadMarketOverview(date, 'midday', signal)).toEqual({ quotes: [], mainFlow: null })
})

it('does not fill missing breadth with a later quote', async () => {
  const fields = Array<string>(31).fill('')
  fields[3] = '3000'
  fields[30] = '20261130113000'
  response({ date, session: 'midday', quoteRows: [quote('000001', '15:00:00')], tencentQuotes: `v_sh000001="${fields.join('~')}";` })
  const market = await loadMarketOverview(date, 'midday', signal)
  expect(market.quotes).toMatchObject([{ code: '000001', value: 3000, rising: null, falling: null }])
  expect(getOverviewTotals(market.quotes, date)).toMatchObject({ rising: null, falling: null })
})
