import { describe, expect, it } from 'vitest'
import type { SectorFlow } from '../types'
import {
  ARENA_VISIBLE_LIMIT,
  BATTLE_START,
  FINALE_START,
  TIMELINE,
  TOTAL_DURATION,
  getArenaFrame,
  getArenaRoute,
} from './arenaModel'

function sector(code: string, values: number[], netInflow = values.at(-1) ?? 0): SectorFlow {
  return {
    code,
    name: code,
    netInflow,
    changePercent: 0,
    leadingStock: '',
    rank: 0,
    turnover: 0,
    turnoverRate: 0,
    amplitude: 0,
    heatScore: 0,
    minuteFlow: values.map((value, index) => ({ time: `09:${30 + index}`, value })),
  }
}

describe('getArenaRoute', () => {
  it('识别 arena 路径及其时段参数', () => {
    expect(getArenaRoute('/arena')).toBe('all')
    expect(getArenaRoute('/arena/')).toBe('all')
    expect(getArenaRoute('/arena/am')).toBe('am')
    expect(getArenaRoute('/arena/pm')).toBe('pm')
    expect(getArenaRoute('/arena/all')).toBe('all')
    expect(getArenaRoute('/ARENA/AM')).toBe('am')
  })

  it('不误识别其他路径', () => {
    expect(getArenaRoute('/flow/am')).toBeNull()
    expect(getArenaRoute('/arenas')).toBeNull()
    expect(getArenaRoute('/')).toBeNull()
  })
})

describe('getArenaFrame', () => {
  const sectors = [
    sector('A', [0, 100, 200, 300]),
    sector('B', [0, -50, -150, -250]),
    sector('C', [0, 20, 40, 60]),
    sector('D', [0, -5, -10, -15]),
  ]

  it('一次回放在 10 秒结束', () => {
    expect(getArenaFrame(sectors, 9999).phase).toBe('hold')
    expect(TOTAL_DURATION).toBe(10000)
    expect(FINALE_START).toBe(BATTLE_START + TIMELINE.battle)
  })

  it('按阶段推进 phase', () => {
    expect(getArenaFrame(sectors, 0).phase).toBe('opening')
    expect(getArenaFrame(sectors, TIMELINE.opening).phase).toBe('hero')
    expect(getArenaFrame(sectors, BATTLE_START).phase).toBe('battle')
    expect(getArenaFrame(sectors, FINALE_START).phase).toBe('finale')
    expect(getArenaFrame(sectors, TOTAL_DURATION).phase).toBe('complete')
  })

  it('全景榜单按终值降序，流入在上流出在下', () => {
    const frame = getArenaFrame(sectors, TOTAL_DURATION)
    expect(frame.items.map((item) => item.sector.code)).toEqual(['A', 'C', 'D', 'B'])
    expect(frame.items[0].finalValue).toBe(300)
    expect(frame.items.at(-1)!.finalValue).toBe(-250)
    expect(frame.scaleMax).toBe(300)
  })

  it('battle 起点为 0，终点等于终值', () => {
    const start = getArenaFrame(sectors, BATTLE_START)
    const end = getArenaFrame(sectors, TOTAL_DURATION)
    expect(start.items[0].value).toBe(0)
    expect(end.items[0].value).toBe(300)
    expect(end.items.at(-1)!.value).toBe(-250)
    expect(end.time).toBe('09:33')
  })

  it('hero 数字从 0 滚动到全场净额，天平合计按方向分组', () => {
    const frame = getArenaFrame(sectors, TOTAL_DURATION)
    expect(getArenaFrame(sectors, 0).heroValue).toBe(0)
    expect(frame.netTotal).toBe(95) // 300 - 250 + 60 - 15
    expect(frame.inflowSum).toBe(360)
    expect(frame.outflowSum).toBe(-265)
    expect(frame.inflowCount).toBe(2)
    expect(frame.outflowCount).toBe(2)
  })

  it('缺少分钟数据时直接展示终值', () => {
    const staticSectors = [
      { ...sector('A', []), minuteFlow: [], netInflow: 200 },
      { ...sector('B', []), minuteFlow: [], netInflow: -120 },
    ]
    const frame = getArenaFrame(staticSectors, BATTLE_START + 300)
    expect(frame.hasMinuteData).toBe(false)
    // 入场坡度尚未走完，值介于 0 与终值之间
    expect(frame.items[0].value).toBeGreaterThan(0)
    expect(frame.items[0].value).toBeLessThan(200)
    expect(getArenaFrame(staticSectors, TOTAL_DURATION).items[0].value).toBe(200)
  })

  it('候选超过上限时按终值截取', () => {
    const many = Array.from({ length: ARENA_VISIBLE_LIMIT + 6 }, (_, index) =>
      sector(`S${index}`, [0, (ARENA_VISIBLE_LIMIT + 6 - index) * 10]),
    )
    const frame = getArenaFrame(many, TOTAL_DURATION)
    expect(frame.items).toHaveLength(ARENA_VISIBLE_LIMIT)
    expect(frame.items[0].sector.code).toBe('S0')
  })
})
