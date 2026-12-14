import { useEffect, useMemo, useRef, useState } from 'react'
import { EnergyScene, MAX_VISIBLE_SECTORS } from './components/EnergyScene'
import { MarketOverviewPanel } from './components/MarketOverviewPanel'
import { CapitalOverviewPanel } from './components/CapitalOverviewPanel'
import { LoadingCover } from './components/LoadingCover'
import './studio.css'
import { getPresentationRoute, isStudioRoute, type ViewMode } from './playback/presentationRoute'
export type { ViewMode } from './playback/presentationRoute'
import { loadDailyFlow } from './data/fundFlow'
import { loadMarketOverview, type MarketOverview, type MarketSession } from './data/marketOverview'
import { buildChartTimeline } from './playback/chartModel'
import { usePlayback } from './playback/usePlayback'
import { clamp, STUDIO_LABEL_ENTRANCE } from './playback/playbackModel'
import { formatAmount } from './utils/format'
import { getReportEdition } from './utils/reportEdition'
import type { DailyFundFlow, SessionKey } from './types'

const MODE_LABEL = { am: '上午', pm: '下午', all: '全天' }
const EMPTY_CAPITAL_FLOW: NonNullable<MarketOverview['capitalFlow']> = []
const EMPTY_MARKET: MarketOverview = { quotes: [], mainFlow: null }
type PlaybackSnapshot = { data: DailyFundFlow; market: MarketOverview; session: MarketSession }

function Icon({
  name,
}: {
  name: 'play' | 'pause' | 'replay' | 'record' | 'exit'
}) {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
      {name === 'play' && (
        <path d="m9 5 10 7-10 7V5Z" fill="currentColor" stroke="none" />
      )}
      {name === 'pause' && (
        <path d="M8 5v14M16 5v14" stroke="currentColor" strokeWidth="3" />
      )}
      {name === 'replay' && (
        <path
          d="M20 10a8 8 0 1 0-.6 6M20 4v6h-6"
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}
      {name === 'record' && (
        <>
          <rect
            x="3"
            y="5"
            width="12"
            height="14"
            rx="3"
            stroke="currentColor"
            strokeWidth="1.5"
          />
          <path
            d="m15 9 6-3v12l-6-3"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
        </>
      )}
      {name === 'exit' && (
        <path
          d="M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
        />
      )}
    </svg>
  )
}

function readRoute() {
  const path = window.location.pathname
  return { ...getPresentationRoute(path), studio: isStudioRoute(path) }
}

