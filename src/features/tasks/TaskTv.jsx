import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api, readJson } from '../../lib'
import { FLAG_LABEL, clock, dueText } from './format'
import './tasks.css'

const REFRESH_MS = 30 * 1000
const PAGE_MS = 15 * 1000
const PAGE_SIZE = 7
const DONE_SHOWN = 4

function fullscreen() {
  try {
    if (!document.fullscreenElement) document.documentElement.requestFullscreen?.()?.catch?.(() => {})
  } catch {
    // Some TV browsers have no full-screen support: the page still fills the window.
  }
}

/**
 * The office TV (Peter, Dec 2026): read-only live board. Never shows confidential tasks or ones kept off the TV,
 * and the numbers only count what it shows. Refreshes every 30 seconds; long lists turn pages every 15 seconds,
 * urgent tasks stay on every page.
 */
export function TaskTv() {
  const [data, setData] = useState(null)
  const [problem, setProblem] = useState('')
  const [now, setNow] = useState(() => new Date())
  const [tick, setTick] = useState(0)
  const [isFull, setIsFull] = useState(() => Boolean(document.fullscreenElement))

  // In full screen the Full screen / Exit buttons are hidden (Esc leaves full screen and brings them back).
  useEffect(() => {
    const onChange = () => setIsFull(Boolean(document.fullscreenElement))
    document.addEventListener('fullscreenchange', onChange)
    return () => document.removeEventListener('fullscreenchange', onChange)
  }, [])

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

  const tasks = data?.tasks || []
  const open = tasks.filter((t) => t.status !== 'completed')
  const urgent = open.filter((t) => t.flag === 'urgent')
  const rest = open.filter((t) => t.flag !== 'urgent')
  const room = Math.max(PAGE_SIZE - urgent.length, 2)
  const pages = Math.max(1, Math.ceil(rest.length / room))
  const page = tick % pages
  const shown = [...urgent, ...rest.slice(page * room, page * room + room)]
  const done = tasks.filter((t) => t.status === 'completed').slice(0, DONE_SHOWN)
  const c = data?.counters

  return (
    <div className="tv-board">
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
          {isFull ? null : (
            <div className="tv-board-tools">
              <button type="button" onClick={fullscreen}>
                Full screen
              </button>
              <Link to="/master/manager">Exit</Link>
            </div>
          )}
        </div>
      </header>

      {c ? (
        <>
          <div className="tv-board-counters">
            <div>
              <span>Completed / daily goal</span>
              <b className="tv-good">
                {c.completed} / {c.target ?? '—'}
              </b>
            </div>
            <div>
              <span>Outstanding</span>
              <b>{c.outstanding}</b>
            </div>
            <div>
              <span>Urgent</span>
              <b className={c.urgent ? 'tv-bad' : ''}>{c.urgent}</b>
            </div>
            <div>
              <span>Overdue</span>
              <b className={c.overdue ? 'tv-bad' : ''}>{c.overdue}</b>
            </div>
          </div>
          <div className="tv-board-progress">
            <div className="tv-board-progress-head">
              <b>Daily target progress</b>
              <b className="tv-good">{c.target ? `${c.percent}%  |  ${c.remaining ? `${c.remaining} tasks to go` : 'Target reached!'}` : 'No daily target set'}</b>
            </div>
            <div className="tv-board-bar">
              <span style={{ width: `${Math.min(c.percent ?? 0, 100)}%` }} />
            </div>
          </div>
          {data.departments_progress.length ? (
            <div className="tv-board-depts">
              {data.departments_progress.map((d) => (
                <div key={d.id}>
                  <div className="tv-board-dept-head">
                    <b>{d.name}</b>
                    <b>
                      {d.completed}/{d.target ?? '—'}
                    </b>
                  </div>
                  <div className="tv-board-bar thin">
                    <span style={{ width: `${Math.min(d.percent ?? (d.completed ? 100 : 0), 100)}%` }} />
                  </div>
                </div>
              ))}
            </div>
          ) : null}
        </>
      ) : null}

      <div className="tv-board-section">
        <span>ACTIVE TASKS / ALL DEPARTMENTS</span>
        {pages > 1 ? (
          <span>
            Page {page + 1} of {pages}
          </span>
        ) : null}
      </div>
      <ul className="tv-board-list">
        {shown.map((t) => (
          <TvRow key={t.id} task={t} today={data?.today} />
        ))}
        {data && !open.length ? <li className="tv-board-empty">Nothing left on the board. 🎉</li> : null}
      </ul>
      {done.length ? (
        <>
          <div className="tv-board-section done">
            <span>COMPLETED TODAY</span>
          </div>
          <ul className="tv-board-list">
            {done.map((t) => (
              <TvRow key={t.id} task={t} today={data?.today} />
            ))}
          </ul>
        </>
      ) : null}
      <p className="tv-board-foot">{c && c.target && !c.remaining ? 'Daily target reached. Amazing work, team!' : 'Great work, team! Keep the momentum going.'}</p>
    </div>
  )
}

function TvRow({ task, today }) {
  const finished = task.status === 'completed'
  const when = finished
    ? new Date(task.completed_at).toLocaleTimeString('en-CA', { hour: 'numeric', minute: '2-digit' })
    : task.due_date === today
      ? clock(task.due_time) || 'Today'
      : task.due_date
        ? dueText(task, today)
        : '—'
  return (
    <li className={`tv-board-row flag-${task.flag}${finished ? ' done' : ''}`}>
      <span className="tv-check" aria-hidden="true">
        {finished ? '✓' : ''}
      </span>
      <span className="tv-board-title">{task.title}</span>
      <span className="tv-board-dim">{task.department.name}</span>
      <span className="tv-board-dim">{task.assignee?.name || '—'}</span>
      <span className="tv-board-time">{when}</span>
      <span className={`tv-board-flag flag-${task.flag}`}>{FLAG_LABEL[task.flag]}</span>
    </li>
  )
}
