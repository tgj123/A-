import { useMemo } from 'react'
import { selectCapitalSnapshot, type CapitalSnapshot } from '../data/marketOverview'
import { getCapitalReadings, selectCapitalHighlight } from '../data/capitalReadings'
import { direction, OpeningBrief, signed, type OpeningBriefProps } from './OpeningBrief'

export function CapitalOverviewPanel({ points, ...brief }: OpeningBriefProps & { points: CapitalSnapshot[] }) {
  const { tradingDate, mode } = brief
  const { snapshot, readings } = useMemo(() => {
    const snapshot = selectCapitalSnapshot(points, tradingDate, mode === 'am')
    const readings = getCapitalReadings(snapshot)
    return { snapshot, readings }
  }, [points, tradingDate, mode])

  const highlight = selectCapitalHighlight(readings)
  return (
    <OpeningBrief key={highlight?.id ?? 'empty'} {...brief}>
      <section className="opening-capital" aria-labelledby="opening-capital">
        <div className="opening-capital-heading" data-enter>
          <h2 id="opening-capital">今日资金流向</h2>
          <p className="opening-capital-meta">
            沪深两市 · 订单净额
            {snapshot && <> · <time dateTime={`${snapshot.date}T${snapshot.time}:00+08:00`}>{snapshot.time}</time></>}
          </p>
        </div>
        {highlight ? (
          <>
            <div className="opening-capital-highlight" data-enter data-enter-hero>
              <div className="opening-highlight-label"><span>{highlight.label}</span><span>{highlight.value < 0 ? '净流出' : highlight.value > 0 ? '净流入' : '净额'}</span></div>
              <div className="opening-highlight-value"><strong className={direction(highlight.value)}>{signed(highlight.value / 1e8)}</strong><span>亿</span></div>
            </div>
            <dl className="opening-capital-rows" aria-label="其他订单净额（亿元）">
              {readings.filter(({ id }) => id !== highlight.id).map(({ id, label, value }) => (
                <div className="opening-capital-row" key={id} data-enter>
                  <dt>{label}</dt>
                  <dd><strong className={direction(value)}>{value == null ? '—' : signed(value / 1e8)}</strong>{value != null && <span>亿</span>}</dd>
                </div>
              ))}
            </dl>
          </>
        ) : <p className="opening-note opening-capital-empty" data-enter>当日订单资金暂无数据</p>}
      </section>
    </OpeningBrief>
  )
}
