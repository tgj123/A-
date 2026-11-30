import { describe, expect, it } from 'vitest'
import { getFlowLabelCenterPercent, getFlowLabelHeightPercent, getFlowLabelPosition } from './flowLabelLayout'

describe('getFlowLabelPosition', () => {
  it('按实际卡片高度计算顶部，让连接线指向卡片中心', () => {
    const position = getFlowLabelPosition(1080, 1600, 50, 46, 1)
    expect(position).toEqual({ left: 616, top: 777, centerY: 800 })
  })

  it('在高像素密度屏幕按设备像素对齐', () => {
    const position = getFlowLabelPosition(393, 1000, 33.333, 32, 2)
    expect(position.left * 2).toBe(Math.round(position.left * 2))
    expect(position.top * 2).toBe(Math.round(position.top * 2))
    expect(position.centerY).toBe(position.top + 16)
  })

  it.each([500, 700, 1600])('32 个标签在 %ipx 高的画布内不重叠', (height) => {
    const labelHeight = Math.round(height * getFlowLabelHeightPercent(32) / 100)
    const positions = Array.from({ length: 32 }, (_, rank) =>
      getFlowLabelPosition(393, height, getFlowLabelCenterPercent(rank, 32), labelHeight, 1))
    expect(positions[0].top).toBeGreaterThanOrEqual(0)
    expect(positions.at(-1)!.top + labelHeight).toBeLessThanOrEqual(height)
    positions.slice(1).forEach((position, index) => {
      expect(position.top - positions[index].top).toBeGreaterThanOrEqual(labelHeight + 1)
    })
  })

  it('板块较少时保留原高度，不放大标签', () => {
    expect(getFlowLabelHeightPercent(28)).toBe(3.2)
    expect(getFlowLabelHeightPercent(1)).toBe(3.2)
  })
})
