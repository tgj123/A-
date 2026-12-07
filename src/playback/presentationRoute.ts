export type ViewMode = 'am' | 'pm' | 'all'
export function isStudioRoute(pathname: string) {
  return /^(?:am|all)$/.test(pathname.replace(/^\/+|\/+$/g, '').toLowerCase())
}

export function getPresentationRoute(pathname: string) {
  const route = pathname.replace(/^\/+|\/+$/g, '').toLowerCase()
  const capital = /^capital(?:\/(?:am|pm|all))?$/.test(route)
  const segment = capital ? route.split('/')[1] ?? 'all' : route
  const mode: ViewMode = segment === 'pm' || segment === 'all' ? segment : 'am'
  return { capital, mode }
}
