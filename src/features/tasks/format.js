/** Shared labels and date helpers for the task board (Manager Overview section and TV). */

export const FLAG_LABEL = {
  urgent: 'Urgent',
  overdue: 'Overdue',
  due_soon: 'Due soon',
  high: 'High',
  due_today: 'Due today',
  normal: 'Normal',
  low: 'Low',
  done: 'Done',
  cancelled: 'Cancelled',
}

export const REPEAT_LABEL = { daily: 'Repeats every weekday', weekly: 'Repeats weekly', monthly: 'Repeats monthly' }

/** "2026-12-21" -> a local Date at midnight (no time-zone shift). */
export function parseDay(iso) {
  if (!iso) return null
  const [y, m, d] = String(iso).slice(0, 10).split('-').map(Number)
  return new Date(y, m - 1, d)
}

export function isoDay(date) {
  const pad = (n) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

/** "14:00" -> "2:00 PM". */
export function clock(hhmm) {
  if (!hhmm) return ''
  const [h, m] = hhmm.split(':').map(Number)
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`
}

export function dayLabel(iso, todayIso) {
  const day = parseDay(iso)
  if (!day) return ''
  const today = parseDay(todayIso) || new Date()
  const diff = Math.round((day - today) / 86400000)
  if (diff === 0) return 'Today'
  if (diff === 1) return 'Tomorrow'
  if (diff === -1) return 'Yesterday'
  return day.toLocaleDateString('en-CA', { weekday: 'short', month: 'short', day: 'numeric' })
}

/** "Today 2:00 PM", "Fri, Dec 25", "No date". */
export function dueText(task, todayIso) {
  if (!task.due_date) return 'No date'
  const day = dayLabel(task.due_date, todayIso)
  return task.due_time ? `${day} ${clock(task.due_time)}` : day
}

export function stamp(value) {
  if (!value) return ''
  const date = new Date(value)
  return date.toLocaleString('en-CA', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
}
