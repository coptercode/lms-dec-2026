import { useEffect, useState } from 'react'
import { isAxiosError } from 'axios'
import { api } from './services/api'
import './StudentAssignments.css'

type Submission = {
  assignment_id: string
  assignment_title: string
  assignment_type: string
  total_marks: string | number
  submission_id: string
  submission_status: string
  submission_text: string | null
  submitted_at: string | null
  first_name: string
  last_name: string | null
  obtained_marks: string | number | null
  feedback: string | null
}

function errorMessage(error: unknown) {
  if (isAxiosError(error)) {
    return String(
      error.response?.data?.data?.status ??
      error.response?.data?.message ??
      error.message
    )
  }

  return 'Operation failed.'
}

export default function TeacherGrading() {
  const [rows, setRows] = useState<Submission[]>([])
  const [selected, setSelected] = useState<Submission | null>(null)
  const [marks, setMarks] = useState('')
  const [feedback, setFeedback] = useState('')
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [reload, setReload] = useState(0)
  const [filter, setFilter] = useState('ALL')

  useEffect(() => {
    const controller = new AbortController()

    api.get('/faculty-school/assignments/submissions', {
      signal: controller.signal
    })
      .then(response => {
        if (!controller.signal.aborted) {
          setRows(response.data.data ?? [])
        }
      })
      .catch(error => {
        if (!controller.signal.aborted) {
          setError(errorMessage(error))
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })

    return () => controller.abort()
  }, [reload])

  function refresh() {
    setLoading(true)
    setError('')
    setReload(value => value + 1)
  }

  function selectSubmission(row: Submission) {
    setSelected(row)
    setMarks('')
    setFeedback('')
    setError('')
    setSuccess('')
  }

  async function publishGrade() {
    if (!selected || busy) return

    const value = Number(marks)

    if (
      marks.trim() === '' ||
      !Number.isFinite(value) ||
      value < 0 ||
      value > Number(selected.total_marks)
    ) {
      setError('Enter valid marks within the assignment total.')
      return
    }

    if (!window.confirm('Publish this grade to the student?')) {
      return
    }

    setBusy(true)
    setError('')
    setSuccess('')

    try {
      const response = await api.post(
        '/faculty-school/assignments/grade',
        {
          submissionId: selected.submission_id,
          marks: value,
          feedback: feedback.trim()
        }
      )

      if (response.data.success !== true) {
        setError('Grade could not be confirmed.')
        return
      }

      setSuccess('Grade published successfully!')
      setSelected(null)
      setMarks('')
      setFeedback('')
      refresh()
    } catch (error) {
      setError(errorMessage(error))
    } finally {
      setBusy(false)
    }
  }

  const graded = rows.filter(
    row => row.submission_status === 'GRADED'
  ).length

  const visible = rows.filter(row =>
    filter === 'ALL' ||
    (filter === 'GRADED'
      ? row.submission_status === 'GRADED'
      : row.submission_status !== 'GRADED')
  )

  return (
    <section className="sa-page">

      <div className="sa-banner">
        <div>
          <h1>Assignment Evaluation</h1>
          <p>Review student answers and publish grades.</p>
        </div>

        <button onClick={refresh} disabled={loading || busy}>
          Refresh Submissions
        </button>
      </div>

      <div className="sa-stats">
        <div>
          <span>Total Submissions</span>
          <strong>{rows.length}</strong>
        </div>

        <div>
          <span>Pending Evaluation</span>
          <strong>{rows.length - graded}</strong>
        </div>

        <div>
          <span>Graded</span>
          <strong>{graded}</strong>
        </div>
      </div>

      {error && <div className="sa-error" role="alert">{error}</div>}

      {success && (
        <div className="sa-success" role="status">{success}</div>
      )}

      <div className="sa-card">
        <label className="faculty-field">
          Filter Submissions

          <select
            value={filter}
            onChange={event => setFilter(event.target.value)}
          >
            <option value="ALL">All Submissions</option>
            <option value="PENDING">Pending Evaluation</option>
            <option value="GRADED">Graded</option>
          </select>
        </label>
      </div>

      {selected && (
        <article className="sa-card">

          <div className="sa-card-header">
            <div>
              <small>STUDENT ANSWER</small>
              <h2>{selected.assignment_title}</h2>
              <p>{selected.first_name} {selected.last_name}</p>
            </div>

            <button
              disabled={busy}
              onClick={() => setSelected(null)}
            >
              Close
            </button>
          </div>

          <div className="sa-instructions">
            <h3>Submitted Answer</h3>

            <p style={{
              background: '#f8fafc',
              padding: 20,
              borderRadius: 12
            }}>
              {selected.submission_text || 'Answer text unavailable.'}
            </p>
          </div>

          <label className="faculty-field">
            Awarded Marks (Maximum {selected.total_marks})

            <input
              type="number"
              min="0"
              max={Number(selected.total_marks)}
              step="any"
              value={marks}
              disabled={busy}
              onChange={event => setMarks(event.target.value)}
            />
          </label>

          <div className="sa-answer">
            <label htmlFor="teacher-feedback">
              Teacher Feedback
            </label>

            <textarea
              id="teacher-feedback"
              value={feedback}
              maxLength={5000}
              disabled={busy}
              placeholder="Write constructive feedback..."
              onChange={event => setFeedback(event.target.value)}
            />
          </div>

          <div className="sa-submit-row">
            <small>{feedback.length} / 5,000 characters</small>

            <button
              disabled={busy || marks.trim() === ''}
              onClick={publishGrade}
            >
              {busy ? 'Publishing...' : 'Publish Grade'}
            </button>
          </div>

        </article>
      )}

      {loading ? <p>Loading submissions...</p> :
        visible.length === 0 ? (
          <div className="sa-card">
            No matching submissions available.
          </div>
        ) : visible.map(row => (
          <article className="sa-card" key={row.submission_id}>

            <div className="sa-card-header">
              <div>
                <small>{row.assignment_type}</small>
                <h2>{row.assignment_title}</h2>
                <p>Student: {row.first_name} {row.last_name}</p>
              </div>

              <span className={
                'sa-badge sa-' + row.submission_status.toLowerCase()
              }>
                {row.submission_status.replaceAll('_', ' ')}
              </span>
            </div>

            <div className="sa-details">
              <div>
                <span>Total Marks</span>
                <strong>{row.total_marks}</strong>
              </div>

              <div>
                <span>Obtained Marks</span>
                <strong>{row.obtained_marks ?? 'Pending'}</strong>
              </div>
            </div>

            {row.submission_status === 'GRADED' ? (
              <div className="sa-result">
                <h3>Teacher Feedback</h3>
                <p>{row.feedback || 'No feedback provided.'}</p>
              </div>
            ) : (
              <div className="sa-submit-row">
                <button
                  disabled={busy}
                  onClick={() => selectSubmission(row)}
                >
                  Review & Grade
                </button>
              </div>
            )}

          </article>
        ))
      }

    </section>
  )
}
