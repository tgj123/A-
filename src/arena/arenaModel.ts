import type { SectorFlow } from '../types'

export type ArenaRoute = 'am' | 'pm' | 'all'

/** 单屏榜单最多展示的板块行数：一屏放下全部热门板块 */
export const ARENA_VISIBLE_LIMIT = 36
/** 数据池大小：多取一些板块，让榜单信息量更足 */
export const ARENA_SELECTED_COUNT = 36

/**
 * 播放总时长 10 秒，四段式电影节奏：
 * 开场标题 → 全场净额滚动 → 全景榜单逐分钟生长 → 谢幕定格。
 */
export const TIMELINE = {
  opening: 900,
  hero: 800,
  battle: 6100,
  finale: 900,
  hold: 1300,
} as const

export const BATTLE_START = TIMELINE.opening + TIMELINE.hero
export const FINALE_START = BATTLE_START + TIMELINE.battle
export const HOLD_START = FINALE_START + TIMELINE.finale
export const TOTAL_DURATION = HOLD_START + TIMELINE.hold

export type ArenaPhase = 'opening' | 'hero' | 'battle' | 'finale' | 'hold' | 'complete'

export interface ArenaItem {
  sector: SectorFlow
  /** 当前播放时刻的板块资金值（元） */
  value: number
  /** 时段终值：优先取分钟轨迹终点，缺失时回退到累计净流入 */
  finalValue: number
  rank: number
  /** 该行入场动画的起始时刻（毫秒），按名次错峰 */
  entranceDelay: number
}

export interface ArenaFrame {
  phase: ArenaPhase
  elapsed: number
  progress: number
  heroProgress: number
  heroValue: number
  battleProgress: number
  finaleProgress: number
  /** 播放阶段的分钟时间标签，如 "14:35" */
  time: string
  /** 榜单条形共用比例尺（元） */
  scaleMax: number
  /** 全景榜单：全部板块按终值降序，流入在上、流出在下 */
  items: ArenaItem[]
  netTotal: number
  /** 流入/流出方向各自的合计金额（元），用于资金天平比例条 */
  inflowSum: number
  outflowSum: number
  inflowCount: number
  outflowCount: number
  hasMinuteData: boolean
}

const clamp01 = (value: number) => Math.min(1, Math.max(0, value))
const easeInOutCubic = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2)
const easeOutCubic = (t: number) => 1 - Math.pow(1 - t, 3)

export function getArenaRoute(pathname: string): ArenaRoute | null {
  const route = pathname.replace(/^\/+|\/+$/g, '').toLowerCase()
  if (route !== 'arena' && !route.startsWith('arena/')) return null
  const segment = route.split('/')[1] ?? 'all'
  return segment === 'am' || segment === 'pm' ? segment : 'all'
}

/**
 * 上午/下午时段的 netInflow 是全日累计口径，不能当作时段终值，
 * 必须优先使用已归零基线的分钟轨迹终点。
 */
function finalValueOf(sector: SectorFlow): number {
  return sector.minuteFlow.at(-1)?.value ?? sector.netInflow
}

function valueAtPoint(sector: SectorFlow, pointIndex: number): number {
  if (!sector.minuteFlow.length) return finalValueOf(sector)
  return sector.minuteFlow[Math.min(pointIndex, sector.minuteFlow.length - 1)]?.value ?? 0
}

export function getArenaFrame(sectors: SectorFlow[], elapsed: number): ArenaFrame {
  const time = Math.min(Math.max(elapsed, 0), TOTAL_DURATION)
  const hasMinuteData = sectors.some((sector) => sector.minuteFlow.length > 0)
  const phase: ArenaPhase =
    time < TIMELINE.opening
      ? 'opening'
      : time < BATTLE_START
        ? 'hero'
        : time < FINALE_START
          ? 'battle'
          : time < HOLD_START
            ? 'finale'
            : time < TOTAL_DURATION
              ? 'hold'
              : 'complete'

  // 榜单槽位按“终值”降序固定：流入板块在上、流出板块在下，
  // 播放中条形沿真实分钟轨迹生长，中途可能出现名次交叉但构图稳定。
  const finalByCode = new Map(sectors.map((sector) => [sector.code, finalValueOf(sector)]))
  const finalOf = (sector: SectorFlow) => finalByCode.get(sector.code) ?? 0
  const slots = sectors
    .slice()
    .sort((left, right) => finalOf(right) - finalOf(left))
    .slice(0, ARENA_VISIBLE_LIMIT)

  const scaleMax = Math.max(1, ...slots.map((sector) => Math.abs(finalOf(sector))))

  // 无分钟数据时跳过轨迹回放，直接展示终值（入场动画仍然保留）。
  const rawBattle = clamp01((time - BATTLE_START) / TIMELINE.battle)
  const battleProgress = hasMinuteData ? easeInOutCubic(rawBattle) : 1
  const pointCount = Math.max(1, ...slots.map((sector) => sector.minuteFlow.length))
  const pointIndex = Math.min(pointCount - 1, Math.floor(battleProgress * pointCount))
  const longestFlow = slots.reduce<SectorFlow['minuteFlow']>(
    (best, sector) => (sector.minuteFlow.length > best.length ? sector.minuteFlow : best),
    [],
  )
  const timeLabel = longestFlow.length
    ? longestFlow[Math.min(pointIndex, longestFlow.length - 1)].time
    : '—'

  const buildItem = (sector: SectorFlow, rank: number): ArenaItem => {
    const finalValue = finalOf(sector)
    const entranceDelay = BATTLE_START + (rank - 1) * 40
    const value = sector.minuteFlow.length
      ? valueAtPoint(sector, pointIndex)
      : // 缺分钟轨迹的板块用入场坡度从 0 展开，避免开场就是满格。
        finalValue * clamp01((time - entranceDelay) / 600)
    return { sector, value, finalValue, rank, entranceDelay }
  }

  const items = slots.map((sector, index) => buildItem(sector, index + 1))

  const heroProgress = easeOutCubic(clamp01((time - TIMELINE.opening) / TIMELINE.hero))
  const finals = sectors.map(finalOf)
  const netTotal = finals.reduce((sum, value) => sum + value, 0)
  const inflowSum = finals.filter((value) => value > 0).reduce((sum, value) => sum + value, 0)
  const outflowSum = finals.filter((value) => value < 0).reduce((sum, value) => sum + value, 0)

  return {
    phase,
    elapsed: time,
    progress: time / TOTAL_DURATION,
    heroProgress,
    heroValue: netTotal * heroProgress,
    battleProgress,
    finaleProgress: clamp01((time - FINALE_START) / TIMELINE.finale),
    time: timeLabel,
    scaleMax,
    items,
    netTotal,
    inflowSum,
    outflowSum,
    inflowCount: finals.filter((value) => value > 0).length,
    outflowCount: finals.filter((value) => value < 0).length,
    hasMinuteData,
  }
}
