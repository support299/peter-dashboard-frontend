import { useEffect, useState } from 'react'
import { api, readJson } from '../../lib'
import { toast } from '../../lib/feedback'

/** Owner and admins: department targets, who creates/assigns and who approves, and the "due soon" window. */
export function TaskSettings({ onClose, onSaved }) {
  const [data, setData] = useState(null)
  const [problem, setProblem] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let live = true
    api('/api/tasks/settings/')
      .then(readJson)
      .then((res) => live && setData(normalise(res)))
      .catch((err) => live && setProblem(err.message || 'Could not load the settings.'))
    return () => {
      live = false
    }
  }, [])

  const setDept = (id, field, value) => setData((d) => ({ ...d, departments: d.departments.map((x) => (x.id === id ? { ...x, [field]: value } : x)) }))
  const setPerson = (id, field, value) => setData((d) => ({ ...d, people: d.people.map((x) => (x.id === id ? { ...x, [field]: value } : x)) }))

  const save = async (event) => {
    event.preventDefault()
    setBusy(true)
    setProblem('')
    try {
      const res = await readJson(
        await api('/api/tasks/settings/', {
          method: 'PUT',
          body: JSON.stringify({
            departments: data.departments.map(({ id, daily_target, weekly_target }) => ({ id, daily_target, weekly_target })),
            people: data.people.map(({ id, can_manage, can_approve }) => ({ id, can_manage, can_approve })),
            due_soon_minutes: data.due_soon_hours === '' ? '' : Math.round(Number(data.due_soon_hours) * 60),
          }),
        }),
      )
      setData(normalise(res))
      toast('Task settings saved.')
      onSaved()
    } catch (err) {
      setProblem(err.message || 'Could not save the settings.')
    } finally {
      setBusy(false)
    }
  }

  const total = (field) => {
    const values = (data?.departments || []).map((d) => d[field]).filter((v) => v !== '' && v != null)
    return values.length ? values.reduce((sum, v) => sum + Number(v), 0) : '—'
  }

  return (
    <div className="drill-backdrop nested" role="presentation" onClick={busy ? undefined : onClose}>
      <form className="tb-modal tb-settings" role="dialog" aria-modal="true" aria-label="Task settings" onClick={(e) => e.stopPropagation()} onSubmit={save}>
        <header className="tb-modal-head">
          <h3>Task settings</h3>
          <button type="button" className="ghost tiny" onClick={onClose} disabled={busy} aria-label="Close">
            ✕
          </button>
        </header>
        {!data ? (
          problem ? <p className="bad-text">{problem}</p> : <p className="muted">Loading…</p>
        ) : (
          <>
            <h4 className="tb-subhead">Completion targets per department</h4>
            <p className="muted">Tasks to complete. Leave empty for no target. The company target is the total of the departments.</p>
            <table className="tb-table">
              <thead>
                <tr>
                  <th>Department</th>
                  <th>Per day</th>
                  <th>Per week</th>
                </tr>
              </thead>
              <tbody>
                {data.departments.map((d) => (
                  <tr key={d.id}>
                    <td>{d.name}</td>
                    <td>
                      <input type="number" min="0" step="1" value={d.daily_target} placeholder="—" onChange={(e) => setDept(d.id, 'daily_target', e.target.value)} disabled={busy} />
                    </td>
                    <td>
                      <input type="number" min="0" step="1" value={d.weekly_target} placeholder="—" onChange={(e) => setDept(d.id, 'weekly_target', e.target.value)} disabled={busy} />
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <th>Company total</th>
                  <th>{total('daily_target')}</th>
                  <th>{total('weekly_target')}</th>
                </tr>
              </tfoot>
            </table>

            <h4 className="tb-subhead">People</h4>
            <p className="muted">
              Everyone can update and complete their own tasks. Admins can always create and assign. Until someone is given “Can approve”, admins approve.{' '}
              <b>Once anyone is ticked, only the people ticked approve: tick yourself too if you want to keep approving.</b>
            </p>
            <table className="tb-table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Can create &amp; assign</th>
                  <th>Can approve</th>
                </tr>
              </thead>
              <tbody>
                {data.people.map((p) => (
                  <tr key={p.id}>
                    <td>
                      {p.name}
                      {p.is_admin ? <small className="muted"> · admin</small> : null}
                      <br />
                      <small className="muted">{p.email}</small>
                    </td>
                    <td>
                      <input type="checkbox" checked={p.can_manage} disabled={busy || p.is_admin} onChange={(e) => setPerson(p.id, 'can_manage', e.target.checked)} />
                    </td>
                    <td>
                      <input type="checkbox" checked={p.can_approve} disabled={busy} onChange={(e) => setPerson(p.id, 'can_approve', e.target.checked)} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            <label className="tb-field tb-narrow">
              “Due soon” window (hours)
              <input type="number" min="0" max="24" step="0.5" value={data.due_soon_hours} onChange={(e) => setData((d) => ({ ...d, due_soon_hours: e.target.value }))} disabled={busy} />
              <small className="muted">Tasks due within this time sort right after the overdue ones.</small>
            </label>
            {problem ? <p className="bad-text tb-problem">{problem}</p> : null}
            <button type="submit" className="primary tb-submit" disabled={busy}>
              {busy ? 'Saving…' : 'Save settings'}
            </button>
          </>
        )}
      </form>
    </div>
  )
}

function normalise(res) {
  return {
    departments: res.departments.map((d) => ({ ...d, daily_target: d.daily_target ?? '', weekly_target: d.weekly_target ?? '' })),
    people: res.people,
    due_soon_hours: String((res.due_soon_minutes ?? 120) / 60),
  }
}
