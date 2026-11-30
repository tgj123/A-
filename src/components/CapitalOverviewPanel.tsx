import { useMemo } from 'react'
import { selectCapitalSnapshot, type CapitalSnapshot } from '../data/marketOverview'
import { getCapitalReadings } from '../data/capitalReadings'
import { direction, OpeningBrief, signed, type OpeningBriefProps } from './OpeningBrief'

export function CapitalOverviewPanel({ points, ...brief }: OpeningBriefProps & { points: CapitalSnapshot[] }) {
  const { tradingDate, mode } = brief
  const { snapshot, readings, scale } = useMemo(() => {
    const snapshot = selectCapitalSnapshot(points, tradingDate, mode === 'am')
    const readings = getCapitalReadings(snapshot)
    const scale = Math.max(0, ...readings.map(({ value }) => Math.abs(value ?? 0)))
    return { snapshot, readings, scale }
  }, [points, tradingDate, mode])

  return (
    <OpeningBrief {...brief}>
      <section className="opening-capital" aria-labelledby="opening-capital" data-enter>
        <div className="opening-capital-heading">
          <h2 id="opening-capital">订单资金</h2>
          <p>
            沪深净流入 · 亿元
            {snapshot && <> · <time dateTime={`${snapshot.date}T${snapshot.time}:00+08:00`}>{snapshot.time}</time></>}
          </p>
        </div>
        {readings.some(({ value }) => value != null) ? (
          <dl className="opening-capital-rows" aria-label="四档订单净流入（亿元）">
            {readings.map(({ id, label, value }) => {
              const width = value == null || scale === 0 ? 0 : Math.abs(value) / scale * 50
              const left = (value ?? 0) > 0 ? 50 : 50 - width
              return (
                <div className="opening-capital-row" key={id}>
                  <dt>{label}</dt>
                  <dd>
                    <span className="opening-capital-bar" aria-hidden="true">
                      {width > 0 && <i className={direction(value)}
                        style={{ width: `${width}%`, left: `${left}%` }} />}
                    </span>
                    <strong className={direction(value)}>{value == null ? '—' : signed(value / 1e8)}</strong>
                  </dd>
                </div>
              )
            })}
          </dl>
        ) : <p className="opening-note opening-capital-empty">当日订单资金暂无数据</p>}
      </section>
    </OpeningBrief>
  )
}
