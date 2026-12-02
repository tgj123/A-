import { EventEmitter } from 'node:events'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createSnapshotStore, getCaptureSlot, marketOverviewSnapshots } from './marketOverviewSnapshots.mjs'

it('compares the two exchanges against the preceding trading day at the same cutoff', async () => {
  const { previousTurnoverFromTrends } = await import('./marketOverviewSnapshots.mjs')
  const rows = [
    ['2026-11-27 11:30,1,1,1,1,10,120', '2026-11-30 11:30,1,1,1,1,10,180'],
    ['2026-11-27 11:30,1,1,1,1,10,80', '2026-11-30 11:30,1,1,1,1,10,100'],
  ]
  expect(previousTurnoverFromTrends(rows, '2026-11-30', '11:30')).toEqual({ date: '2026-11-27', turnover: 200 })
  expect(previousTurnoverFromTrends([rows[0], []], '2026-11-30', '11:30')).toBeNull()
})

describe('previous session turnover', () => {
  const row = (date, time, amount) => `${date} ${time},1,1,1,1,10,${amount}`
  const series = (second = 1) => [
    [row('2026-11-27', '09:30', 100), row('2026-11-27', '11:30', 200), row('2026-11-27', '13:00', 300), row('2026-11-27', '15:00', 400), row('2026-11-30', '09:30', 1)],
    [row('2026-11-27', '09:30', 10), row('2026-11-27', '11:30', 20), row('2026-11-27', '13:00', 30), row('2026-11-27', '15:00', 40), row('2026-11-30', '09:30', second)],
  ]
  it.each([['11:30', 330], ['15:00', 1100]])('uses the previous Friday through %s for Monday', async (cutoff, turnover) => {
    const { previousTurnoverFromTrends } = await import('./marketOverviewSnapshots.mjs')
    expect(previousTurnoverFromTrends(series(), '2026-11-30', cutoff)).toEqual({ date: '2026-11-27', turnover })
  })
  it('compares Tuesday December 1 with Monday November 30', async () => {
    const { previousTurnoverFromTrends } = await import('./marketOverviewSnapshots.mjs')
    const rows = [100, 200].map(amount => [row('2026-11-27', '11:30', 1), row('2026-11-30', '11:30', amount), row('2026-12-01', '11:30', 1)])
    expect(previousTurnoverFromTrends(rows, '2026-12-01', '11:30')).toEqual({ date: '2026-11-30', turnover: 300 })
  })
  it('rejects missing and malformed minute amounts rather than treating them as zero', async () => {
    const { previousTurnoverFromTrends } = await import('./marketOverviewSnapshots.mjs')
    const rows = series()
    rows[0][0] = row('2026-11-27', '09:30', '')
    expect(previousTurnoverFromTrends(rows, '2026-11-30', '11:30')).toBeNull()
  })
  it('rejects a partial session when one exchange lacks a minute', async () => {
    const { previousTurnoverFromTrends } = await import('./marketOverviewSnapshots.mjs')
    const rows = series()
    rows[1].shift()
    expect(previousTurnoverFromTrends(rows, '2026-11-30', '11:30')).toBeNull()
  })
})

const day = '2026-11-30'
const at = (time, date = day) => new Date(`${date}T${time}+08:00`)
const quote = (f12, time, date = day) => ({ f12, f2: 3000, f104: 100, f105: 50, f106: 10, f124: at(time, date).getTime() / 1000 })
const json = (payload) => Buffer.from(JSON.stringify(payload))
const capital = (time, date = day) => `${date} ${time},1,2,3,4,5`
const tencent = (symbol, timestamp) => {
  const fields = Array(31).fill('')
  fields[3] = '3000'
  fields[30] = timestamp
  return `v_${symbol}="${fields.join('~')}";`
}

describe('Shanghai snapshot windows', () => {
  it.each([
    ['11:29:59', null], ['11:30:39', null], ['11:30:40', 'midday'], ['11:32:59', 'midday'], ['11:33:00', null],
    ['15:00:39', null], ['15:00:40', 'close'], ['15:02:59', 'close'], ['15:03:00', null],
  ])('at %s captures %s', (time, session) => {
    expect(getCaptureSlot(at(time))?.session ?? null).toBe(session)
  })

  it('skips Saturday and Sunday', () => {
    expect(getCaptureSlot(at('11:31:00', '2026-11-28'))).toBeNull()
    expect(getCaptureSlot(at('15:01:00', '2026-11-29'))).toBeNull()
  })
})

let dir
const log = { warn: vi.fn() }
beforeEach(async () => { dir = await mkdtemp(join(tmpdir(), 'overview-test-')) })
afterEach(async () => {
  vi.useRealTimers()
  await rm(dir, { recursive: true, force: true })
})

