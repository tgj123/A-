import { getBreadthSegments, getOverviewTotals, type IndexQuote } from '../data/marketOverview'
import { direction, OpeningBrief, signed, type OpeningBriefProps } from './OpeningBrief'

const integer = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 0 })
const count = (value: number | null) => value == null ? '—' : integer.format(value)

export function MarketOverviewPanel({ quotes, ...brief }: OpeningBriefProps & { quotes: IndexQuote[] }) {
  const shanghai = quotes.find((quote) => quote.code === '000001' && quote.date === brief.tradingDate)
  const totals = getOverviewTotals(quotes, brief.tradingDate)
  const breadth = getBreadthSegments(totals)
  const change = shanghai?.change
  const points = shanghai?.value

  return (
    <OpeningBrief {...brief}>
      <section className="opening-lead" aria-labelledby="opening-index" data-enter>
        <h2 id="opening-index">上证指数</h2>
        <strong className={`opening-change ${direction(change)}`} aria-label="上证指数涨跌幅">
          {change == null ? '—' : <>{signed(change)}<small>%</small></>}
        </strong>
        {points != null && <p>{points.toFixed(2)} 点</p>}
      </section>
      <section className="opening-market-stats" aria-label="沪深成交与涨跌家数" data-enter>
        <div className="opening-turnover">
          <span>沪深成交额</span>
          <strong>{totals.turnover == null ? '—' : <>{integer.format(totals.turnover / 1e8)}<small>亿</small></>}</strong>
        </div>
        <div className="opening-breadth">
          <div className="opening-breadth-labels">
            <span>上涨 <strong className="positive">{count(totals.rising)}</strong></span>
            <span>下跌 <strong className="negative">{count(totals.falling)}</strong></span>
          </div>
          {breadth ? (
            <div className="opening-breadth-bar" role="img"
              aria-label={`上涨 ${totals.rising} 家、平盘 ${totals.unchanged} 家、下跌 ${totals.falling} 家`}>
              <span style={{ width: `${breadth.rising}%` }} />
              <span style={{ width: `${breadth.unchanged}%` }} />
              <span style={{ width: `${breadth.falling}%` }} />
            </div>
          ) : <p className="opening-note">{totals.rising === 0 && totals.falling === 0 && totals.unchanged === 0 ? '暂无涨跌样本' : '涨跌比例暂无完整数据'}</p>}
        </div>
      </section>
    </OpeningBrief>
  )
}
