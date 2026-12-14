import type { ViewMode } from '../playback/presentationRoute'
import { getReportEdition } from '../utils/reportEdition'

interface LoadingCoverProps {
  studio?: boolean
  mode: ViewMode
  tradingDate?: string
  error: string
  pinned: boolean
  recording: boolean
  onRetry: () => void
  onPlay: () => void
}

/** Static from the first paint, so a slow request never leaves a blank cover. */
export function LoadingCover({ studio, mode, tradingDate, error, pinned, recording, onRetry, onPlay }: LoadingCoverProps) {
  const edition = getReportEdition(mode, tradingDate)
  const ready = Boolean(tradingDate)
  return (
    <main className={`broadcast edition-cover${studio ? ' broadcast--studio' : ''}${studio && recording ? ' broadcast--recording' : ''}${recording ? ' edition-cover--clean' : ''}`} aria-label="资金流向封面">
      <header className="cover-masthead">
        <span className="brand-mark" aria-hidden="true"><i /><i /><i /></span>
        <span>主力资金流向</span>
        <span className="cover-year">{edition.year}</span>
      </header>

      <section className="cover-composition" aria-labelledby="cover-title">
        <div className="cover-date-meta">
          <span>{edition.verified ? '交易日期' : '报告日期'}</span>
          <span>{edition.weekday}</span>
        </div>
        <time className="cover-date" dateTime={edition.date}>{edition.dateLabel}</time>
        <h1 id="cover-title" className="cover-title">
          <span className="cover-session">{edition.session}</span>
          <span>资金流向</span>
        </h1>
        {!studio && <div className="cover-caption"><span aria-hidden="true" />看清板块资金的每一步</div>}
        {!studio && <div className="cover-index" aria-hidden="true">
          <span>板块资金</span><span>分时轨迹</span>
        </div>}
      </section>

      <footer className="cover-footer">
        <div className="cover-status" role="status" aria-live="polite">
          <span className="cover-status-dot" aria-hidden="true" />
          <span>{error ? '数据暂未就绪' : ready ? '数据已就绪' : '正在准备资金回放'}</span>
          <span className="cover-status-tag">{pinned ? '封面模式' : '自动播放'}</span>
        </div>
        {error ? (
          <div className="cover-feedback">
            <p>{error}</p>
            <button type="button" onClick={onRetry}>重新获取数据 <span aria-hidden="true">↗</span></button>
          </div>
        ) : !ready ? (
          <p className="cover-data-note">{recording ? '以接口实际交易日期为准' : '数据就绪后显示实际交易日期，不填充模拟数值'}</p>
        ) : pinned && !recording ? (
          <button className="cover-play" type="button" onClick={onPlay}>进入回放 <span aria-hidden="true">↗</span></button>
        ) : null}
        <p className="cover-risk">理财有风险，投资需谨慎</p>
      </footer>
    </main>
  )
}