it('collects once per session, persists on disk, and filters capital at the cutoff', async () => {
  let quoteTime = '11:30:00'
  const getUpstream = vi.fn(async (url) => url.includes('ulist')
    ? json({ data: { diff: [quote('000001', quoteTime), quote('399001', quoteTime)] } })
    : json({ data: { klines: [capital('11:30'), capital('15:00'), capital('11:30', '2026-11-27')] } }))
  const options = { dir, log, getUpstream }
  const store = createSnapshotStore(options)
  await Promise.all([store.tick(at('11:31:00')), store.tick(at('11:31:15'))])
  await store.tick(at('11:32:00'))
  await createSnapshotStore(options).tick(at('11:32:45'))
  expect(getUpstream).toHaveBeenCalledTimes(3)
  expect(await createSnapshotStore(options).read(day, 'midday')).toMatchObject({
    date: day, session: 'midday', quoteRows: [quote('000001', quoteTime), quote('399001', quoteTime)],
    capitalSeries: [[capital('11:30')], [capital('11:30')]],
  })
  quoteTime = '15:00:00'
  await store.tick(at('15:01:00'))
  expect(getUpstream).toHaveBeenCalledTimes(6)
  expect(await store.read(day, 'close')).toMatchObject({ session: 'close', quoteRows: [quote('000001', quoteTime), quote('399001', quoteTime)] })
})

it('rejects the wrong day and afternoon data from a midday capture', async () => {
  const getUpstream = vi.fn(async (url) => {
    if (url.includes('ulist')) return json({ data: { diff: [quote('000001', '15:00:00'), quote('399001', '11:30:00', '2026-11-27')] } })
    if (url.includes('gtimg')) return Buffer.from(tencent('sh000001', '20261130150000') + tencent('sz399001', '20261127113000'))
    return json({ data: { klines: [capital('15:00')] } })
  })
  const store = createSnapshotStore({ dir, log, getUpstream })
  await store.tick(at('11:31:00'))
  expect(await store.read(day, 'midday')).toEqual({ date: day, session: 'midday', quoteRows: [], tencentQuotes: '', capitalSeries: [[], []] })
})

it('preserves breadth when one order-flow request fails', async () => {
  const getUpstream = vi.fn(async (url) => {
    if (url.includes('ulist')) return json({ data: { diff: [quote('000001', '15:00:00'), quote('399001', '15:00:00')] } })
    if (url.includes('secid=0.399001')) throw new Error('HTTP 500')
    return json({ data: { klines: [capital('15:00')] } })
  })
  const store = createSnapshotStore({ dir, log, getUpstream })
  await store.tick(at('15:01:00'))
  expect(await store.read(day, 'close')).toMatchObject({
    quoteRows: [{ f104: 100, f105: 50 }, { f104: 100, f105: 50 }], capitalSeries: [[capital('15:00')], []],
  })
})

it('stores matching Tencent quotes when Eastmoney quotes fail, independently of capital', async () => {
  const fallback = tencent('sh000001', '20261130113000')
  const getUpstream = vi.fn(async (url) => {
    if (url.includes('ulist')) throw new Error('HTTP 500')
    if (url.includes('gtimg')) return Buffer.from(fallback)
    return json({ data: { klines: [capital('11:30')] } })
  })
  const store = createSnapshotStore({ dir, log, getUpstream })
  await store.tick(at('11:31:00'))
  expect(await store.read(day, 'midday')).toMatchObject({ quoteRows: [], tencentQuotes: fallback.slice(0, -1), capitalSeries: [[capital('11:30')], [capital('11:30')]] })
})

it.each([['midday', 330], ['close', 1100]])('attaches previous trading day %s turnover to the snapshot response', async (session, turnover) => {
  vi.useFakeTimers()
  vi.setSystemTime(at('17:00:00'))
  await writeFile(join(dir, `${day}-${session}.json`), JSON.stringify({ date: day, session, quoteRows: [] }))
  const getUpstream = vi.fn(async url => {
    const scale = url.includes('1.000001') ? 10 : 1
    const trends = ['09:30', '11:30', '13:00', '15:00'].map((time, index) => `2026-11-27 ${time},1,1,1,1,1,${(index + 1) * 10 * scale}`)
    trends.push('2026-11-30 09:30,1,1,1,1,1,1')
    return json({ data: { trends } })
  })
  const httpServer = new EventEmitter(), use = vi.fn()
  try {
    marketOverviewSnapshots({ dir, log, getUpstream }).configureServer({ middlewares: { use }, httpServer })
    const handler = use.mock.calls[0][1], res = { setHeader: vi.fn(), end: vi.fn() }
    await handler({ method: 'GET', url: `/?date=${day}&session=${session}` }, res)
    expect(JSON.parse(res.end.mock.calls[0][0])).toMatchObject({ date: day, session, previousTurnover: { date: '2026-11-27', turnover } })
    expect(getUpstream).toHaveBeenCalledTimes(2)
  } finally { httpServer.emit('close') }
})

it('serves disk reads without contacting upstream or backfilling after the window', async () => {
  vi.useFakeTimers()
  vi.setSystemTime(at('17:00:00'))
  const getUpstream = vi.fn()
  const httpServer = new EventEmitter()
  const use = vi.fn()
  try {
    marketOverviewSnapshots({ dir, log, getUpstream }).configureServer({ middlewares: { use }, httpServer })
    const [path, handler] = use.mock.calls[0]
    expect(path).toBe('/market-overview-api/snapshot')
    const res = { setHeader: vi.fn(), end: vi.fn() }
    await handler({ method: 'GET', url: `/?date=${day}&session=midday` }, res)
    expect(res.end).toHaveBeenCalledWith('null')
    expect(getUpstream).not.toHaveBeenCalled()
  } finally {
    httpServer.emit('close')
  }
})
