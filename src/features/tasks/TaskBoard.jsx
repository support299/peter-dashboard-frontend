import { useCallback, useEffect, useState } from 'react'
import { api, queryString, readJson } from '../../lib'
import { toast } from '../../lib/feedback'
import { TaskDetail } from './TaskDetail'
import { TaskForm } from './TaskForm'
import { TaskSettings } from './TaskSettings'
import { FLAG_LABEL, REPEAT_LABEL, dueText } from './format'
import './tasks.css'

const REFRESH_MS = 60 * 1000
const STATUS_FILTERS = [
  { key: 'open', label: 'To do + done' },
  { key: 'urgent', label: 'Urgent' },
  { key: 'overdue', label: 'Overdue' },
  { key: 'todo', label: 'To do' },
  { key: 'in_progress', label: 'In progress' },
  { key: 'blocked', label: 'Blocked' },
  { key: 'pending_approval', label: 'Pending approval' },
  { key: 'completed', label: 'Completed' },
  { key: 'cancelled', label: 'Cancelled' },
  { key: 'all', label: 'Everything' },
]
const SCOPES = [
  { key: 'today', label: 'Today' },
  { key: 'week', label: 'This week' },
  { key: 'all', label: 'All dates' },
]

/**
 * Task Management & Daily Priorities (Peter, Dec 2026): the bottom of the Manager Overview.
 * The list comes sorted from the server (urgent, overdue, due soon, high, due today, upcoming, then completed).
 */
