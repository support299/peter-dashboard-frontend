import { useEffect, useState } from 'react'
import { api, number, queryString, readJson } from '../../lib'
import { toast } from '../../lib/feedback'
import { STATUS_LABELS } from './constants'
import { formatValue, monthName, shortDate } from './format'
import { useFetch, usePeriod } from './periodState'
import { PlanEditor } from './PlanEditor'
import { ReasonEditor } from './ReasonEditor'
import { SkeletonTable } from '../../components/Skeleton'

function Cell({ column, row }) {
  const value = row[column.key]
  if (column.kind === 'date') return shortDate(value)
  if (column.kind === 'month') return monthName(value)
  if (column.kind === 'status') return <span className={`status-pill s-${value}`}>{STATUS_LABELS[value] || value}</span>
  if (['currency', 'percent', 'count'].includes(column.kind)) return value == null ? '—' : formatValue(column.kind, value)
  if (column.kind === 'link') {
    return value ? (
      <a className="ghost tiny" href={value} target="_blank" rel="noreferrer">
        {row[`${column.key}_label`] || 'Open ↗'}
      </a>
    ) : null
  }
  return value || '—'
}

// The lists with an Ignore button, and their logs with Undo.
const IGNORE_MODES = ['recurring_quote', 'recurring_quote_log', 'attention', 'attention_log']

/**
 * Needs-attention lists: Ignore (with a required reason) takes an item off its list; the log's Undo puts it back.
 * "recurring_quote" ignores a client (until a new first/deep clean); "attention" ignores one visit, booking or complaint.
 */
function IgnoreAction({ row, mode, list, params, onSaved }) {
  const [open, setOpen] = useState(false)
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')
  const base = mode.startsWith('recurring_quote') ? 'recurring-quote' : 'attention'
  const isLog = mode.endsWith('_log')

  async function send(path, body, message) {
    setBusy(true)
    setProblem('')
    try {
      await readJson(await api(`/api/insights/manager/${base}/${path}${queryString({ division: params.division })}`, { method: 'POST', body: JSON.stringify(body) }))
      toast(message)
      setOpen(false)
      onSaved()
    } catch (err) {
      setProblem(err.message || 'Could not save.')
    } finally {
      setBusy(false)
    }
  }

  if (isLog) {
    const back = base === 'recurring-quote' ? `${row.client || 'Client'} is back on the list if they still need a quote.` : `${row.client || 'It'} is back on the list if it still needs attention.`
    return row.can_undo ? (
      <>
        <button type="button" className="ghost tiny" disabled={busy} onClick={() => send(`ignore/${row.id}/undo/`, {}, back)}>
          {busy ? 'Undoing…' : 'Undo'}
        </button>
        {problem ? <small className="bad-text"> {problem}</small> : null}
      </>
    ) : null
  }
  if (!open) {
    return (
      <button type="button" className="ghost tiny" onClick={() => setOpen(true)}>
        Ignore
      </button>
    )
  }
  return (
    <form
      className="rq-ignore"
      onSubmit={(e) => {
        e.preventDefault()
        if (!reason.trim()) {
          setProblem('Please write a reason before ignoring.')
          return
        }
        const body = base === 'recurring-quote' ? { visit_id: row.id, reason } : { list, key: row.ignore_key, reason }
        send('ignore/', body, `${row.client || 'Item'} taken off the list. It's in the log if you need to undo it.`)
      }}
    >
      <input autoFocus value={reason} maxLength={500} required onChange={(e) => setReason(e.target.value)} placeholder="Reason (required)" aria-label="Reason (required)" />
      <button type="submit" className="primary tiny" disabled={busy || !reason.trim()}>
        {busy ? 'Saving…' : 'Ignore'}
      </button>
      <button type="button" className="ghost tiny" disabled={busy} onClick={() => setOpen(false)}>
        Cancel
      </button>
      {problem ? <small className="bad-text">{problem}</small> : null}
    </form>
  )
}

