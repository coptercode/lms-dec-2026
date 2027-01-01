import { useEffect, useState } from 'react'
import { isAxiosError } from 'axios'
import { api } from './services/api'
import './StudentAssignments.css'

type Assignment = {
  enrolment_id: string
  assignment_id: string
  assignment_title: string
  instructions: string | null
  assignment_type: string
  total_marks: number | string
  due_date: string | null
  allow_late_submission: boolean
  submission_status: string | null
  submitted_at: string | null
  obtained_marks: number | string | null
  feedback: string | null
}

function formatDate(value: string | null) {
  if (!value) return 'Not specified'

  const date = new Date(value)

  if (Number.isNaN(date.getTime())) return value

  return date.toLocaleString('en-IN', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Asia/Kolkata'
  })
}

function getError(error: unknown) {
  if (isAxiosError(error)) {
    const status = error.response?.data?.data?.status

    const messages: Record<string, string> = {
      DEADLINE_EXCEEDED: 'The submission deadline has passed.',
      ALREADY_SUBMITTED: 'This assignment is already submitted.',
      FORBIDDEN: 'You do not have permission to submit.',
      NOT_FOUND: 'Assignment not found.',
      INVALID_INPUT: 'Please check your answer.'
    }

    if (status && messages[status]) return messages[status]

    if (error.response?.status === 401) {
      return 'Session expired. Please login again.'
    }

    return error.response?.data?.message
      || 'Request failed. Please refresh and check again.'
  }

  return 'An unexpected error occurred.'
}

