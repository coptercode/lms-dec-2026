import { useState } from 'react'
import { api } from './services/api'

type Row = Record<string, unknown>

function getRows(value: unknown): Row[] {
  if (Array.isArray(value)) {
    return value.filter(
      item => item !== null && typeof item === 'object'
    ) as Row[]
  }

  if (value && typeof value === 'object') {
    const obj = value as Row

    for (const key of [
      'data', 'rows', 'items', 'children',
      'results', 'records', 'enrolments'
    ]) {
      if (obj[key] !== undefined) {
        const rows = getRows(obj[key])
        if (rows.length) return rows
      }
    }
  }

  return []
}

const modules = [
  { title: 'Learning Progress', path: 'learning-progress', icon: '📚' },
  { title: 'Exam Results', path: 'results', icon: '🏆' },
  { title: 'Attendance', path: 'attendance', icon: '📅' },
  { title: 'Assignments', path: 'assignments', icon: '📝' }
]

export default function ParentPortal() {
  const [children, setChildren] = useState<Row[]>([])
  const [selected, setSelected] = useState('')
  const [records, setRecords] = useState<Row[]>([])
  const [active, setActive] = useState('')
  const [busy, setBusy] = useState(false)
  const [loaded, setLoaded] = useState(false)
  const [message, setMessage] = useState('')

  async function loadChildren() {
    setBusy(true)
    setMessage('')
    setRecords([])
    setActive('')

    try {
      const response = await api.get('/student-school/children')
      const rows = getRows(response.data)

      setChildren(rows)
      setSelected(String(rows[0]?.enrolment_id ?? rows[0]?.enrolmentId ?? ''))
      setLoaded(true)
    } catch {
      setMessage('Unable to load linked children.')
    } finally {
      setBusy(false)
    }
  }

  async function loadModule(path: string, title: string) {
    if (!selected) {
      setMessage('Please select a child with an active enrolment.')
      return
    }

    setBusy(true)
    setMessage('')
    setActive(title)
    setRecords([])

    try {
      const response = await api.get(
        `/student-school/${path}`,
        { params: { enrolmentId: selected } }
      )

      setRecords(getRows(response.data))
    } catch {
      setMessage('Unable to load records. Check access permissions.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="faculty-page">

      <div className="faculty-banner parent-banner">
        <h2>Parent Learning Portal</h2>
        <p>Stay connected with your child's academic journey.</p>
      </div>

      <section className="faculty-card">
        <h3>My Children</h3>

        <button
          className="faculty-button"
          disabled={busy}
          onClick={loadChildren}
        >
          {busy ? 'Loading...' : 'Load My Children'}
        </button>

        {loaded && children.length === 0 && (
          <p>No verified children linked to your account.</p>
        )}

        {children.length > 0 && (
          <label className="faculty-field parent-selector">
            Select Child

            <select
              disabled={busy}
              value={selected}
              onChange={e => {
                setSelected(e.target.value)
                setRecords([])
                setActive('')
                setMessage('')
              }}
            >
              {children.map((child, index) => (
                <option
                  key={index}
                  value={String(child.enrolment_id ?? child.enrolmentId ?? '')}
                >
                  {String(
                    child.student_name ??
                    child.full_name ??
                    child.first_name ??
                    `Child ${index + 1}`
                  )}
                </option>
              ))}
            </select>
          </label>
        )}
      </section>

      <div className="parent-module-grid">
        {modules.map(module => (
          <button
            className={
              'parent-module ' +
              (active === module.title ? 'parent-active' : '')
            }
            key={module.path}
            disabled={busy || !selected}
            onClick={() => loadModule(module.path, module.title)}
          >
            <span>{module.icon}</span>
            <strong>{module.title}</strong>
          </button>
        ))}
      </div>

      {message && (
        <p className="faculty-error">{message}</p>
      )}

      {active && (
        <section className="faculty-card">
          <h3>{active}</h3>

          {busy ? (
            <p>Loading records...</p>
          ) : records.length === 0 ? (
            <p>No records available.</p>
          ) : (
            <div className="faculty-grid">
              {records.map((record, index) => (
                <article className="parent-record" key={index}>
                  {Object.entries(record)
                    .filter(([key]) =>
                      !/(_id$|Id$|password|token|secret|hash|storage_path)/i.test(key)
                    )
                    .map(([key, value]) => (
                      <div className="parent-detail" key={key}>
                        <span>{key.replace(/_/g, ' ')}</span>
                        <strong>
                          {value === null
                            ? '-'
                            : typeof value === 'object'
                              ? JSON.stringify(value)
                              : String(value)}
                        </strong>
                      </div>
                    ))}
                </article>
              ))}
            </div>
          )}
        </section>
      )}

    </div>
  )
}