export function DrillModal({ request: asked, onClose, onChanged }) {
  const { params } = usePeriod()
  const [editing, setEditing] = useState(null)
  const [version, setVersion] = useState(0)
  // A list can link to a related one (e.g. "Needs recurring quote" ↔ its log), opened in the same window.
  const [related, setRelated] = useState(null)
  const request = related?.from === asked ? related : asked // a new list from the page starts fresh
  const url = `/api/insights/drill/${queryString({ ...params, metric: request.metric, category: request.category, of: request.of })}`
  const { data: fetched, error, loading } = useFetch(url, version)
  // Keep showing rows while a saved edit refreshes the list; hide them only when the list itself changes.
  const data = fetched && (!loading || fetched.metric === request.metric) ? fetched : null

  useEffect(() => {
    const onKey = (event) => event.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  function changed() {
    setVersion((v) => v + 1)
    onChanged?.()
  }

  const columns = data?.columns || []
  return (
    <div className="drill-backdrop" role="presentation" onClick={onClose}>
      <section className="drill-panel" role="dialog" aria-modal="true" aria-label={data?.title || request.title} onClick={(e) => e.stopPropagation()}>
        <header className="drill-head">
          <div>
            <p className="hero-kicker">{data?.kicker || data?.period?.label || 'Details'}</p>
            <h3>{data?.title || request.title}</h3>
            {data ? (
              <p className="muted">
                {data.total_rows > data.rows.length
                  ? `Showing ${number(data.rows.length)} of ${number(data.total_rows)}`
                  : `${number(data.total_rows)} record${data.total_rows === 1 ? '' : 's'}`}
                {data.total != null ? ` · Total ${formatValue('currency', data.total)}` : ''}
              </p>
            ) : null}
          </div>
          <div className="drill-head-actions">
            {data?.related ? (
              <button type="button" className="ghost" onClick={() => setRelated(data.related.metric === asked.metric ? null : { ...data.related, from: asked })}>
                {data.related.label}
              </button>
            ) : null}
            <button type="button" className="ghost" onClick={onClose}>
              Close
            </button>
          </div>
        </header>
        {error ? <div className="notice">{error}</div> : null}
        {!data && !error ? <SkeletonTable rows={6} columns={6} /> : null}
        {data?.note ? <p className="muted">{data.note}</p> : null}
        {data && data.rows.length === 0 && !data.note ? <p className="muted drill-loading">Nothing in this period.</p> : null}
        {data && data.rows.length ? (
          <div className="drill-table-wrap">
            <table className="drill-table">
              <thead>
                <tr>
                  {columns.map((column) => (
                    <th key={column.key} className={`k-${column.kind}`}>
                      {column.label}
                    </th>
                  ))}
                  {data.editable ? <th aria-label="Actions" /> : null}
                </tr>
              </thead>
              <tbody>
                {data.rows.map((row, index) => (
                  <tr key={`${row.id ?? row.client_id ?? 'row'}-${row.month ?? ''}-${index}`}>
                    {columns.map((column) =>
                      data.editable === 'cancellations' && column.key === 'reason_label' ? (
                        <td key={column.key} colSpan={2}>
                          <ReasonEditor record={row} onSaved={changed} />
                        </td>
                      ) : data.editable === 'cancellations' && column.key === 'reason_notes' ? null : (
                        <td key={column.key} className={`k-${column.kind}`}>
                          {column.key === 'client' && row.link ? (
                            <a href={row.link} target="_blank" rel="noreferrer">
                              <Cell column={column} row={row} />
                            </a>
                          ) : (
                            <Cell column={column} row={row} />
                          )}
                        </td>
                      ),
                    )}
                    {data.editable === 'plans' ? (
                      <td>
                        <button type="button" className="ghost tiny" onClick={() => setEditing(row)}>
                          Edit
                        </button>
                      </td>
                    ) : IGNORE_MODES.includes(data.editable) ? (
                      <td>
                        <IgnoreAction key={`${request.metric}-${request.category || ''}-${row.id}`} row={row} mode={data.editable} list={data.ignore_list} params={params} onSaved={changed} />
                      </td>
                    ) : data.editable ? (
                      <td />
                    ) : null}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </section>
      {editing ? (
        <PlanEditor
          plan={editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null)
            changed()
          }}
        />
      ) : null}
    </div>
  )
}
