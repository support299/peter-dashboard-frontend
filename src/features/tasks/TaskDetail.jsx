import { useEffect, useState } from 'react'
import { api, readJson } from '../../lib'
import { confirmDialog, toast } from '../../lib/feedback'
import { FLAG_LABEL, REPEAT_LABEL, dayLabel, dueText, isoDay, stamp } from './format'

const STATUS_NAMES = {
  todo: 'To do',
  in_progress: 'In progress',
  blocked: 'Blocked',
  pending_approval: 'Pending approval',
  completed: 'Completed',
  cancelled: 'Cancelled',
}

function historyText(event) {
  const d = event.detail || {}
  switch (event.kind) {
    case 'created':
      return d.repeat ? `Created (${(REPEAT_LABEL[d.repeat] || `repeats ${d.repeat}`).toLowerCase()})` : 'Created'
    case 'status':
      return `${STATUS_NAMES[d.before] || d.before} → ${STATUS_NAMES[d.after] || d.after}${d.reason ? `: ${d.reason}` : ''}${d.note ? `: ${d.note}` : ''}`
    case 'deadline':
      return `Deadline: ${d.before} → ${d.after}`
    case 'assigned':
      return `Assigned: ${d.before || 'nobody'} → ${d.after || 'nobody'}`
    case 'edited':
      return `Edited: ${(d.fields || []).join(', ').replaceAll('_', ' ')}`
    case 'approve':
      return `Approved${d.note ? `: ${d.note}` : ''}`
    case 'reject':
      return `Sent back${d.note ? `: ${d.note}` : ''}`
    case 'stop_repeating':
      return 'Stopped repeating'
    case 'series_updated':
      return 'Future repeats updated'
    default:
      return event.kind
  }
}

