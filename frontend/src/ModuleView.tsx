import StudentAssignments from './StudentAssignments'
import TreasureHunt from './TreasureHunt'
import AssessmentPlayer from './AssessmentPlayer'
import VideoPlayer from './VideoPlayer'
import { useEffect, useState } from 'react'
import { api } from './services/api'

const modules: Record<string, { title: string; path: string }[]> = {
  'My Learning': [
    { title: 'My Enrolments', path: '/learning/enrolments' },
    { title: 'Chapters', path: '/learning/chapters' },
    { title: 'Learning Progress', path: '/learning/progress' },
    { title: 'Available Videos', path: '/video/available' }
  ],
  'Assessments': [
    { title: 'Available Assessments', path: '/assessment/available' },
    { title: 'My Attempts', path: '/assessment/attempts' },
    { title: 'My Results', path: '/assessment/results' },
    { title: 'Chapter Access', path: '/assessment/chapter-access' }
  ],
  'Treasure Hunt': [
    { title: 'Available Adventures', path: '/gamification/games' }
  ],
  'Revision': [
    { title: 'Topic Summaries', path: '/revision/summaries' },
    { title: 'Unit Summaries', path: '/revision/unit-summaries' },
    { title: 'Recommended Revision', path: '/revision/recommended' },
    { title: 'Previous Year Questions', path: '/revision/previous-year/questions' },
    { title: 'Repeated Questions', path: '/revision/previous-year/repeated' }
  ],
  'Assignments': [
    { title: 'My Assignments', path: '/student-school/assignments' }
  ],
  'Attendance': [
    { title: 'Attendance Summary', path: '/student-school/attendance/summary' },
    { title: 'Attendance Records', path: '/student-school/attendance' }
  ],
  'Notifications': [
    { title: 'My Notifications', path: '/communication/notifications' }
  ],
  'My Children': [
    { title: 'Linked Children', path: '/student-school/children' }
  ],
  'Results': [
    { title: 'Academic Results', path: '/student-school/results' }
  ],
  'Users': [
    { title: 'Registered Users', path: '/admin/users' }
  ],
  'Billing': [
    { title: 'Subscriptions', path: '/communication/billing/subscriptions' },
    { title: 'Invoices', path: '/communication/billing/invoices' }
  ],
  'Evaluations': [
    { title: 'Pending Evaluations', path: '/faculty/pending-evaluations' }
  ],
  'AI Content': [
    { title: 'Source Documents', path: '/ai/documents' },
    { title: 'Generation Jobs', path: '/ai/jobs' }
  ]
}

type Row = Record<string, unknown>

function extractRows(value: unknown): Row[] {
  if (Array.isArray(value)) {
    return value.filter(
      (item): item is Row =>
        item !== null && typeof item === 'object'
    )
  }

  if (value && typeof value === 'object') {
    const object = value as Row

    for (const key of ['data', 'rows', 'items', 'results', 'records']) {
      if (object[key] !== undefined) {
        return extractRows(object[key])
      }
    }

    return Object.keys(object).length ? [object] : []
  }

  return []
}

function formatLabel(value: string) {
  return value.replaceAll('_', ' ').replace(
    /\b\w/g, char => char.toUpperCase()
  )
}

function formatValue(value: unknown): string {
  if (value === null || value === undefined) return '-'
  if (typeof value === 'boolean') return value ? 'Yes' : 'No'
  if (typeof value === 'object') return JSON.stringify(value)
  return String(value)
}

function DataPanel({ title, path }: { title: string; path: string }) {
  const [rows, setRows] = useState<Row[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [reload, setReload] = useState(0)
  const [exam, setExam] = useState<{
    assessmentId: string
    enrolmentId: string
  } | null>(null)
  const [videoEnrolmentId, setVideoEnrolmentId] = useState('')
  const [selectedVideo, setSelectedVideo] = useState('')

  useEffect(() => {
    const controller = new AbortController()

    api.get(path, { signal: controller.signal })
      .then(response => {
        if (!controller.signal.aborted) {
          setRows(extractRows(response.data))
        }
      })
      .catch(error => {
        if (controller.signal.aborted) return

        const status = error.response?.status

        setError(
          status === 401 ? 'Session expired. Please login again.' :
          status === 403 ? 'Access denied for this account.' :
          'Unable to load data. Check backend connection.'
        )
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })

    return () => controller.abort()
  }, [path, reload])

  const columns = [...new Set(rows.flatMap(row => Object.keys(row)))]
    .filter(key => !/(^id$|_id$|password|token|secret|checksum|storage_path)/i.test(key))
    .slice(0, 10)

  return (
    <section className="data-panel">
  {exam && (
    <AssessmentPlayer
      key={exam.assessmentId + exam.enrolmentId}
      {...exam}
      onClose={() => setExam(null)}
    />
  )}
  {selectedVideo && (
    <div className="video-panel">
      <button
        className="play-button"
        onClick={() => setSelectedVideo('')}
      >
        Close Video
      </button>
      <VideoPlayer
        key={selectedVideo}
        versionId={selectedVideo}
        enrolmentId={videoEnrolmentId}
      />
    </div>
  )}
      <div className="data-heading">
        <h2>{title}</h2>
        <button onClick={() => {
          setLoading(true)
          setError('')
          setRows([])
          setReload(value => value + 1)
        }}>Refresh</button>
      </div>

      {loading ? <p>Loading records...</p> :
       error ? <div className="error">{error}</div> :
       rows.length === 0 ? (
        <div className="empty-state">
          <h3>No records available</h3>
          <p>Records will appear here when available.</p>
        </div>
      ) : (
        <div className="table-scroll">
          <table className="data-table">
            <thead>
              <tr>
                <th>No.</th>{path === "/assessment/available" && <th>Action</th>}{path === "/video/available" && <th>Playback</th>}
                {columns.map(column => (
                  <th key={column}>{formatLabel(column)}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, index) => (
                <tr key={index}>
                  <td>{index + 1}</td>
{path === '/assessment/available' && (
  <td>
    <button
      className="play-button"
      disabled={!row.assessment_id || !row.enrolment_id}
      onClick={() => setExam({
        assessmentId: String(row.assessment_id),
        enrolmentId: String(row.enrolment_id)
      })}
    >
      Take Assessment
    </button>
  </td>
)}
{path === '/video/available' && (
  <td>
    <button
      className="play-button"
      disabled={!row.content_version_id || !row.enrolment_id}
      onClick={() => {
        setVideoEnrolmentId(String(row.enrolment_id))
        setSelectedVideo(String(row.content_version_id))
      }}
    >
      Play Video
    </button>
  </td>
)}
                  {columns.map(column => (
                    <td key={column}>
  <span className={
    row[column] === 'UNLOCKED' ? 'status-unlocked' :
    row[column] === 'LOCKED' ? 'status-locked' :
    row[column] === 'COMPLETED' ? 'status-unlocked' : ''
  }>
    {formatValue(row[column])}
  </span>
</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}

export default function ModuleView({ name }: { name: string }) {
  if (name === 'Assignments') {
    return <StudentAssignments />
  }

  if (name === 'Treasure Hunt') {
    return <TreasureHunt />
  }

  const panels = modules[name]

  if (!panels) {
    return (
      <section className="module-panel">
        <h1>{name}</h1>
        <p>Module integration pending.</p>
      </section>
    )
  }

  return (
    <div className="module-view">
      <h1>{name}</h1>
      {panels.map(panel => (
        <DataPanel key={panel.path} {...panel} />
      ))}
    </div>
  )
}





