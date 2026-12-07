const LABEL_RANK_SPAN_PERCENT = 92

export function getFlowLabelCenterPercent(rank: number, count: number): number {
  return 3 + rank * LABEL_RANK_SPAN_PERCENT / Math.max(count - 1, 1)
}

export function getFlowLabelHeightPercent(count: number): number {
  if (count <= 28) return 3.2
  // 密集排布时为像素取整留出余量，避免矮屏上相邻卡片贴在一起。
  return 0.9 * LABEL_RANK_SPAN_PERCENT / (count - 1)
}

/** 标签与连接线共用像素对齐后的坐标，避免文字发虚或连线偏离中心。 */
export function getFlowLabelPosition(
  width: number,
  height: number,
  topPercent: number,
  labelHeight: number,
  pixelRatio: number,
  leftFraction = 0.57,
): { left: number; top: number; centerY: number } {
  const ratio = Math.max(1, pixelRatio || 1)
  const snap = (value: number) => Math.round(value * ratio) / ratio
  const top = snap(Math.max(0, Math.min(height - labelHeight, height * topPercent / 100 - labelHeight / 2)))
  return { left: snap(width * leftFraction), top, centerY: top + labelHeight / 2 }
}
