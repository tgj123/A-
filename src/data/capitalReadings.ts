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
