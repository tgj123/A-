import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { loadDailyFlow } from '../data/fundFlow'
import type { DailyFundFlow, SectorFlow } from '../types'
import { formatAmount } from '../utils/format'
import { getReportEdition } from '../utils/reportEdition'
import {
  ARENA_SELECTED_COUNT,
  BATTLE_START,
  HOLD_START,
  TOTAL_DURATION,
  getArenaFrame,
  type ArenaFrame,
  type ArenaItem,
  type ArenaRoute,
} from './arenaModel'
import './arena.css'

/** 固定设计画布：1080×1920 竖屏，按窗口等比缩放，保证录制画面高清稳定 */
const DESIGN_WIDTH = 1080
const DESIGN_HEIGHT = 1920

const SESSION_LABEL: Record<ArenaRoute, string> = {
  am: '午盘',
  pm: '下午盘',
  all: '收盘',
}

const clamp01 = (value: number) => Math.min(1, Math.max(0, value))
const easeOutCubic = (t: number) => 1 - Math.pow(1 - t, 3)

function computeScale(): number {
  return Math.min(window.innerWidth / DESIGN_WIDTH, window.innerHeight / DESIGN_HEIGHT)
}

interface ListRowProps {
  item: ArenaItem
  elapsed: number
  scaleMax: number
  /** 谢幕高光行：榜首流入与流出方向的第一名 */
  leader: boolean
}

function ListRow({ item, elapsed, scaleMax, leader }: ListRowProps) {
  const appear = easeOutCubic(clamp01((elapsed - item.entranceDelay) / 300))
  // 强度按同一套净额比例绘制，保留原来的播放节奏。
  const barScale = Math.min(1, Math.abs(item.value) / scaleMax)
  const direction = item.value > 0 ? 'up' : item.value < 0 ? 'down' : 'flat'

  return (
    <li
      className={leader ? 'arena-row arena-row--leader' : 'arena-row'}
      data-dir={direction}
      style={{
        opacity: appear,
        transform: appear < 1 ? `translateX(${(1 - appear) * -20}px)` : undefined,
      }}
    >
      <span className="arena-row-rank" aria-hidden="true">{String(item.rank).padStart(2, '0')}</span>
      <span className="arena-row-name">{item.sector.name}</span>
      <div className="arena-row-metric">
        <strong className="arena-row-amount">{formatAmount(item.value)}</strong>
        <span className="arena-row-bar" aria-hidden="true">
          <i className="arena-row-bar-fill" style={{ transform: `scaleX(${barScale})` }} />
        </span>
      </div>
    </li>
  )
}

