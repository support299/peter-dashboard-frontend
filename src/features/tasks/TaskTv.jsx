import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { api, readJson } from '../../lib'
import { useAuth } from '../../app/providers/AuthProvider'
import { FLAG_LABEL, clock, dueText } from './format'
import './tasks.css'

const REFRESH_MS = 30 * 1000
const PAGE_MS = 15 * 1000
const IDLE_MS = 3 * 1000
const DONE_SHOWN = 6
const ROW_EM = 3.2 // one task row with its gap, in em: .tv-board-row is 2.7em (line-height 1.3 + padding) + 0.45em gap
const SMALL_SCREEN = '(max-width: 900px), (max-height: 520px)' // same as the CSS: one column, the page scrolls

function fullscreen() {
  try {
    if (!document.fullscreenElement) document.documentElement.requestFullscreen?.()?.catch?.(() => {})
  } catch {
    // Some TV browsers have no full-screen support: the page still fills the window.
  }
}

/** How many task rows fit in the tasks panel, measured on screen (not guessed), so no row is cut off. */
function rowsThatFit(panel) {
  if (!panel || window.matchMedia(SMALL_SCREEN).matches) return 8
  const em = parseFloat(getComputedStyle(panel).fontSize) || 16
  const heading = panel.firstElementChild
  const head = heading ? heading.offsetHeight + (parseFloat(getComputedStyle(heading).marginBottom) || 0) : 0
  return Math.max(2, Math.floor((panel.clientHeight - head + 0.45 * em) / (ROW_EM * em)))
}

function timeOf(value) {
  return value ? new Date(value).toLocaleTimeString('en-CA', { hour: 'numeric', minute: '2-digit' }) : ''
}

/**
 * The office TV (Peter, Dec 2026): read-only live board. Never shows confidential tasks or ones kept off the TV,
 * and the numbers only count what it shows. Refreshes every 30 seconds; long lists turn pages every 15 seconds,
 * urgent tasks stay on every page. Fills the screen, keeps the screen awake and hides the mouse when it's still.
 */
