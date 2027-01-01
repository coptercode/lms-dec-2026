import TeacherGrading from './TeacherGrading'
import { useState } from 'react'
import type { FormEvent } from 'react'
import { api } from './services/api'

type Field = {
  name: string
  label: string
  type?: string
  options?: string[]
}

type Operation = {
  title: string
  path: string
  fields: Field[]
}

const operations: Record<string, Operation[]> = {
  Users: [
    {
      title: 'Create New User',
      path: '/admin/users',
      fields: [
        { name: 'firstName', label: 'First Name' },
        { name: 'lastName', label: 'Last Name' },
        { name: 'email', label: 'Email Address', type: 'email' },
        { name: 'password', label: 'Temporary Password (Minimum 12 Characters)', type: 'password' },
        {
          name: 'role',
          label: 'User Role',
          options: ['STUDENT', 'PARENT', 'TEACHER']
        }
      ]
    }
  ],
  'Student Enrolments': [
    {
      title: 'Enrol Student',
      path: '/admin/enrolments',
      fields: [
        { name: 'studentId', label: 'Student ID' },
        { name: 'sectionId', label: 'Section ID' },
        { name: 'admissionNumber', label: 'Admission Number' }
      ]
    },
    {
      title: 'Link Parent to Student',
      path: '/admin/parent-links',
      fields: [
        { name: 'parentId', label: 'Parent ID' },
        { name: 'studentId', label: 'Student ID' },
        {
          name: 'relationship',
          label: 'Relationship',
          options: ['FATHER', 'MOTHER', 'GUARDIAN', 'OTHER']
        },
        {
          name: 'primaryContact',
          label: 'Primary Contact',
          type: 'boolean',
          options: ['true', 'false']
        }
      ]
    }
  ],
  'Teacher Allocations': [
    {
      title: 'Allocate Teacher to Class',
      path: '/admin/teacher-allocations',
      fields: [
        { name: 'teacherId', label: 'Teacher ID' },
        { name: 'sectionId', label: 'Section ID' },
        { name: 'classSubjectId', label: 'Class Subject ID' }
      ]
    }
  ],
  Assignments: [
    {
      title: 'Create Assignment',
      path: '/faculty-school/assignments/create',
      fields: [
        { name: 'sectionId', label: 'Section ID' },
        { name: 'classSubjectId', label: 'Class Subject ID' },
        { name: 'title', label: 'Assignment Title' },
        { name: 'instructions', label: 'Instructions', type: 'textarea' },
        {
          name: 'type',
          label: 'Assignment Type',
          options: ['HOMEWORK', 'PROJECT', 'PRACTICAL', 'WORKSHEET', 'CASE_STUDY']
        },
        { name: 'totalMarks', label: 'Total Marks', type: 'number' },
        { name: 'dueDate', label: 'Due Date', type: 'datetime-local' }
      ]
    },
    {
      title: 'Grade Assignment',
      path: '/faculty-school/assignments/grade',
      fields: [
        { name: 'submissionId', label: 'Submission ID' },
        { name: 'marks', label: 'Awarded Marks', type: 'number' },
        { name: 'feedback', label: 'Teacher Feedback', type: 'textarea' }
      ]
    }
  ],
  Attendance: [
    {
      title: 'Create Attendance Session',
      path: '/faculty-school/attendance/create',
      fields: [
        { name: 'sectionId', label: 'Section ID' },
        { name: 'classSubjectId', label: 'Class Subject ID' },
        { name: 'date', label: 'Attendance Date', type: 'date' }
      ]
    },
    {
      title: 'Mark Student Attendance',
      path: '/faculty-school/attendance/mark',
      fields: [
        { name: 'sessionId', label: 'Session ID' },
        { name: 'enrolmentId', label: 'Student Enrolment ID' },
        {
          name: 'status',
          label: 'Attendance Status',
          options: ['PRESENT', 'ABSENT', 'LATE', 'HALF_DAY', 'EXCUSED']
        }
      ]
    },
    {
      title: 'Finalize Attendance',
      path: '/faculty-school/attendance/finalize',
      fields: [
        { name: 'sessionId', label: 'Session ID' }
      ]
    }
  ],
  'Chapter Overrides': [
    {
      title: 'Authorized Chapter Unlock',
      path: '/faculty/chapter-override',
      fields: [
        { name: 'enrolmentId', label: 'Student Enrolment ID' },
        { name: 'chapterId', label: 'Chapter ID' },
        { name: 'reason', label: 'Reason for Override', type: 'textarea' }
      ]
    }
  ]
}

