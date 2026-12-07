import type { CapitalSnapshot } from './marketOverview'

/** Display the provider's order-size fields, never inferred investor identities. */
export function getCapitalReadings(snapshot: CapitalSnapshot | null) {
  return ([
    { id: 'superLarge', label: '超大单', tone: 'super-large' },
    { id: 'large', label: '大单', tone: 'large' },
    { id: 'medium', label: '中单', tone: 'medium' },
    { id: 'small', label: '小单', tone: 'small' },
  ] as const).map(reading => {
    const value = snapshot?.[reading.id]
    return {
      ...reading,
      basis: '净流入',
      value: value != null && Number.isFinite(value) ? value : null,
    }
  })
}

/** Select one real order-size reading for the opening, without inventing missing amounts. */
export function selectCapitalHighlight(readings: ReturnType<typeof getCapitalReadings>) {
  let best: ((typeof readings)[number] & { value: number }) | null = null
  for (const reading of readings) {
    if (reading.value != null && (best == null || Math.abs(reading.value) > Math.abs(best.value))) {
      best = { ...reading, value: reading.value }
    }
  }
  return best
}
