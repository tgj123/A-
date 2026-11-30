import { describe, expect, it } from 'vitest'
import { getPresentationRoute } from './presentationRoute'
describe('presentation intro routes', () => {
  it.each([
    ['/capital', true, 'all'], ['/capital/', true, 'all'],
    ['/capital/am', true, 'am'], ['/capital/pm', true, 'pm'], ['/CAPITAL/ALL/', true, 'all'],
    ['/', false, 'am'], ['/am', false, 'am'], ['/pm', false, 'pm'], ['/all', false, 'all'],
    ['/capital/unknown', false, 'am'],
  ] as const)('parses %s without changing existing routes', (path, capital, mode) => {
    expect(getPresentationRoute(path)).toEqual({ capital, mode })
  })
})