function OperationForm({ operation }: { operation: Operation }) {
  const [values, setValues] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [failed, setFailed] = useState(false)
  const [result, setResult] = useState<unknown>(null)

  async function submit(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    setMessage('')
    setResult(null)

    try {
      const body: Record<string, unknown> = {}

      for (const field of operation.fields) {
        const value = values[field.name] ?? field.options?.[0] ?? ''

        body[field.name] = field.type === 'boolean' ? value === 'true' :
          field.type === 'number'
            ? Number(value)
            : field.type === 'datetime-local'
              ? new Date(value).toISOString()
              : value
      }

      const response = await api.post(operation.path, body)
      setFailed(false)
      setMessage('Operation completed successfully.')
      setResult(response.data)
    } catch (error: any) {
      setFailed(true)
      setMessage(
        error.response?.data?.message ??
        error.response?.data?.error?.message ??
        'Operation failed. Check permissions and input values.'
      )
    } finally {
      setBusy(false)
    }
  }

  return (
    <form className="faculty-card" onSubmit={submit}>
      <h3>{operation.title}</h3>

      {operation.fields.map(field => (
        <label className="faculty-field" key={field.name}>
          {field.label}

          {field.options ? (
            <select
              value={values[field.name] ?? field.options[0]}
              onChange={e => setValues({
                ...values,
                [field.name]: e.target.value
              })}
            >
              {field.options.map(option => (
                <option key={option}>{option}</option>
              ))}
            </select>
          ) : field.type === 'textarea' ? (
            <textarea
              required
              rows={4}
              value={values[field.name] ?? ''}
              onChange={e => setValues({
                ...values,
                [field.name]: e.target.value
              })}
            />
          ) : (
            <input
              required
              type={field.type ?? 'text'}
              step={field.type === 'number' ? 'any' : undefined}
              value={values[field.name] ?? ''}
              onChange={e => setValues({
                ...values,
                [field.name]: e.target.value
              })}
            />
          )}
        </label>
      ))}

      <button className="faculty-button" disabled={busy}>
        {busy ? 'Processing...' : 'Submit'}
      </button>

      {message && (
        <p className={failed ? 'faculty-error' : 'faculty-success'}>
          {message}
        </p>
      )}

      {result !== null && (
        <pre className="faculty-result">
          {JSON.stringify(result, null, 2)}
        </pre>
      )}
    </form>
  )
}

function AIStudio() {
  const [file, setFile] = useState<File | null>(null)
  const [topicId, setTopicId] = useState('')
  const [title, setTitle] = useState('')
  const [language, setLanguage] = useState('en')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [jobs, setJobs] = useState<unknown>(null)

  async function upload(event: FormEvent) {
    event.preventDefault()

    if (!file) return

    if (file.size > 10 * 1024 * 1024) {
      setMessage('Maximum file size is 10 MB.')
      return
    }

    setBusy(true)

    try {
      const form = new FormData()
      form.append('file', file)
      form.append('topicId', topicId)
      form.append('title', title)
      form.append('language', language)

      const response = await api.post('/ai/documents/upload', form)

      setMessage(
        'Document uploaded.\n' +
        JSON.stringify(response.data, null, 2)
      )
    } catch (error: any) {
      setMessage(
        error.response?.data?.message ??
        'Document upload failed.'
      )
    } finally {
      setBusy(false)
    }
  }

  async function loadJobs() {
    setBusy(true)

    try {
      const response = await api.get('/ai/jobs')
      setJobs(response.data)
    } catch {
      setMessage('Unable to load generation jobs.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="faculty-page">

      <div className="faculty-banner">
        <h2>AI Learning Studio</h2>
        <p>Convert educational documents into narrated learning videos.</p>
      </div>

      <div className="faculty-grid">

        <form className="faculty-card" onSubmit={upload}>
          <h3>Upload Source Document</h3>

          <label className="faculty-field">
            Document Title
            <input required value={title}
              onChange={e => setTitle(e.target.value)} />
          </label>

          <label className="faculty-field">
            Topic ID
            <input required value={topicId}
              onChange={e => setTopicId(e.target.value)} />
          </label>

          <label className="faculty-field">
            Language
            <select value={language}
              onChange={e => setLanguage(e.target.value)}>
              <option value="en">English</option>
              <option value="ta">Tamil</option>
            </select>
          </label>

          <label className="faculty-field">
            PDF / Word / PowerPoint
            <input required type="file"
              accept=".pdf,.docx,.pptx"
              onChange={e => setFile(e.target.files?.[0] ?? null)} />
          </label>

          <button className="faculty-button" disabled={busy}>
            {busy ? 'Processing...' : 'Upload Document'}
          </button>

          {message && (
            <pre className="faculty-result">{message}</pre>
          )}
        </form>

        <OperationForm operation={{
          title: 'Generate AI Video',
          path: '/ai/videos/generate',
          fields: [
            { name: 'documentId', label: 'Source Document ID' },
            { name: 'lessonId', label: 'Target Lesson ID' },
            { name: 'title', label: 'Video Title' },
            { name: 'language', label: 'Language', options: ['en', 'ta'] },
            { name: 'durationSeconds', label: 'Duration in Seconds (30-600)', type: 'number' }
          ]
        }} />

        <section className="faculty-card">
          <h3>Video Generation Jobs</h3>

          <button className="faculty-button"
            disabled={busy} onClick={loadJobs}>
            Refresh Jobs
          </button>

          {jobs !== null && (
            <pre className="faculty-result">
              {JSON.stringify(jobs, null, 2)}
            </pre>
          )}
        </section>

      </div>
    </div>
  )
}

export default function FacultyWorkspace({ name }: { name: string }) {
  if (name === 'Assignments') {
    return (
      <div className="faculty-page">
        <OperationForm operation={operations.Assignments[0]} />
        <TeacherGrading />
      </div>
    )
  }

  if (name === 'AI Content') return <AIStudio />

  return (
    <div className="faculty-page">
      <div className="faculty-banner">
        <h2>{name}</h2>
        <p>Faculty academic management workspace</p>
      </div>

      <div className="faculty-grid">
        {(operations[name] ?? []).filter(operation => operation.path !== '/faculty-school/assignments/grade').map(operation => (
          <OperationForm key={operation.title} operation={operation} />
        ))}
      </div>
    </div>
  )
}




