import { describe, expect, it } from 'vitest'
import { getReportEdition } from './reportEdition'

describe('cover report edition', () => {
  it('uses the Shanghai calendar before data arrives', () => {
    expect(getReportEdition('am', undefined, new Date('2026-11-16T17:00:00Z'))).toEqual({
      date: '2026-11-17', dateLabel: '11月17日', year: '2026',
      weekday: '星期二', session: '午盘', verified: false,
    })
  })
  it.each(['pm', 'all'] as const)('labels %s as the closing edition', mode => {
    expect(getReportEdition(mode).session).toBe('收盘')
  })
  it('keeps the actual trading date even when it is older than today', () => {
    const edition = getReportEdition('am', '2026-11-13', new Date('2026-11-17T05:00:00Z'))
    expect(edition.dateLabel).toBe('11月13日')
    expect(edition.weekday).toBe('星期五')
    expect(edition.verified).toBe(true)
  })
})
