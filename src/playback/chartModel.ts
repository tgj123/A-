import type { MinuteFlowPoint, SectorFlow } from '../types'

export function buildChartTimeline(sectors: SectorFlow[]): string[] {
  const times = [
    ...new Set(
      sectors.flatMap((sector) => sector.minuteFlow.map((point) => point.time)),
    ),
  ].sort()
  // Duplicate a single available minute so line geometry is still well-formed.
  return times.length > 1 ? times : [times[0] ?? '09:30', times[0] ?? '09:30']
}

/** Interpolate missing samples against a shared minute timeline, not independent array lengths. */
export function sampleSeries(
  points: MinuteFlowPoint[],
  timeline: string[],
): number[] {
  if (!points.length) return timeline.map(() => 0)
  const sorted = [...points].sort((a, b) => a.time.localeCompare(b.time))
  let cursor = 0
  return timeline.map((time) => {
    while (cursor + 1 < sorted.length && sorted[cursor + 1].time <= time)
      cursor++
    const before = sorted[cursor],
      after = sorted[cursor + 1]
    if (time <= before.time || !after) return before.value
    const minute = (stamp: string) =>
      Number(stamp.slice(0, 2)) * 60 + Number(stamp.slice(3, 5))
    const ratio =
      (minute(time) - minute(before.time)) /
      Math.max(1, minute(after.time) - minute(before.time))
    return before.value + (after.value - before.value) * ratio
  })
}