export function ArenaPage({ route }: { route: ArenaRoute }) {
  const [data, setData] = useState<DailyFundFlow | null>(null)
  const [error, setError] = useState('')
  const [retry, setRetry] = useState(0)
  const [elapsed, setElapsed] = useState(0)
  const [replayId, setReplayId] = useState(0)
  const [scale, setScale] = useState(computeScale)
  const startedAtRef = useRef(performance.now())
  // 录屏场景固定单次数据，不做周期刷新，避免录制中途数据跳变
  const params = useMemo(() => new URLSearchParams(window.location.search), [])
  const loop = params.get('loop') === '1'
  const record = params.get('record') === '1'
  // 海报模式：直接渲染最终帧，用于验证与截取视频封面图
  const poster = params.get('poster') === '1'

  useEffect(() => {
    const controller = new AbortController()
    loadDailyFlow(controller.signal, ARENA_SELECTED_COUNT)
      .then((next) => {
        if (!controller.signal.aborted) {
          setData(next)
          setError('')
        }
      })
      .catch((reason: unknown) => {
        if (!controller.signal.aborted) {
          setError(reason instanceof Error ? reason.message : '数据加载失败')
        }
      })
    return () => controller.abort()
  }, [retry])

  useEffect(() => {
    const update = () => setScale(computeScale())
    window.addEventListener('resize', update)
    return () => window.removeEventListener('resize', update)
  }, [])

  const restart = useCallback(() => {
    setElapsed(0)
    setReplayId((value) => value + 1)
  }, [])

  useEffect(() => {
    if (!data || poster) return
    // 尊重系统减少动态偏好：直接呈现终态数据
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setElapsed(TOTAL_DURATION)
      return
    }
    startedAtRef.current = performance.now()
    let hiddenAt: number | null = null
    let frame = 0
    let loopTimer = 0
    const tick = (now: number) => {
      // 页面隐藏时冻结时钟，恢复时整体顺延，录屏切窗不会丢帧跳秒
      if (document.hidden) {
        hiddenAt ??= now
        frame = requestAnimationFrame(tick)
        return
      }
      if (hiddenAt !== null) {
        startedAtRef.current += now - hiddenAt
        hiddenAt = null
      }
      const next = Math.min(TOTAL_DURATION, now - startedAtRef.current)
      setElapsed(next)
      if (next < TOTAL_DURATION) frame = requestAnimationFrame(tick)
      else if (loop) {
        // 循环模式：定格 800ms 后自动重播，便于反复录制不同版本
        loopTimer = window.setTimeout(() => {
          startedAtRef.current = performance.now()
          setElapsed(0)
          frame = requestAnimationFrame(tick)
        }, 800)
      }
    }
    frame = requestAnimationFrame(tick)
    return () => {
      cancelAnimationFrame(frame)
      window.clearTimeout(loopTimer)
    }
  }, [data, loop, poster, replayId])

  // 海报固定在终帧；播放页面仍可用空格 / R 重播。
  useEffect(() => {
    if (!data || poster) return
    const onKey = (event: KeyboardEvent) => {
      if (event.repeat || event.ctrlKey || event.metaKey || event.altKey || event.target instanceof HTMLButtonElement) return
      if (event.code !== 'Space' && event.key.toLowerCase() !== 'r') return
      event.preventDefault()
      restart()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [data, poster, restart])

  const sectors: SectorFlow[] = useMemo(() => {
    if (!data) return []
    return route === 'am'
      ? data.morning.sectors
      : route === 'pm'
        ? data.afternoon.sectors
        : data.allDaySectors
  }, [data, route])

  const displayElapsed = poster ? TOTAL_DURATION : elapsed
  const frame: ArenaFrame = useMemo(() => getArenaFrame(sectors, displayElapsed), [sectors, displayElapsed])

  const openingProgress = easeOutCubic(clamp01(frame.elapsed / 900))
  const heroOpacity = clamp01((frame.elapsed - 550) / 500)
  const listOpacity = clamp01((frame.elapsed - BATTLE_START + 200) / 400)
  // 资金天平：流入占合计的比例，决定红绿两段的宽度
  const balanceTotal = frame.inflowSum - frame.outflowSum
  const inflowShare = balanceTotal > 0 ? frame.inflowSum / balanceTotal : 0.5
  const heroAmount = formatAmount(frame.heroValue)
  const heroUnit = heroAmount.match(/[亿万]$/)?.[0] ?? '元'
  const heroNumber = heroAmount.replace(/[亿万]$/, '')
  const rowCount = Math.max(1, Math.ceil(frame.items.length / 2))
  // 谢幕时标记流入和流出各自最大的板块。
  const leaderInflowCode = frame.items.find((item) => item.finalValue > 0)?.sector.code
  const leaderOutflowCode = [...frame.items].reverse().find((item) => item.finalValue < 0)?.sector.code

  if (error) {
    return (
      <main className="arena-message">
        <p>{error}</p>
        <button type="button" onClick={() => setRetry((value) => value + 1)}>
          重试
        </button>
      </main>
    )
  }
  if (!data) return <main className="arena-message">加载中</main>

  return (
    <main className={`arena-viewport${record ? ' arena-viewport--record' : ''}`}>
      <div
        className="arena-stage"
        style={{ transform: `translate(-50%, -50%) scale(${scale})` }}
        data-phase={frame.phase}
      >
        <header className="arena-head">
          <div className="arena-head-left" style={{ opacity: openingProgress, transform: openingProgress < 1 ? `translateY(${(1 - openingProgress) * 22}px)` : undefined }}>
            <div className="arena-edition">
              <time dateTime={data.tradingDate}>{getReportEdition(route, data.tradingDate).dateLabel}</time>
              <span>{SESSION_LABEL[route]}</span>
            </div>
            <h1 className="arena-title">板块资金榜</h1>
          </div>
          <div className="arena-clock" style={{ opacity: heroOpacity }}>
            <span>{poster ? '数据截至' : '回放时刻'}</span>
            <strong>{frame.time}</strong>
          </div>
        </header>

        <section className="arena-hero" aria-labelledby="arena-net-title" style={{ opacity: heroOpacity }}>
          <div className="arena-hero-main">
            <h2 id="arena-net-title" className="arena-hero-label">主力净额合计</h2>
            <strong className={`arena-hero-value ${frame.netTotal > 0 ? 'up' : frame.netTotal < 0 ? 'down' : ''}`}>
              {heroNumber}<small>{heroUnit}</small>
            </strong>
          </div>
          <dl className="arena-totals">
            <div>
              <dt><i className="arena-dot up" />净流入 <span>{frame.inflowCount} 板块</span></dt>
              <dd className="up">{formatAmount(frame.inflowSum)}</dd>
            </div>
            <div>
              <dt><i className="arena-dot down" />净流出 <span>{frame.outflowCount} 板块</span></dt>
              <dd className="down">{formatAmount(frame.outflowSum)}</dd>
            </div>
          </dl>
          <div
            className="arena-balance"
            aria-hidden="true"
            style={{ transform: `scaleX(${easeOutCubic(frame.heroProgress)})` }}
          >
            {balanceTotal > 0 && <>
              <i className="arena-balance-in" style={{ width: `${inflowShare * 100}%` }} />
              <i className="arena-balance-out" />
            </>}
          </div>
        </section>

        <section className="arena-list" aria-labelledby="arena-list-title" style={{ opacity: listOpacity }}>
          <div className="arena-list-head">
            <h2 id="arena-list-title">板块排行 <span>{frame.items.length}</span></h2>
            <span>主力净额</span>
          </div>
          <ol className="arena-list-body" style={{ gridTemplateRows: `repeat(${rowCount}, minmax(0, 1fr))` }}>
            {frame.items.map((item) => (
              <ListRow
                key={item.sector.code}
                item={item}
                elapsed={frame.elapsed}
                scaleMax={frame.scaleMax}
                leader={item.sector.code === leaderInflowCode || item.sector.code === leaderOutflowCode}
              />
            ))}
          </ol>
        </section>

        <footer className="arena-foot" style={{ opacity: clamp01((frame.elapsed - (HOLD_START - 500)) / 700) }}>
          <p>理财有风险，投资需谨慎</p>
          <p className="arena-source">腾讯证券 · 分钟轨迹为估算值</p>
        </footer>
      </div>

      {!record && (
        <div className="arena-hint" aria-hidden="true">
          空格 / R 重播 · ?loop=1 循环 · ?record=1 录屏 · 建议 1080×1920 窗口
        </div>
      )}
    </main>
  )
}