export function TaskBoard() {
  const [filters, setFilters] = useState({ scope: 'today', department: '', assignee: '', status: 'open' })
  const [data, setData] = useState(null)
  const [problem, setProblem] = useState('')
  const [form, setForm] = useState(null) // null | { task } (task null = new)
  const [detailId, setDetailId] = useState(null)
  const [settings, setSettings] = useState(false)
  const [busyId, setBusyId] = useState(null)

  const fetchBoard = useCallback(() => api(`/api/tasks/board/${queryString(filters)}`).then(readJson), [filters])

  // After a change made here (create, tick, edit): reload right away.
  const load = useCallback(async () => {
    try {
      setData(await fetchBoard())
      setProblem('')
    } catch (err) {
      setProblem(err.message || 'Could not load the tasks.')
    }
  }, [fetchBoard])

  useEffect(() => {
    let live = true
    const run = () =>
      fetchBoard()
        .then((res) => {
          if (!live) return
          setData(res)
          setProblem('')
        })
        .catch((err) => live && setProblem(err.message || 'Could not load the tasks.'))
    run()
    const timer = setInterval(run, REFRESH_MS) // live: counters and list follow what others do
    return () => {
      live = false
      clearInterval(timer)
    }
  }, [fetchBoard])

  const set = (name, value) => setFilters((f) => ({ ...f, [name]: value }))

  const toggle = async (task) => {
    const action = task.status === 'completed' ? 'reopen' : 'complete'
    setBusyId(task.id)
    try {
      await readJson(await api(`/api/tasks/tasks/${task.id}/action/`, { method: 'POST', body: JSON.stringify({ action }) }))
      if (action === 'complete' && task.needs_approval && !task.can_approve) toast('Sent for approval.')
      await load()
    } catch (err) {
      toast(err.message || 'Could not update the task.', { type: 'error' })
    } finally {
      setBusyId(null)
    }
  }

  const me = data?.me || {}
  const c = data?.counters
  const tasks = data?.tasks || []
  const active = tasks.filter((t) => !['completed', 'cancelled'].includes(t.status)).length
  const done = tasks.length - active
  const periodWord = c?.period === 'week' ? 'weekly' : 'daily'

  return (
    <section id="tasks" className="master-panel tb-panel">
      <header className="master-panel-head">
        <div>
          <h3>Task Management &amp; Daily Priorities</h3>
          <p className="muted">Urgent tasks first, then overdue and time-sensitive ones. Completed tasks move to the bottom. Click a task to update it.</p>
        </div>
        <div className="tb-head-actions">
          <a className="ghost tiny tb-link" href="/tasks/tv" target="_blank" rel="noopener noreferrer" title="Open the full-screen board for the office TV">
            Open TV display ↗
          </a>
          {me.is_admin ? (
            <button type="button" className="ghost tiny" onClick={() => setSettings(true)}>
              Settings
            </button>
          ) : null}
          {me.can_manage ? (
            <button type="button" className="primary" onClick={() => setForm({ task: null })} disabled={!data}>
              + New task
            </button>
          ) : null}
        </div>
      </header>

      {problem && !data ? <p className="bad-text">{problem}</p> : null}
      {c ? (
        <>
          <div className="tb-counters">
            <button type="button" className={`tb-counter${filters.status === 'completed' ? ' active' : ''}`} onClick={() => set('status', 'completed')}>
              <span>Completed / target</span>
              <b className="good-text">
                {c.completed} / {c.target ?? 'N/A'}
              </b>
            </button>
            <button type="button" className={`tb-counter${filters.status === 'open' ? ' active' : ''}`} onClick={() => set('status', 'open')}>
              <span>Outstanding</span>
              <b>{c.outstanding}</b>
            </button>
            <button type="button" className={`tb-counter${filters.status === 'urgent' ? ' active' : ''}`} onClick={() => set('status', 'urgent')}>
              <span>Urgent</span>
              <b className={c.urgent ? 'bad-text' : ''}>{c.urgent}</b>
            </button>
            <button type="button" className={`tb-counter${filters.status === 'overdue' ? ' active' : ''}`} onClick={() => set('status', 'overdue')}>
              <span>Overdue</span>
              <b className={c.overdue ? 'bad-text' : ''}>{c.overdue}</b>
            </button>
          </div>
          <div className="tb-progress">
            <div className="tb-bar" role="progressbar" aria-valuenow={c.percent ?? 0} aria-valuemin={0} aria-valuemax={100}>
              <span style={{ width: `${Math.min(c.percent ?? 0, 100)}%` }} />
            </div>
            <div className="tb-progress-text">
              {c.target ? (
                <>
                  <b className="good-text">
                    {c.percent}% of {periodWord} target
                  </b>
                  <span className="muted">{c.remaining ? `${c.remaining} remaining` : 'Target reached 🎉'}</span>
                </>
              ) : (
                <span className="muted">
                  {filters.assignee ? 'Targets are per department: pick “All people” to see progress.' : `No ${periodWord} target set${me.is_admin ? ' (add one in Settings)' : ''}.`}
                </span>
              )}
            </div>
          </div>
        </>
      ) : null}

      <div className="tb-filters">
        <select value={filters.department} onChange={(e) => set('department', e.target.value)} aria-label="Department">
          <option value="">All departments</option>
          {(data?.options?.departments || []).map((d) => (
            <option key={d.id} value={d.id}>
              {d.name}
            </option>
          ))}
        </select>
        <select value={filters.assignee} onChange={(e) => set('assignee', e.target.value)} aria-label="Assigned to">
          <option value="">All people</option>
          {(data?.options?.people || []).map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
        <select value={filters.status} onChange={(e) => set('status', e.target.value)} aria-label="Status">
          {STATUS_FILTERS.map((s) => (
            <option key={s.key} value={s.key}>
              {s.label}
            </option>
          ))}
        </select>
        <div className="tb-segment" role="group" aria-label="Dates">
          {SCOPES.map((s) => (
            <button key={s.key} type="button" className={filters.scope === s.key ? 'active' : ''} onClick={() => set('scope', s.key)}>
              {s.label}
            </button>
          ))}
        </div>
      </div>

      <ul className="tb-list">
        {tasks.map((task) => {
          const finished = task.status === 'completed'
          const canTick = task.can_act && !['cancelled', 'pending_approval'].includes(task.status)
          return (
            <li key={task.id} className={`tb-row flag-${task.flag}${finished ? ' done' : ''}${task.status === 'cancelled' ? ' cancelled' : ''}`}>
              <input
                type="checkbox"
                checked={finished}
                disabled={!canTick || busyId === task.id}
                onChange={() => toggle(task)}
                title={task.status === 'pending_approval' ? 'Waiting for approval' : finished ? 'Reopen' : 'Mark done'}
                aria-label={finished ? `Reopen ${task.title}` : `Mark ${task.title} done`}
              />
              <button type="button" className="tb-row-main" onClick={() => setDetailId(task.id)}>
                <span className="tb-title">
                  {task.title}
                  {task.confidential ? <small title="Confidential"> 🔒</small> : null}
                  {task.repeat ? <small className="muted" title={REPEAT_LABEL[task.repeat]}> ↻</small> : null}
                </span>
                <span className="tb-dept">{task.department.name}</span>
                <span className="tb-who">{task.assignee?.name || '—'}</span>
                <span className="tb-due">{dueText(task, data?.today)}</span>
                <span className="tb-tags">
                  {['blocked', 'pending_approval', 'in_progress'].includes(task.status) ? <em className="tb-status">{task.status_label}</em> : null}
                  <span className={`tb-badge flag-${task.flag}`}>{FLAG_LABEL[task.flag]}</span>
                </span>
              </button>
            </li>
          )
        })}
      </ul>
      {data && !tasks.length ? <p className="muted tb-empty">No tasks here. {me.can_manage ? 'Click “+ New task” to add one.' : ''}</p> : null}
      {data ? (
        <p className="muted tb-foot">
          Showing {active} active and {done} {filters.status === 'cancelled' ? 'cancelled' : 'completed'} {tasks.length === 1 ? 'task' : 'tasks'}. Updates every minute.
          {problem ? <span className="bad-text"> Last update failed: {problem}</span> : null}
        </p>
      ) : null}

      {form ? (
        <TaskForm
          task={form.task}
          options={data.options}
          today={data.today}
          onClose={() => setForm(null)}
          onSaved={() => {
            setForm(null)
            load()
          }}
        />
      ) : null}
      {detailId && !form ? (
        <TaskDetail
          id={detailId}
          today={data?.today}
          onClose={() => setDetailId(null)}
          onChanged={load}
          onEdit={(task) => {
            setDetailId(null)
            setForm({ task })
          }}
        />
      ) : null}
      {settings ? (
        <TaskSettings
          onClose={() => setSettings(false)}
          onSaved={() => {
            setSettings(false)
            load()
          }}
        />
      ) : null}
    </section>
  )
}
