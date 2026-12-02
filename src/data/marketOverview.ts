export interface IndexQuote {
  code: string
  name: string
  value: number | null
  change: number | null
  changeAmount: number | null
  turnover: number | null
  rising: number | null
  falling: number | null
  unchanged: number | null
  date: string
  time: string
}
/** Order-size statistics, not verified investor account identities. */
export interface CapitalSnapshot {
  date: string
  time: string
  main: number | null
  superLarge: number | null
  large: number | null
  medium: number | null
  small: number | null
}
export interface MarketOverview {
  quotes: IndexQuote[]
  previousTurnover?: { date: string; turnover: number } | null
  capitalFlow?: CapitalSnapshot[]
  mainFlow: { value: number; date: string; time: string } | null
}

function finite(value: unknown): number | null {
  if (
    (typeof value !== 'number' && typeof value !== 'string') ||
    (typeof value === 'string' && value.trim() === '')
  )
    return null
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : null
}
function count(value: unknown) {
  const number = finite(value)
  return number !== null && number >= 0 && Number.isInteger(number)
    ? number
    : null
}
export function parseIndexQuotes(payload: unknown): IndexQuote[] {
  const rows = (payload as { data?: { diff?: unknown[] } } | null)?.data?.diff
  if (!Array.isArray(rows)) return []
  return rows.flatMap((row) => {
    const item = row as Record<string, unknown> | null
    if (
      !item ||
      ![
        '000001',
        '399001',
        '399006',
        '000688',
        '000300',
        '000016',
        'HSI',
        'HSTECH',
      ].includes(String(item.f12))
    )
      return []
    const epoch = finite(item.f124)
    const date = epoch !== null ? new Date(epoch * 1000 + 8 * 3600_000) : null
    const stamp =
      date && Number.isFinite(date.getTime()) ? date.toISOString() : ''
    return [
      {
        code: String(item.f12),
        name: String(item.f14 ?? ''),
        value: finite(item.f2),
        change: finite(item.f3),
        changeAmount: finite(item.f4),
        turnover: finite(item.f6),
        rising: count(item.f104),
        falling: count(item.f105),
        unchanged: count(item.f106),
        date: stamp.slice(0, 10),
        time: stamp.slice(11, 16),
      },
    ]
  })
}

const TENCENT_INDEX_SYMBOLS = ['sh000001', 'sz399001', 'sz399006', 'sh000688', 'sh000300', 'sh000016', 'hkHSI', 'hkHSTECH']

export function parseTencentIndexQuotes(payload: string): IndexQuote[] {
  return [...payload.matchAll(/\bv_([a-zA-Z0-9]+)="([^"]*)"/g)].flatMap(([, symbol, row]) => {
    if (!TENCENT_INDEX_SYMBOLS.includes(symbol)) return []
    const fields = row.split('~')
    const hk = symbol.startsWith('hk')
    const stamp = (fields[30] ?? '').replace(/[/:\s]/g, '')
    if (!/^\d{14}$/.test(stamp)) return []
    const value = finite(fields[3])
    if (value === null) return []
    return [{
      code: symbol.slice(2), name: fields[1], value,
      change: finite(fields[32]), changeAmount: finite(fields[31]),
      turnover: hk ? null : finite(fields[35]?.split('/')[2]),
      // The Tencent quote does not carry verified exchange-wide breadth counts.
      rising: null, falling: null, unchanged: null,
      date: `${stamp.slice(0, 4)}-${stamp.slice(4, 6)}-${stamp.slice(6, 8)}`,
      time: `${stamp.slice(8, 10)}:${stamp.slice(10, 12)}`,
    }]
  })
}

/** Only combine Shanghai + Shenzhen, never add ChiNext twice or fill missing values with zero. */
export function getOverviewTotals(quotes: IndexQuote[], date: string) {
  const pair = ['000001', '399001'].map((code) =>
    quotes.find((q) => q.code === code && q.date === date),
  )
  const sum = (key: 'turnover' | 'rising' | 'falling' | 'unchanged') =>
    pair.every((q) => q && q[key] !== null)
      ? pair.reduce((total, q) => total + q![key]!, 0)
      : null
  return {
    turnover: sum('turnover'),
    rising: sum('rising'),
    falling: sum('falling'),
    unchanged: sum('unchanged'),
  }
}

/** Percentages are unavailable for missing counts or an empty market, never fabricated. */
export function getBreadthSegments(totals: {
  rising: number | null
  falling: number | null
  unchanged: number | null
}) {
  const { rising, falling, unchanged } = totals
  if (
    [rising, falling, unchanged].some(
      (value) => value == null || !Number.isFinite(value) || value < 0,
    )
  )
    return null
  const total = rising! + falling! + unchanged!
  if (total <= 0) return null
  return {
    rising: (rising! / total) * 100,
    falling: (falling! / total) * 100,
    unchanged: (unchanged! / total) * 100,
  }
}