export default function StudentAssignments() {
  const [assignments, setAssignments] = useState<Assignment[]>([])
  const [answers, setAnswers] = useState<Record<string, string>>({})
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [reload, setReload] = useState(0)

  useEffect(() => {
    const controller = new AbortController()

    api.get('/student-school/assignments', {
      signal: controller.signal
    })
      .then(response => {
        if (!controller.signal.aborted) {
          setAssignments(response.data.data ?? [])
        }
      })
      .catch(error => {
        if (!controller.signal.aborted) {
          setError(getError(error))
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false)
        }
      })

    return () => controller.abort()
  }, [reload])

  function refresh() {
    setLoading(true)
    setError('')
    setReload(value => value + 1)
  }

  async function submit(assignment: Assignment) {
    const key = assignment.enrolment_id + assignment.assignment_id
    const answer = (answers[key] ?? '').trim()

    if (!answer || busy) return

    if (answer.length > 20000) {
      setError('Answer must not exceed 20,000 characters.')
      return
    }

    if (!window.confirm(
      'Submit this assignment? You cannot submit it again.'
    )) return

    setBusy(key)
    setError('')
    setSuccess('')

    try {
      const response = await api.post(
        '/student-school/assignments/submit',
        {
          enrolmentId: assignment.enrolment_id,
          assignmentId: assignment.assignment_id,
          submissionText: answer
        }
      )

      if (response.data.success !== true) {
        setError('Submission could not be confirmed. Refresh to check.')
        return
      }

      setSuccess('Assignment submitted successfully!')

      setAssignments(previous => previous.map(item =>
        item.enrolment_id === assignment.enrolment_id &&
        item.assignment_id === assignment.assignment_id
          ? {
              ...item,
              submission_status: response.data.data.status
            }
          : item
      ))

      setAnswers(previous => ({
        ...previous,
        [key]: ''
      }))

      refresh()
    } catch (error) {
      setError(getError(error))
    } finally {
      setBusy('')
    }
  }

  const pending = assignments.filter(
    item => !item.submission_status
  ).length

  const graded = assignments.filter(
    item => item.submission_status === 'GRADED'
  ).length

  return (
    <div className="sa-page">

      <div className="sa-banner">
        <div>
          <h1>My Assignments</h1>
          <p>Complete your work and track your academic performance.</p>
        </div>

        <button
          onClick={refresh}
          disabled={loading || Boolean(busy)}
        >
          Refresh
        </button>
      </div>

      <div className="sa-stats">
        <div>
          <span>Total Assignments</span>
          <strong>{assignments.length}</strong>
        </div>

        <div>
          <span>Not Submitted</span>
          <strong>{pending}</strong>
        </div>

        <div>
          <span>Submitted</span>
          <strong>{assignments.length - pending}</strong>
        </div>

        <div>
          <span>Graded</span>
          <strong>{graded}</strong>
        </div>
      </div>

      {error && (
        <div className="sa-error" role="alert">
          {error}
        </div>
      )}

      {success && (
        <div className="sa-success" role="status">
          {success}
        </div>
      )}

      {loading && <p>Loading assignments...</p>}

      {!loading && !error && assignments.length === 0 && (
        <div className="sa-card">
          <h3>No assignments available</h3>
          <p>Your teacher's assignments will appear here.</p>
        </div>
      )}

      {!loading && assignments.map(assignment => {
        const key = assignment.enrolment_id + assignment.assignment_id
        const answer = answers[key] ?? ''

        const expired = Boolean(
          assignment.due_date &&
          new Date(assignment.due_date).getTime() < Date.now()
        )

        const submitted = Boolean(assignment.submission_status)

        const canSubmit = !submitted &&
          (!expired || assignment.allow_late_submission)

        const status = assignment.submission_status ||
          (expired ? 'OVERDUE' : 'PENDING')

        return (
          <article className="sa-card" key={key}>

            <div className="sa-card-header">
              <div>
                <small>{assignment.assignment_type}</small>
                <h2>{assignment.assignment_title}</h2>
              </div>

              <span className={
                'sa-badge sa-' + status.toLowerCase()
              }>
                {status.replaceAll('_', ' ')}
              </span>
            </div>

            <div className="sa-details">
              <div>
                <span>Total Marks</span>
                <strong>{assignment.total_marks}</strong>
              </div>

              <div>
                <span>Due Date (IST)</span>
                <strong>{formatDate(assignment.due_date)}</strong>
              </div>

              <div>
                <span>Late Submission</span>
                <strong>
                  {assignment.allow_late_submission
                    ? 'Allowed' : 'Not Allowed'}
                </strong>
              </div>
            </div>

            <div className="sa-instructions">
              <h3>Instructions</h3>
              <p>
                {assignment.instructions || 'No instructions provided.'}
              </p>
            </div>

            {canSubmit && (
              <div className="sa-answer">

                <label htmlFor={'answer-' + key}>
                  Write Your Answer
                </label>

                <textarea
                  id={'answer-' + key}
                  value={answer}
                  maxLength={20000}
                  disabled={Boolean(busy)}
                  placeholder="Enter your assignment answer here..."
                  onChange={event => setAnswers(previous => ({
                    ...previous,
                    [key]: event.target.value
                  }))}
                />

                <div className="sa-submit-row">
                  <small>{answer.length} / 20,000 characters</small>

                  <button
                    disabled={!answer.trim() || Boolean(busy)}
                    onClick={() => submit(assignment)}
                  >
                    {busy === key
                      ? 'Submitting...'
                      : 'Submit Assignment'}
                  </button>
                </div>

              </div>
            )}

            {!submitted && !canSubmit && (
              <div className="sa-error">
                Submission deadline has passed.
              </div>
            )}

            {submitted && (
              <div className="sa-result">
                <h3>Submission Details</h3>

                <p>
                  Status: <strong>{status}</strong>
                </p>

                <p>
                  Submitted: {formatDate(assignment.submitted_at)}
                </p>

                {status === 'GRADED' ? (
                  <>
                    <div className="sa-marks">
                      {assignment.obtained_marks ?? '-'}
                      {' / '}
                      {assignment.total_marks}
                    </div>

                    <h3>Teacher Feedback</h3>
                    <p>{assignment.feedback || 'No feedback provided.'}</p>
                  </>
                ) : (
                  <p>Waiting for teacher evaluation.</p>
                )}
              </div>
            )}

          </article>
        )
      })}

    </div>
  )
}
