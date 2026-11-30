import { EventEmitter } from 'node:events'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createSnapshotStore, getCaptureSlot, marketOverviewSnapshots } from './marketOverviewSnapshots.mjs'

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
