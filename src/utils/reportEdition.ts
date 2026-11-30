import type { ViewMode } from '../playback/presentationRoute'

/** The loading cover describes the requested report, not a verified data date. */
export function getReportEdition(mode: ViewMode, tradingDate?: string, now = new Date()) {
  const date = tradingDate ?? new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(now)
  const [, month, day] = date.split('-')
  return {
    date,
    dateLabel: `${Number(month)}月${Number(day)}日`,
    year: date.slice(0, 4),
    weekday: new Intl.DateTimeFormat('zh-CN', {
      timeZone: 'Asia/Shanghai', weekday: 'long',
    }).format(new Date(`${date}T12:00:00+08:00`)),
    session: mode === 'am' ? '午盘' : '收盘',
    verified: Boolean(tradingDate),
  }
}