export function parseMainFlow(series: string[][]): MarketOverview['mainFlow'] {
  if (series.length !== 2) return null
  const second = new Map(
    series[1].map((row) => {
      const [stamp, value] = row.split(',')
      return [stamp, finite(value)]
    }),
  )
  const common = series[0].flatMap((row) => {
    const [stamp, raw] = row.split(',')
    const first = finite(raw)
    const other = second.get(stamp)
    if (
      !/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(stamp) ||
      first === null ||
      other == null
    )
      return []
    return [
      {
        value: first + other,
        date: stamp.slice(0, 10),
        time: stamp.slice(11, 16),
      },
    ]
  })
  return (
    common
      .sort((a, b) => `${a.date}${a.time}`.localeCompare(`${b.date}${b.time}`))
      .at(-1) ?? null
  )
}


/** Use only identical exchange timestamps. Never sum a one-exchange partial snapshot. */
export function parseCapitalFlow(series: string[][]): CapitalSnapshot[] {
  if (series.length !== 2) return []
  const parse = (rows: string[]) => new Map(rows.flatMap((row) => {
    const [stamp, ...values] = row.split(',')
    if (!/^\d{4}-\d{2}-\d{2} (?:09|10|11|13|14|15):[0-5]\d$/.test(stamp)) return []
    const day = new Date(stamp.slice(0, 10) + 'T00:00:00Z')
    if (!Number.isFinite(day.getTime()) || day.toISOString().slice(0, 10) !== stamp.slice(0, 10)) return []
    return [[stamp, values.slice(0, 5).map(finite)] as const]
  }))
  const first = parse(series[0])
  const second = parse(series[1])
  return [...first].flatMap(([stamp, values]) => {
    const other = second.get(stamp)
    if (!other) return []
    const sum = (index: number) => {
      const a = values[index], b = other[index]
      if (a == null || b == null || !Number.isFinite(a + b)) return null
      return a + b
    }
    const point: CapitalSnapshot = {
      date: stamp.slice(0, 10), time: stamp.slice(11, 16),
      main: sum(0), small: sum(1), medium: sum(2), large: sum(3), superLarge: sum(4),
    }
    return [point.main, point.small, point.medium, point.large, point.superLarge].every(v => v === null) ? [] : [point]
  }).sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time))
}

/** Morning uses the latest available morning point, not a mislabeled afternoon snapshot. */
export function selectCapitalSnapshot(points: CapitalSnapshot[], date: string, morning: boolean) {
  return points.filter(p => p.date === date && p.time >= '09:30' && p.time <= (morning ? '11:30' : '15:00') && (p.time <= '11:30' || p.time >= '13:00'))
    .sort((a, b) => a.time.localeCompare(b.time)).at(-1) ?? null
}

export type MarketSession = 'midday' | 'close'

export async function loadMarketOverview(
  date: string,
  session: MarketSession,
  signal: AbortSignal,
): Promise<MarketOverview> {
  const query = new URLSearchParams({ date, session })
  const response = await fetch(`/market-overview-api/snapshot?${query}`, {
    signal: AbortSignal.any([signal, AbortSignal.timeout(8000)]),
  })
  if (!response.ok) throw new Error(`市场概览快照请求失败：${response.status}`)
  const snapshot = await response.json() as {
    date?: unknown
    session?: unknown
    quoteRows?: unknown
    tencentQuotes?: unknown
    capitalSeries?: unknown
    previousTurnover?: { date?: unknown; turnover?: unknown } | null
  } | null
  if (snapshot?.date !== date || snapshot.session !== session) return { quotes: [], mainFlow: null }

  const cutoff = session === 'midday' ? '11:30' : '15:00'
  const latestQuoteTime = session === 'midday' ? '11:32' : '15:02'
  const isSessionQuote = (q: IndexQuote) => q.date === date && q.time >= cutoff && q.time <= latestQuoteTime
  const primary = parseIndexQuotes({ data: { diff: snapshot.quoteRows } }).filter(isSessionQuote)
  const backup = typeof snapshot.tencentQuotes === 'string'
    ? parseTencentIndexQuotes(snapshot.tencentQuotes).filter(isSessionQuote)
    : []
  const quotes = [...primary, ...backup.filter((q) => !primary.some((p) => p.code === q.code))]
  const series = Array.isArray(snapshot.capitalSeries) ? snapshot.capitalSeries.map((rows) =>
    Array.isArray(rows) ? rows.filter((row): row is string =>
      typeof row === 'string' && row.startsWith(`${date} `) && row.slice(11, 16) <= cutoff,
    ) : [],
  ) : []
  const previous = snapshot.previousTurnover
  const previousAmount = finite(previous?.turnover)
  const previousTurnover = typeof previous?.date === 'string' && previous.date < date && previousAmount !== null && previousAmount > 0
    ? { date: previous.date, turnover: previousAmount } : null
  return { quotes, previousTurnover, capitalFlow: parseCapitalFlow(series), mainFlow: parseMainFlow(series) }
}
