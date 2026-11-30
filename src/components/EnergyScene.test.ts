import { describe, expect, it } from 'vitest'
import { Vector3 } from 'three'
import { LineGeometry } from 'three/addons/lines/LineGeometry.js'
import { makeTicks, MAX_VISIBLE_SECTORS, updateCurveReveal } from './EnergyScene'

describe('makeTicks', () => {
  it('ALL 模式只显示三个间距清晰的关键时间刻度', () => {
    expect(makeTicks('summary')).toEqual([
      { text: '09:30', position: 0 },
      { text: '13:00', position: 121 / 241 },
      { text: '15:00', position: 1 },
    ])
  })

  it('AM 模式仅保留开盘、中点和收盘三个刻度', () => {
    expect(makeTicks('morning')).toEqual([
      { text: '09:30', position: 0 },
      { text: '10:30', position: 0.5 },
      { text: '11:30', position: 1 },
    ])
  })

  it('折线图请求最多 32 个板块', () => {
    expect(MAX_VISIBLE_SECTORS).toBe(32)
  })
})

describe('updateCurveReveal', () => {
  it('跳帧和回退时恢复上一条被截短的线段，收盘时保留完整数据', () => {
    const points = [0, 1, 2, 3].map((x) => new Vector3(x, x * 2, 0))
    const geometry = new LineGeometry().setPositions(points.flatMap((point) => point.toArray()))
    const ends = geometry.getAttribute('instanceEnd')
    let partial = updateCurveReveal(geometry, points, -1, 0, new Vector3(.5, 1, 0))
    expect(geometry.instanceCount).toBe(1)
    expect(ends.getX(0)).toBe(.5)

    partial = updateCurveReveal(geometry, points, partial, 2, new Vector3(2.5, 5, 0))
    expect(geometry.instanceCount).toBe(3)
    expect(ends.getX(0)).toBe(1)
    expect(ends.getX(2)).toBe(2.5)

    partial = updateCurveReveal(geometry, points, partial, 0, new Vector3(.25, .5, 0))
    expect(geometry.instanceCount).toBe(1)
    expect(ends.getX(2)).toBe(3)

    expect(updateCurveReveal(geometry, points, partial, 3, points[3])).toBe(-1)
    expect(geometry.instanceCount).toBe(3)
    expect(ends.getX(0)).toBe(1)
    expect(ends.getX(2)).toBe(3)
  })
})