export function App() {
  const [recording, setRecording] = useState(
    () => new URLSearchParams(window.location.search).get('record') === '1',
  )
  const [coverPinned, setCoverPinned] = useState(
    () => new URLSearchParams(window.location.search).get('cover') === '1',
  )
  const [loopEnabled, setLoopEnabled] = useState(
    () => new URLSearchParams(window.location.search).get('loop') === '1',
  )
  const [identityCycle, setIdentityCycle] = useState(0)
  const [snapshot, setSnapshot] = useState<PlaybackSnapshot | null>(null)
  const [error, setError] = useState('')
  const [warning, setWarning] = useState('')
  const [route, setRoute] = useState(() => readRoute())
  const { mode, studio } = route
  const marketSession = mode === 'am' ? 'midday' : 'close'
  const current = snapshot?.session === marketSession ? snapshot : null
  const data = current?.data ?? null
  const market = current?.market ?? EMPTY_MARKET
  const [retry, setRetry] = useState(0)
  const [pending, setPending] = useState(false)
  const [details, setDetails] = useState(false)
  const detailTriggerRef = useRef<HTMLButtonElement>(null)
  const dialogRef = useRef<HTMLDialogElement | null>(null)
  const pendingRef = useRef<PlaybackSnapshot | null>(null)
  const sectors = useMemo(
    () => !data ? [] : mode === 'am' ? data.morning.sectors : mode === 'pm' ? data.afternoon.sectors : data.allDaySectors,
    [data, mode],
  )
  const hasMinuteData = useMemo(() => sectors.some((sector) => sector.minuteFlow.length > 0), [sectors])
  const playback = usePlayback(data !== null && hasMinuteData && !coverPinned, studio)

  useEffect(() => {
    const controller = new AbortController()
    pendingRef.current = null
    setPending(false)
    setError('')
    setWarning('')
    let hasLoaded = false,
      refreshing = false
    const refresh = async () => {
      if (refreshing) return
      refreshing = true
      try {
        const nextData = await loadDailyFlow(controller.signal, MAX_VISIBLE_SECTORS)
        if (controller.signal.aborted) return
        const nextMarket = studio ? EMPTY_MARKET : await loadMarketOverview(nextData.tradingDate, marketSession, controller.signal)
          .catch(() => EMPTY_MARKET)
        if (controller.signal.aborted) return
        const next: PlaybackSnapshot = { data: nextData, market: nextMarket, session: marketSession }
        if (!hasLoaded) {
          setSnapshot(next)
          hasLoaded = true
        } else {
          pendingRef.current = next
          setPending(true)
        }
        setError('')
        setWarning('')
      } catch (reason) {
        if (controller.signal.aborted) return
        const message =
          reason instanceof Error ? reason.message : '无法获取行情数据'
        if (!hasLoaded) setError(message)
        else setWarning('刷新暂不可用，当前回放保留上一份数据')
      } finally {
        refreshing = false
      }
    }
    void refresh()
    const interval = window.setInterval(() => {
      if (!document.hidden) void refresh()
    }, 60_000)
    return () => {
      controller.abort()
      window.clearInterval(interval)
    }
  }, [marketSession, retry, studio])

  const applyPending = () => {
    if (pendingRef.current?.session === marketSession) {
      setSnapshot(pendingRef.current)
      pendingRef.current = null
      setPending(false)
    }
  }
  const replay = () => {
    applyPending()
    playback.restart()
  }
  useEffect(() => {
    const update = () => {
      setRoute(readRoute())
      setCoverPinned(new URLSearchParams(window.location.search).get('cover') === '1')
      setLoopEnabled(new URLSearchParams(window.location.search).get('loop') === '1')
      playback.restart()
    }
    window.addEventListener('popstate', update)
    return () => window.removeEventListener('popstate', update)
  }, [playback.restart])
  useEffect(() => {
    if (!studio || !loopEnabled || !data || !hasMinuteData || coverPinned ||
        playback.reducedMotion || playback.phase !== 'complete') return
    // Reuse the loaded snapshot; apply any refresh only at the replay boundary.
    const timer = window.setTimeout(() => {
      applyPending()
      setIdentityCycle((cycle) => cycle + 1)
      playback.restart()
    }, 3000)
    return () => window.clearTimeout(timer)
  }, [studio, loopEnabled, data, hasMinuteData, coverPinned, playback.reducedMotion, playback.phase, playback.restart, marketSession])
  const toggleRecording = () => {
    const next = !recording
    setRecording(next)
    const url = new URL(window.location.href)
    if (next) url.searchParams.set('record', '1')
    else url.searchParams.delete('record')
    window.history.replaceState({}, '', url)
    if (next) replay()
  }
  useEffect(() => {
    if (!recording) return
    const exit = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      setRecording(false)
      const url = new URL(window.location.href)
      url.searchParams.delete('record')
      window.history.replaceState({}, '', url)
    }
    window.addEventListener('keydown', exit)
    return () => window.removeEventListener('keydown', exit)
  }, [recording])
  const togglePlayback = () => {
    if (playback.phase === 'complete' || (!hasMinuteData && pending)) replay()
    else playback.toggle()
  }
  const timeline = useMemo(() => buildChartTimeline(sectors), [sectors])
  const studioEdition = useMemo(() => studio ? getReportEdition(mode, data?.tradingDate) : null, [studio, mode, data?.tradingDate])
  const editionLabel = studioEdition?.session
  useEffect(() => {
    if (!studio) return
    const previousTitle = document.title
    document.title = `板块资金回放 · ${editionLabel}`
    return () => { document.title = previousTitle }
  }, [studio, editionLabel])
  const framePosition = playback.chartProgress * (timeline.length - 1)
  const frameIndex = Math.min(timeline.length - 1, Math.floor(framePosition))
  const time = timeline[frameIndex] ?? (mode === 'pm' ? '13:00' : '09:30')
  const overviewVisible =
    hasMinuteData &&
    (playback.phase === 'overview' ||
      (!playback.reducedMotion && playback.phase === 'transition'))
  const headerProgress = !hasMinuteData ? 1 : playback.reducedMotion
    ? (overviewVisible ? 0 : 1)
    : playback.transition
  const headingOpacity = 1 - clamp(headerProgress / 0.35)
  const stampOpacity = clamp((headerProgress - 0.35) / 0.65)
  const chartReady = studio || !hasMinuteData || playback.phase !== 'overview'
  const chartReveal =
    studio || !hasMinuteData || playback.reducedMotion
      ? 1
      : clamp((playback.transition - 0.2) / 0.8)
  const chartChromeReveal =
    studio || !hasMinuteData || playback.reducedMotion
      ? 1
      : clamp((playback.transition - 0.52) / 0.48)
  const studioResult = hasMinuteData && playback.chartProgress === 1
  const closeDetails = () => {
    dialogRef.current?.close()
    setDetails(false)
    detailTriggerRef.current?.focus()
  }
  const openDetails = () => {
    if (playback.running) playback.toggle()
    setDetails(true)
  }
  const session: SessionKey =
    mode === 'am' ? 'morning' : mode === 'pm' ? 'afternoon' : 'summary'

  if (!data || coverPinned)
    return (
      <LoadingCover
        studio={studio}
        mode={mode}
        tradingDate={data?.tradingDate}
        error={error}
        pinned={coverPinned}
        recording={recording}
        onRetry={() => {
          setError('')
          setRetry((value) => value + 1)
        }}
        onPlay={() => {
          const url = new URL(window.location.href)
          url.searchParams.delete('cover')
          window.history.replaceState({}, '', url)
          setCoverPinned(false)
          replay()
        }}
      />
    )

  return (
    <main
      className={`broadcast${recording ? ' broadcast--recording' : ''}${studio ? ' broadcast--studio' : ''}`}
      data-phase={playback.phase}
    >
      {studioEdition ? (
        <header className="studio-header">
          <div className="studio-identity" key={identityCycle}>
            <div className="studio-edition">
              <time dateTime={studioEdition.date}>{studioEdition.dateLabel}</time>
              <span>{editionLabel}</span>
            </div>
            <h1>资金流向</h1>
          </div>
          <span className="studio-header-clock">
            {/* <span>{studioResult ? '数据截至' : '回放时点'}</span> */}
            <strong>{hasMinuteData ? time : '—'}</strong>
          </span>
        </header>
      ) : <header className="broadcast-header">
        <div className="broadcast-heading">
          <h1 style={{ opacity: headingOpacity }} aria-hidden={headingOpacity === 0}>
            资金回顾
          </h1>
          <div className="report-edition-track">
            <div
              className={`report-edition report-edition--${mode === 'am' ? 'midday' : 'close'}`}
            >
              <time dateTime={data?.tradingDate}>
                {data?.tradingDate.slice(5).replace('-', '.')}
              </time>
              <span>{mode === 'am' ? '午盘' : '收盘'}</span>
            </div>
          </div>
          <div className="playback-stamp" style={{ opacity: stampOpacity }} aria-hidden={stampOpacity === 0} aria-label="回放时间">
            <strong>{hasMinuteData ? time : '—'}</strong>
          </div>
        </div>
      </header>}

      <section className="presentation" aria-label="市场资金演播">
        <div
          className="chart-panel"
          style={{
            visibility: chartReady ? 'visible' : 'hidden',
            opacity: chartReady ? chartReveal : 0,
            transform: chartReady && chartReveal < 1 ? `translateY(${(1 - chartReveal) * 12}px)` : 'none',
          }}
          aria-hidden={!chartReady}
          inert={!chartReady}
        >
          <div className="chart-caption" style={{ opacity: chartChromeReveal }}>
            {studio ? <span>主力净流向 <em>／ 亿元</em></span> : <span>板块主力净流向 <em>／ 亿 元</em></span>}
            <div className="flow-legend">
              <span className="positive">
                <i />
                流入
              </span>
              <span className="negative">
                <i />
                流出
              </span>
            </div>
          </div>
          <div
            className={`chart-canvas${playback.chartProgress === 1 ? ' chart-canvas--finished' : ''}`}
          >
            {(!studio || hasMinuteData) && <EnergyScene
              sectors={sectors}
              session={session}
              progress={playback.chartProgress}
              reveal={playback.reducedMotion || !hasMinuteData ? 1 : studio
                ? clamp(playback.elapsed / STUDIO_LABEL_ENTRANCE)
                : playback.transition}
              recording={recording}
              reducedMotion={playback.reducedMotion}
              studio={studio}
            />}
            {studio && !data ? (
              <div className="studio-chart-status">
                <div className="studio-chart-grid" aria-hidden="true" />
                <div className="studio-chart-status-copy" role="status">
                  {error ? '资金数据暂未就绪' : '正在读取分时资金'}
                  {error && <button type="button" onClick={() => { setError(''); setRetry((value) => value + 1) }}>重新获取</button>}
                </div>
              </div>
            ) : !hasMinuteData && (
              <div className="empty-session">
                <span>尚未开始的轨迹</span>
                <h2>{MODE_LABEL[mode]}暂无分钟数据</h2>
                <p>
                  {studio ? '当前时段的分时轨迹尚未就绪。' : <>保留全部 {sectors.length} 个板块，不以零值或其他时段替代。<br />可先切换时段，或在新行情就绪后重播。</>}
                </p>
                {!studio && <div>
                  {sectors.map((sector) => (
                    <span key={sector.code}>{sector.name}</span>
                  ))}
                </div>}
              </div>
            )}
          </div>
        </div>

        {!studio && data && <div
          className="market-overview"
          style={{ visibility: overviewVisible ? 'visible' : 'hidden' }}
          aria-hidden={!overviewVisible}
          inert={!overviewVisible}
        >
          {route.capital ? (
            <CapitalOverviewPanel
              points={market.capitalFlow ?? EMPTY_CAPITAL_FLOW}
              tradingDate={data.tradingDate}
              mode={mode}
              elapsed={playback.elapsed}
              reducedMotion={playback.reducedMotion}
            />
          ) : (
            <MarketOverviewPanel
              quotes={market.quotes}
              previousTurnover={market.previousTurnover}
              tradingDate={data.tradingDate}
              mode={mode}
              elapsed={playback.elapsed}
              reducedMotion={playback.reducedMotion}
            />
          )}
        </div>}
      </section>

      <footer className="broadcast-footer">
        <div className="transport">
          <button
            className="play-button"
            type="button"
            disabled={!hasMinuteData && !pending}
            onClick={togglePlayback}
            aria-label={
              playback.running
                ? '暂停回放'
                : playback.phase === 'complete'
                  ? '重新播放'
                  : '继续回放'
            }
          >
            <Icon name={playback.running ? 'pause' : 'play'} />
            <span>
              {playback.running
                ? '暂停'
                : playback.phase === 'complete'
                  ? '播放'
                  : '继续'}
            </span>
          </button>
          <button className="transport-button" type="button" onClick={replay}>
            <Icon name="replay" />
            <span>重播</span>
          </button>
          <button
            className="record-button"
            type="button"
            onClick={toggleRecording}
            aria-pressed={recording}
          >
            <Icon name={recording ? 'exit' : 'record'} />
            <span>{recording ? '退出录屏' : '录屏模式'}</span>
          </button>
          <button
            className="detail-button"
            ref={detailTriggerRef}
            type="button"
            disabled={!data}
            onClick={openDetails}
          >
            数据说明
          </button>
        </div>
        {pending && (
          <p className="refresh-notice" role="status">
            新行情已就绪 · 重播更新
          </p>
        )}
        {warning && <p className="refresh-warning">{warning}</p>}
      </footer>
      <p className="risk-disclaimer">理财有风险，投资需谨慎</p>
      {recording && (
        <button
          className="recording-exit"
          type="button"
          onClick={toggleRecording}
          aria-label="退出录屏模式"
        >
          <Icon name="exit" />
        </button>
      )}
      {details && data && (
        <dialog
          open
          className="data-dialog"
          aria-labelledby="data-heading"
          onCancel={(event) => {
            event.preventDefault()
            closeDetails()
          }}
          ref={(element) => {
            dialogRef.current = element
            if (element && !element.matches(':modal')) {
              element.close()
              element.showModal()
            }
          }}
        >
          <h2 id="data-heading">关于这份资金图</h2>
          <p>
            板块累计资金来自腾讯。分钟轨迹沿用现有价格、成交量估算与本地资金快照校准，不代表逐分钟官方成交明细；概念板块可能重叠，不能相加作为全市场资金。
          </p>
          {studio ? <p>开盘段略加速展示，曲线端点和板块金额使用同一回放进度。</p> : <p>
            市场首页显示上证指数、沪深成交额和涨跌家数。成交额以亿元四舍五入显示；涨跌比例条中，红色为上涨，灰色为平盘，绿色为下跌。指数优先使用东方财富，失败时使用腾讯报价；涨跌家数只取东方财富，两市数据不全时显示“—”，不补零。
          </p>}
          <p>
            图中金额为所选时段资金轨迹；上午、下午从时段起点归零。当前数据日：
            {data.tradingDate}，最后可用分钟：
            {hasMinuteData ? timeline.at(-1) : '暂无数据'}。
          </p>
          {!studio && <p>
            首页仅使用同一交易日的本地时段快照：上午路径读取 11:30 午盘，下午及全天路径读取 15:00 收盘。未采集到的数据留空，不用之后的实时行情补填。
          </p>}
          {route.capital && <p>
            横条以零为中线，向右为净流入，向左为净流出，四档共用同一比例尺。
            四项资金展示东方财富接口的超大单、大单、中单、小单净流入，合并沪深两市相同交易日、相同分钟的对应字段，金额由元换算为亿元。
            这四项按订单规模分类，不代表机构、大户或散户账户身份；不将接口主力字段重复作为第五档相加。
            龙虎榜机构交易只覆盖上榜股票和披露席位，不作为全市场机构资金填入此处。
            使用时段截止前最后一个沪深共同分钟，实际数据时间以横条上方的时点为准。
            日期不符、单边缺失或字段缺失均显示“—”。
          </p>}
          <p>仅供信息参考，不构成任何投资建议。</p>
          <details>
            <summary>查看 {sectors.length} 个板块数据</summary>
            <div className="data-table-wrap">
              <table>
                <caption>所选时段终值（不是全日累计值）</caption>
                <thead>
                  <tr>
                    <th>板块</th>
                    <th>时段终值</th>
                    <th>全日累计</th>
                  </tr>
                </thead>
                <tbody>
                  {sectors.map((sector) => (
                    <tr key={sector.code}>
                      <th>{sector.name}</th>
                      <td>
                        {sector.minuteFlow.length
                          ? formatAmount(sector.minuteFlow.at(-1)!.value)
                          : '暂无数据'}
                      </td>
                      <td>{formatAmount(sector.netInflow)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
          <button
            className="dialog-close"
            type="button"
            onClick={closeDetails}
            autoFocus
          >
            明白了
          </button>
        </dialog>
      )}
    </main>
  )
}