export function TaskTv() {
  const [data, setData] = useState(null)
  const [problem, setProblem] = useState('')
  const [now, setNow] = useState(() => new Date())
  const [tick, setTick] = useState(0)
  const [isFull, setIsFull] = useState(() => Boolean(document.fullscreenElement))
  const [idle, setIdle] = useState(false)
  const [perPage, setPerPage] = useState(6)
  const tasksPanel = useRef(null)
  const { user, logout } = useAuth()
  // The office TV login can open nothing else: it gets Sign out instead of Exit (signing out goes to the login page).
  const tvOnly = Array.isArray(user?.pages) && user.pages.length === 1 && user.pages[0] === 'tasks:tv'

  useEffect(() => {
    let live = true
    const load = () =>
      api('/api/tasks/tv/')
        .then(readJson)
        .then((res) => {
          if (!live) return
          setData(res)
          setProblem('')
        })
        .catch((err) => live && setProblem(err.message || 'Could not load the tasks.'))
    load()
    const refresh = setInterval(load, REFRESH_MS)
    const second = setInterval(() => setNow(new Date()), 1000)
    const page = setInterval(() => setTick((t) => t + 1), PAGE_MS)
    return () => {
      live = false
      clearInterval(refresh)
      clearInterval(second)
      clearInterval(page)
    }
  }, [])

  // Full screen hides the buttons (Esc leaves it).
  useEffect(() => {
    const onFull = () => setIsFull(Boolean(document.fullscreenElement))
    document.addEventListener('fullscreenchange', onFull)
    return () => document.removeEventListener('fullscreenchange', onFull)
  }, [])

  // How many rows fit: measured whenever the tasks panel changes size (window, full screen, the top row growing).
  useEffect(() => {
    const panel = tasksPanel.current
    if (!panel) return undefined
    const measure = () => setPerPage(rowsThatFit(panel))
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', measure)
      const first = setTimeout(measure, 0)
      return () => {
        clearTimeout(first)
        window.removeEventListener('resize', measure)
      }
    }
    const observer = new ResizeObserver(measure)
    observer.observe(panel)
    return () => observer.disconnect()
  }, [])

  // The mouse pointer and the buttons disappear after a few seconds without movement.
  useEffect(() => {
    let timer = setTimeout(() => setIdle(true), IDLE_MS)
    const wake = () => {
      setIdle(false)
      clearTimeout(timer)
      timer = setTimeout(() => setIdle(true), IDLE_MS)
    }
    window.addEventListener('mousemove', wake)
    window.addEventListener('pointerdown', wake)
    window.addEventListener('keydown', wake)
    return () => {
      clearTimeout(timer)
      window.removeEventListener('mousemove', wake)
      window.removeEventListener('pointerdown', wake)
      window.removeEventListener('keydown', wake)
    }
  }, [])

  // Keep the TV from going to sleep while the board is open (browsers drop the lock when the tab is hidden).
  useEffect(() => {
    let lock = null
    let live = true
    const grab = async () => {
      try {
        if (document.visibilityState !== 'visible' || !navigator.wakeLock) return
        const got = await navigator.wakeLock.request('screen')
        if (live) lock = got
        else got.release().catch(() => {}) // the board closed while asking
      } catch {
        // Not supported or not allowed: the TV's own sleep setting applies.
      }
    }
    grab()
    const onVisible = () => document.visibilityState === 'visible' && grab()
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      live = false
      document.removeEventListener('visibilitychange', onVisible)
      lock?.release?.()?.catch?.(() => {})
    }
  }, [])

  const tasks = data?.tasks || []
  const open = tasks.filter((t) => t.status !== 'completed')
  // Urgent tasks stay on every page while they leave room for others; with more than that, everything pages.
  const urgent = open.filter((t) => t.flag === 'urgent')
  const pinned = urgent.length <= perPage - 2 ? urgent : []
  const rest = pinned.length ? open.filter((t) => t.flag !== 'urgent') : open
  const room = perPage - pinned.length
  const pages = Math.max(1, Math.ceil(rest.length / room))
  const page = tick % pages
  const shown = [...pinned, ...rest.slice(page * room, page * room + room)]
  const done = tasks.filter((t) => t.status === 'completed').slice(0, DONE_SHOWN)
  const c = data?.counters
  const depts = data?.departments_progress || []

  return (
    <div className={`tv-board${idle ? ' idle' : ''}`}>
      <header className="tv-board-head">
        <div>
          <p className="tv-brand">CLEAN ON THE GO</p>
          <h1>Live Operations Board</h1>
        </div>
        <div className="tv-board-right">
          <p className="tv-when">
            {now.toLocaleDateString('en-CA', { weekday: 'short', month: 'short', day: 'numeric' }).toUpperCase()} &nbsp;|&nbsp;{' '}
            {now.toLocaleTimeString('en-CA', { hour: 'numeric', minute: '2-digit' })}
          </p>
          <p className={`tv-live${problem ? ' off' : ''}`}>{problem ? 'RECONNECTING…' : '● LIVE'}</p>
          {isFull || idle ? null : (
            <div className="tv-board-tools">
              <button type="button" onClick={fullscreen}>
                Full screen
              </button>
              {tvOnly ? (
                <button type="button" onClick={logout}>
                  Sign out
                </button>
              ) : (
                <Link to="/master/manager">Exit</Link>
              )}
            </div>
          )}
        </div>
      </header>

      {c ? (
        <div className="tv-top">
          <div className="tv-stat">
            <span>Completed</span>
            <b className="tv-good">{c.completed}</b>
            <small>{c.target ? `of ${c.target} daily goal` : 'no goal set'}</small>
          </div>
          <div className="tv-stat">
            <span>Outstanding</span>
            <b>{c.outstanding}</b>
            <small>left today</small>
          </div>
          <div className="tv-stat">
            <span>Urgent</span>
            <b className={c.urgent ? 'tv-bad' : ''}>{c.urgent}</b>
            <small>{c.urgent ? 'do these first' : 'none'}</small>
          </div>
          <div className="tv-stat">
            <span>Overdue</span>
            <b className={c.overdue ? 'tv-bad' : ''}>{c.overdue}</b>
            <small>{c.overdue ? 'past their deadline' : 'none'}</small>
          </div>
          <div className="tv-stat tv-goal">
            <span>Daily goal</span>
            {c.target ? (
              <>
                <b className="tv-good">{c.percent}%</b>
                <div className="tv-board-bar">
                  <span style={{ width: `${Math.min(c.percent ?? 0, 100)}%` }} />
                </div>
                <small>{c.remaining ? `${c.remaining} to go today` : 'Goal reached!'}</small>
              </>
            ) : (
              <>
                <b className="tv-muted">—</b>
                <small>No daily goal set</small>
              </>
            )}
          </div>
        </div>
      ) : null}

      <div className="tv-main">
        <section className="tv-panel" ref={tasksPanel}>
          <div className="tv-board-section">
            <span>ACTIVE TASKS</span>
            {pages > 1 ? (
              <span className="tv-dots" aria-label={`Page ${page + 1} of ${pages}`}>
                {Array.from({ length: pages }, (_, i) => (
                  <i key={i} className={i === page ? 'on' : ''} />
                ))}
              </span>
            ) : null}
          </div>
          {data && !open.length ? (
            <div className="tv-caught-up">
              <b>✓ All caught up</b>
              <span>{c?.completed ? `${c.completed} ${c.completed === 1 ? 'task' : 'tasks'} completed today` : 'Nothing on the board right now'}</span>
            </div>
          ) : (
            <ul className="tv-board-list">
              {shown.map((t) => (
                <TvRow key={t.id} task={t} today={data?.today} />
              ))}
            </ul>
          )}
        </section>

        <aside className="tv-side">
          <section className="tv-panel">
            <div className="tv-board-section">
              <span>DEPARTMENTS</span>
            </div>
            {depts.length ? (
              <div className={`tv-depts${depts.length > 5 ? ' two' : ''}`}>
                {depts.map((d) => (
                  <div key={d.id}>
                    <div className="tv-dept-head">
                      <span>{d.name}</span>
                      <b>
                        {d.completed}
                        {d.target ? ` / ${d.target}` : ''}
                      </b>
                    </div>
                    <div className="tv-board-bar thin">
                      <span style={{ width: `${Math.min(d.percent ?? (d.completed ? 100 : 0), 100)}%` }} />
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="tv-quiet">Department goals show here once they're set.</p>
            )}
          </section>
          <section className="tv-panel tv-done-panel">
            <div className="tv-board-section done">
              <span>COMPLETED TODAY</span>
            </div>
            {done.length ? (
              <ul className="tv-done-list">
                {done.map((t) => (
                  <li key={t.id}>
                    <span className="tv-tick">✓</span>
                    <span className="tv-done-title">{t.title}</span>
                    <span className="tv-done-time">{timeOf(t.completed_at)}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="tv-quiet">Nothing completed yet today.</p>
            )}
          </section>
        </aside>
      </div>

      <footer className="tv-board-foot">
        <b>{c && c.target && !c.remaining ? 'Daily goal reached. Amazing work, team!' : 'Great work, team! Keep the momentum going.'}</b>
        {data ? <span>Updated {timeOf(data.now)}</span> : null}
      </footer>
    </div>
  )
}

function TvRow({ task, today }) {
  const when = task.due_date === today ? clock(task.due_time) || 'Today' : task.due_date ? dueText(task, today) : '—'
  return (
    <li className={`tv-board-row flag-${task.flag}`}>
      <span className="tv-board-title">{task.title}</span>
      <span className="tv-board-dim">{task.department.name}</span>
      <span className="tv-board-dim">{task.assignee?.name || '—'}</span>
      <span className="tv-board-time">{when}</span>
      <span className={`tv-board-flag flag-${task.flag}`}>{FLAG_LABEL[task.flag]}</span>
    </li>
  )
}
