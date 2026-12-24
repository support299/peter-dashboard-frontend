import { useState } from 'react'
import { api, readJson } from '../../lib'
import { toast } from '../../lib/feedback'
import { REPEAT_LABEL, isoDay } from './format'

/** Create or edit a task (Peter's design: title, department, assignee, priority, repeat, due date/time, instructions, flags). */
export function TaskForm({ task, options, today, onClose, onSaved }) {
  const editing = Boolean(task)
  const [form, setForm] = useState(() => ({
    title: task?.title || '',
    department: task?.department?.id ? String(task.department.id) : '',
    assignee: task?.assignee?.id ? String(task.assignee.id) : '',
    priority: task?.priority || 'normal',
    repeat: '',
    due_date: task ? task.due_date || '' : today || isoDay(new Date()),
    due_time: task?.due_time || '',
    instructions: task?.instructions || '',
    show_on_tv: task ? Boolean(task.show_on_tv) : true,
    confidential: Boolean(task?.confidential),
    needs_approval: Boolean(task?.needs_approval),
    apply_to_series: false,
  }))
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')
  const set = (name) => (event) => {
    const value = event.target.type === 'checkbox' ? event.target.checked : event.target.value
    setForm((current) => ({ ...current, [name]: value }))
  }

  const save = async (event) => {
    event.preventDefault()
    setBusy(true)
    setProblem('')
    try {
      const body = JSON.stringify(form)
      const res = editing
        ? await readJson(await api(`/api/tasks/tasks/${task.id}/`, { method: 'PATCH', body }))
        : await readJson(await api('/api/tasks/tasks/', { method: 'POST', body }))
      toast(editing ? 'Task updated.' : res.series ? `Repeating task created (${form.repeat}).` : 'Task created.')
      onSaved()
    } catch (err) {
      setProblem(err.message || 'Could not save the task.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="drill-backdrop nested" role="presentation" onClick={busy ? undefined : onClose}>
      <form className="tb-modal" role="dialog" aria-modal="true" aria-label={editing ? 'Edit task' : 'Create task'} onClick={(e) => e.stopPropagation()} onSubmit={save}>
        <header className="tb-modal-head">
          <h3>{editing ? 'Edit task' : 'Create task'}</h3>
          <button type="button" className="ghost tiny" onClick={onClose} disabled={busy} aria-label="Close">
            ✕
          </button>
        </header>
        <label className="tb-field">
          Task title *
          <input value={form.title} onChange={set('title')} maxLength={200} required autoFocus disabled={busy} placeholder="e.g. Follow up with commercial client" />
        </label>
        <div className="tb-grid2">
          <label className="tb-field">
            Department *
            <select value={form.department} onChange={set('department')} required disabled={busy}>
              <option value="">Choose…</option>
              {options.departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </label>
          <label className="tb-field">
            Assigned to *
            <select value={form.assignee} onChange={set('assignee')} required disabled={busy}>
              <option value="">Choose…</option>
              {options.people.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
          <label className="tb-field">
            Priority *
            <select value={form.priority} onChange={set('priority')} required disabled={busy}>
              {options.priorities.map((p) => (
                <option key={p.key} value={p.key}>
                  {p.label}
                </option>
              ))}
            </select>
          </label>
          {editing ? (
            <div className="tb-field">
              Repeat
              <span className="tb-static">{task.repeat ? REPEAT_LABEL[task.repeat] : "Doesn't repeat"}</span>
            </div>
          ) : (
            <label className="tb-field">
              Repeat
              <select value={form.repeat} onChange={set('repeat')} disabled={busy}>
                <option value="">Doesn't repeat</option>
                {options.repeats.map((r) => (
                  <option key={r.key} value={r.key}>
                    {r.label}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label className="tb-field">
            {form.repeat ? 'Starts on' : 'Due date'}
            <input type="date" value={form.due_date} onChange={set('due_date')} disabled={busy} />
          </label>
          <label className="tb-field">
            Due time
            <input type="time" value={form.due_time} onChange={set('due_time')} disabled={busy} />
          </label>
        </div>
        {form.repeat ? (
          <p className="muted tb-hint">
            {form.repeat === 'daily'
              ? 'A new task is made every weekday (Monday to Friday) from the start date.'
              : form.repeat === 'weekly'
                ? 'A new task is made every week, on the same weekday as the start date.'
                : 'A new task is made every month, on the same day as the start date (the last day for shorter months).'}
          </p>
        ) : null}
        <label className="tb-field">
          Instructions (optional)
          <textarea rows={3} value={form.instructions} onChange={set('instructions')} maxLength={5000} disabled={busy} />
        </label>
        <div className="tb-checks">
          <label>
            <input type="checkbox" checked={form.show_on_tv} onChange={set('show_on_tv')} disabled={busy || form.confidential} /> Show on TV
          </label>
          <label>
            <input type="checkbox" checked={form.confidential} onChange={set('confidential')} disabled={busy} /> Confidential task
            <small className="muted"> (never on the TV; only managers, approvers and the person assigned see it)</small>
          </label>
          <label>
            <input type="checkbox" checked={form.needs_approval} onChange={set('needs_approval')} disabled={busy} /> Manager approval required
          </label>
          {editing && task.series_active ? (
            <label>
              <input type="checkbox" checked={form.apply_to_series} onChange={set('apply_to_series')} disabled={busy} /> Also change the future repeats
            </label>
          ) : null}
        </div>
        {problem ? <p className="bad-text tb-problem">{problem}</p> : null}
        <button type="submit" className="primary tb-submit" disabled={busy}>
          {busy ? 'Saving…' : editing ? 'Save changes' : 'Create task'}
        </button>
      </form>
    </div>
  )
}
