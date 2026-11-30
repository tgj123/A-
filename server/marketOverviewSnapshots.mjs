import { randomUUID } from 'node:crypto'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { Agent, get } from 'node:https'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const snapshotDir = fileURLToPath(new URL('../.data/market-overview/', import.meta.url))
const endpoint = '/market-overview-api/snapshot'
const exchangeIds = ['1.000001', '0.399001']
const indexCodes = new Set(['000001', '399001'])
const eastmoneyHeaders = { Referer: 'https://quote.eastmoney.com/' }
const quoteAgent = new Agent({ maxVersion: 'TLSv1.2' })

// Wait briefly for the exchange's final tick. Never backfill midday from a later live quote.
const slots = [
  { session: 'midday', cutoff: '11:30', second: 11 * 3600 + 30 * 60 },
  { session: 'close', cutoff: '15:00', second: 15 * 3600 },
]
const shanghaiClock = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Shanghai', weekday: 'short', year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
})

export function getCaptureSlot(now) {
  const p = Object.fromEntries(shanghaiClock.formatToParts(now).map(({ type, value }) => [type, value]))
  if (p.weekday === 'Sat' || p.weekday === 'Sun') return null
  const second = Number(p.hour) * 3600 + Number(p.minute) * 60 + Number(p.second)
  const slot = slots.find(({ second: boundary }) => second >= boundary + 40 && second < boundary + 180)
  if (!slot) return null
  return { date: `${p.year}-${p.month}-${p.day}`, session: slot.session, cutoff: slot.cutoff, time: `${p.hour}:${p.minute}` }
}

function request(url, options) {
  return new Promise((resolve, reject) => {
    const req = get(url, { ...options, signal: AbortSignal.timeout(4000) }, async (response) => {
      try {
        if (response.statusCode !== 200) {
          response.resume()
          throw new Error(`HTTP ${response.statusCode}`)
        }
        const chunks = []
        for await (const chunk of response) chunks.push(chunk)
        resolve(Buffer.concat(chunks))
      } catch (error) {
        reject(error)
      }
    })
    req.on('error', reject)
  })
}

const withinSlot = (date, time, slot) =>
  date === slot.date && time >= slot.cutoff && time <= slot.time

export function filterEastmoneyQuotes(payload, slot) {
  const rows = payload?.data?.diff
  if (!Array.isArray(rows)) return []
  return rows.filter((row) => {
    if (!indexCodes.has(String(row?.f12))) return false
    const stamp = new Date(Number(row.f124) * 1000 + 8 * 3600_000)
    if (!Number.isFinite(stamp.getTime())) return false
    const local = stamp.toISOString()
    return withinSlot(local.slice(0, 10), local.slice(11, 16), slot)
  })
}

function filterTencentQuotes(payload, slot) {
  return [...payload.matchAll(/\bv_(?:sh000001|sz399001)="([^"]*)"/g)]
    .filter(([, row]) => {
      const stamp = (row.split('~')[30] ?? '').replace(/[/\s:]/g, '')
      if (!/^\d{14}$/.test(stamp)) return false
      const date = `${stamp.slice(0, 4)}-${stamp.slice(4, 6)}-${stamp.slice(6, 8)}`
      return withinSlot(date, `${stamp.slice(8, 10)}:${stamp.slice(10, 12)}`, slot)
    }).map(([line]) => line).join('\n')
}