/** One task: details, history and what the person may do with it. */
export function TaskDetail({ id, today, onClose, onChanged, onEdit }) {
  const [task, setTask] = useState(null)
  const [problem, setProblem] = useState('')
  const [busy, setBusy] = useState(false)
  const [mode, setMode] = useState('') // '' | 'block' | 'reject'
  const [reason, setReason] = useState('')
  const [followUp, setFollowUp] = useState(() => isoDay(new Date(Date.now() + 86400000)))

  useEffect(() => {
    let live = true
    api(`/api/tasks/tasks/${id}/`)
      .then(readJson)
      .then((res) => live && setTask(res.task))
      .catch((err) => live && setProblem(err.message || 'Could not load the task.'))
    return () => {
      live = false
    }
  }, [id])

  const run = async (action, extra = {}, message = '') => {
    setBusy(true)
    setProblem('')
    try {
      const res = await readJson(await api(`/api/tasks/tasks/${id}/action/`, { method: 'POST', body: JSON.stringify({ action, ...extra }) }))
      setTask(res.task)
      setMode('')
      setReason('')
      if (message) toast(message)
      onChanged()
    } catch (err) {
      setProblem(err.message || 'Could not update the task.')
    } finally {
      setBusy(false)
    }
  }

  const cancelTask = async () => {
    if (!(await confirmDialog({ title: 'Cancel this task?', message: 'It leaves the list and never counts as completed. You can reopen it later.', confirmLabel: 'Cancel task', cancelLabel: 'Keep it', danger: true }))) return
    run('cancel', {}, 'Task cancelled.')
  }

  const stopRepeating = async () => {
    if (!(await confirmDialog({ title: 'Stop repeating?', message: 'No new copies will be made. Tasks already on the list stay.', confirmLabel: 'Stop repeating', cancelLabel: 'Keep repeating', danger: true }))) return
    run('stop_repeating', {}, 'This task no longer repeats.')
  }

  const open = task && ['todo', 'in_progress', 'blocked'].includes(task.status)
  return (
    <div className="drill-backdrop nested" role="presentation" onClick={busy ? undefined : onClose}>
      <section className="tb-modal tb-detail" role="dialog" aria-modal="true" aria-label={task?.title || 'Task'} onClick={(e) => e.stopPropagation()}>
        <header className="tb-modal-head">
          <div>
            {task ? <span className={`tb-badge flag-${task.flag}`}>{FLAG_LABEL[task.flag]}</span> : null}
            <h3 className={task?.status === 'completed' ? 'tb-done' : ''}>{task?.title || 'Loading…'}</h3>
          </div>
          <button type="button" className="ghost tiny" onClick={onClose} disabled={busy} aria-label="Close">
            ✕
          </button>
        </header>
        {task ? (
          <>
            <dl className="tb-facts">
              <dt>Status</dt>
              <dd>{task.status_label}</dd>
              <dt>Department</dt>
              <dd>{task.department.name}</dd>
              <dt>Assigned to</dt>
              <dd>{task.assignee?.name || '—'}</dd>
              <dt>Due</dt>
              <dd>{dueText(task, today)}</dd>
              <dt>Priority</dt>
              <dd style={{ textTransform: 'capitalize' }}>{task.priority}</dd>
              {task.repeat ? (
                <>
                  <dt>Repeat</dt>
                  <dd>
                    {REPEAT_LABEL[task.repeat]}
                    {task.series_active ? '' : ' (stopped)'}
                  </dd>
                </>
              ) : null}
              <dt>Flags</dt>
              <dd>
                {[task.confidential && 'Confidential', task.show_on_tv && !task.confidential && 'On TV', task.needs_approval && 'Needs approval'].filter(Boolean).join(' · ') || '—'}
              </dd>
              {task.completed_at ? (
                <>
                  <dt>Completed</dt>
                  <dd>
                    {stamp(task.completed_at)}
                    {task.completed_by ? ` by ${task.completed_by.name}` : ''}
                    {task.approved_by && task.needs_approval ? ` · approved by ${task.approved_by.name}` : ''}
                  </dd>
                </>
              ) : null}
              {task.status === 'pending_approval' ? (
                <>
                  <dt>Waiting since</dt>
                  <dd>
                    {stamp(task.submitted_at)}
                    {task.completed_by ? ` (done by ${task.completed_by.name})` : ''}
                  </dd>
                </>
              ) : null}
              {task.status === 'blocked' ? (
                <>
                  <dt>Blocked</dt>
                  <dd>
                    {task.blocked_reason} · follow up {dayLabel(task.follow_up_date, today).toLowerCase()}
                  </dd>
                </>
              ) : null}
            </dl>
            {task.instructions ? <p className="tb-instructions">{task.instructions}</p> : null}

            {mode === 'block' ? (
              <form
                className="tb-inline"
                onSubmit={(e) => {
                  e.preventDefault()
                  run('block', { reason, follow_up_date: followUp }, 'Task marked as blocked.')
                }}
              >
                <label className="tb-field">
                  Why is it blocked? *
                  <input value={reason} onChange={(e) => setReason(e.target.value)} required autoFocus maxLength={1000} disabled={busy} />
                </label>
                <label className="tb-field">
                  Follow up on *
                  <input type="date" value={followUp} onChange={(e) => setFollowUp(e.target.value)} required disabled={busy} />
                </label>
                <button type="submit" className="primary tiny" disabled={busy || !reason.trim()}>
                  Mark blocked
                </button>
                <button type="button" className="ghost tiny" onClick={() => setMode('')} disabled={busy}>
                  Back
                </button>
              </form>
            ) : mode === 'reject' ? (
              <form
                className="tb-inline"
                onSubmit={(e) => {
                  e.preventDefault()
                  run('reject', { note: reason }, 'Sent back to the person assigned.')
                }}
              >
                <label className="tb-field">
                  What's missing? (optional)
                  <input value={reason} onChange={(e) => setReason(e.target.value)} autoFocus maxLength={1000} disabled={busy} />
                </label>
                <button type="submit" className="primary tiny" disabled={busy}>
                  Send back
                </button>
                <button type="button" className="ghost tiny" onClick={() => setMode('')} disabled={busy}>
                  Back
                </button>
              </form>
            ) : (
              <div className="tb-actions">
                {task.status === 'pending_approval' && task.can_approve ? (
                  <>
                    <button type="button" className="primary tiny" disabled={busy} onClick={() => run('approve', {}, 'Task approved.')}>
                      Approve
                    </button>
                    <button type="button" className="ghost tiny" disabled={busy} onClick={() => setMode('reject')}>
                      Send back
                    </button>
                  </>
                ) : null}
                {task.can_act && open ? (
                  <button type="button" className="primary tiny" disabled={busy} onClick={() => run('complete', {}, task.needs_approval && !task.can_approve ? 'Sent for approval.' : 'Task completed.')}>
                    {task.needs_approval && !task.can_approve ? 'Mark done (send for approval)' : 'Mark done'}
                  </button>
                ) : null}
                {task.can_act && ['todo', 'blocked'].includes(task.status) ? (
                  <button type="button" className="ghost tiny" disabled={busy} onClick={() => run('start', {}, task.status === 'blocked' ? 'Unblocked.' : 'Started.')}>
                    {task.status === 'blocked' ? 'Unblock' : 'Start'}
                  </button>
                ) : null}
                {task.can_act && ['todo', 'in_progress'].includes(task.status) ? (
                  <button type="button" className="ghost tiny" disabled={busy} onClick={() => setMode('block')}>
                    Blocked…
                  </button>
                ) : null}
                {task.can_act && (task.status === 'completed' || task.status === 'pending_approval' || (task.status === 'cancelled' && task.can_edit)) ? (
                  <button type="button" className="ghost tiny" disabled={busy} onClick={() => run('reopen', {}, 'Task reopened.')}>
                    Reopen
                  </button>
                ) : null}
                {task.can_edit && task.status !== 'cancelled' ? (
                  <button type="button" className="ghost tiny" disabled={busy} onClick={() => onEdit(task)}>
                    Edit
                  </button>
                ) : null}
                {task.can_edit && open ? (
                  <button type="button" className="ghost tiny" disabled={busy} onClick={cancelTask}>
                    Cancel task
                  </button>
                ) : null}
                {task.can_edit && task.series_active ? (
                  <button type="button" className="ghost tiny" disabled={busy} onClick={stopRepeating}>
                    Stop repeating
                  </button>
                ) : null}
              </div>
            )}
            {problem ? <p className="bad-text tb-problem">{problem}</p> : null}

            <h4 className="tb-subhead">History</h4>
            <ul className="tb-history">
              {(task.history || []).map((event, index) => (
                <li key={index}>
                  <span className="muted">{stamp(event.at)}</span> {historyText(event)}
                  {event.user ? <span className="muted"> · {event.user.name}</span> : null}
                </li>
              ))}
            </ul>
          </>
        ) : problem ? (
          <p className="bad-text">{problem}</p>
        ) : null}
      </section>
    </div>
  )
}