async function collectSnapshot(slot, log, getUpstream = request) {
  const getJson = async (url, options) => JSON.parse((await getUpstream(url, options)).toString('utf8'))
  const warn = (source, error) => log.warn(`[market-overview] ${slot.date} ${slot.session} ${source}: ${error.code ?? error.message}`)
  const loadQuotes = async () => {
    let quoteRows = []
    try {
      const url = `https://push2delay.eastmoney.com/api/qt/ulist.np/get?secids=${exchangeIds.join(',')}&fltt=2&fields=f2,f3,f4,f6,f12,f14,f104,f105,f106,f124`
      quoteRows = filterEastmoneyQuotes(await getJson(url, { agent: quoteAgent, headers: eastmoneyHeaders }), slot)
      if (new Set(quoteRows.map((row) => String(row.f12))).size === indexCodes.size) return { quoteRows, tencentQuotes: '' }
      warn('Eastmoney quotes', new Error('incomplete session quotes'))
    } catch (error) {
      warn('Eastmoney quotes', error)
    }
    try {
      const body = await getUpstream('https://qt.gtimg.cn/q=sh000001,sz399001', { headers: { Referer: 'https://gu.qq.com/' } })
      const tencentQuotes = filterTencentQuotes(new TextDecoder('gb18030').decode(body), slot)
      if (!tencentQuotes) warn('Tencent quotes', new Error('no matching session quotes'))
      return { quoteRows, tencentQuotes }
    } catch (error) {
      warn('Tencent quotes', error)
      return { quoteRows, tencentQuotes: '' }
    }
  }
  const loadCapital = async (secid) => {
    try {
      const url = `https://push2.eastmoney.com/api/qt/stock/fflow/kline/get?lmt=240&klt=1&secid=${secid}&fields1=f1,f2&fields2=f51,f52,f53,f54,f55,f56,f57`
      const rows = (await getJson(url, { headers: eastmoneyHeaders }))?.data?.klines
      return Array.isArray(rows) ? rows.filter((row) => typeof row === 'string' && row.startsWith(`${slot.date} `) && row.slice(11, 16) <= slot.cutoff) : []
    } catch (error) {
      warn(`Eastmoney capital ${secid}`, error)
      return []
    }
  }
  const [quotes, capitalSeries] = await Promise.all([loadQuotes(), Promise.all(exchangeIds.map(loadCapital))])
  return { date: slot.date, session: slot.session, ...quotes, capitalSeries }
}

export function createSnapshotStore({ dir = snapshotDir, log = console, getUpstream = request } = {}) {
  const inFlight = new Map()
  const attempted = new Set()
  let attemptDate = ''
  const filename = (date, session) => join(dir, `${date}-${session}.json`)
  async function read(date, session) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date ?? '') || !slots.some((slot) => slot.session === session)) return null
    try {
      return JSON.parse(await readFile(filename(date, session), 'utf8'))
    } catch (error) {
      if (error.code === 'ENOENT') return null
      throw error
    }
  }
  async function tick(now = new Date()) {
    const slot = getCaptureSlot(now)
    if (!slot) return
    const { date, session } = slot
    if (date !== attemptDate) {
      attempted.clear()
      attemptDate = date
    }
    const key = `${date}-${session}`
    if (inFlight.has(key)) return inFlight.get(key)
    if (attempted.has(key)) return
    attempted.add(key)
    const task = (async () => {
      if (await read(date, session)) return
      const snapshot = await collectSnapshot(slot, log, getUpstream)
      await mkdir(dir, { recursive: true })
      const target = filename(date, session)
      const temporary = `${target}.${randomUUID()}.tmp`
      await writeFile(temporary, JSON.stringify(snapshot), 'utf8')
      await rename(temporary, target)
    })()
    inFlight.set(key, task)
    try {
      await task
    } finally {
      inFlight.delete(key)
    }
  }
  return { read, tick }
}

export function marketOverviewSnapshots(options) {
  function configure(server) {
    const store = createSnapshotStore(options)
    server.middlewares.use(endpoint, async (req, res, next) => {
      if (req.method !== 'GET') return next()
      const params = new URL(req.url, 'http://localhost').searchParams
      res.setHeader('Content-Type', 'application/json; charset=utf-8')
      res.setHeader('Cache-Control', 'no-store')
      try {
        res.end(JSON.stringify(await store.read(params.get('date'), params.get('session'))))
      } catch (error) {
        console.warn('[market-overview] failed to read snapshot:', error.message)
        res.statusCode = 503
        res.end('null')
      }
    })
    const tick = () => void store.tick().catch((error) => console.warn('[market-overview] capture failed:', error.message))
    const timer = setInterval(tick, 15_000)
    timer.unref()
    server.httpServer?.once('close', () => clearInterval(timer))
    tick()
  }
  return { name: 'market-overview-snapshots', configureServer: configure, configurePreviewServer: configure }
}
