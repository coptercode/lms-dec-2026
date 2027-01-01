import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { isAxiosError } from 'axios'
import { api } from './services/api'
import './StudentAssignments.css'

type Row = Record<string, string | number | null>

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

function AcademicSelect({
  label,
  path,
  idField,
  titleField,
  parentId,
  value,
  onChange
}: {
  label: string
  path: string
  idField: string
  titleField: string
  parentId?: string
  value: string
  onChange: (value: string) => void
}) {
  const [rows, setRows] = useState<Row[]>([])
  const [error, setError] = useState('')

  useEffect(() => {
    if (parentId === '') return

    const controller = new AbortController()

    async function load() {
      try {
        const all: Row[] = []
        let offset = 0

        while (!controller.signal.aborted) {
          const response = await api.get('/academic/' + path, {
            signal: controller.signal,
            params: {
              ...(parentId ? { parentId } : {}),
              limit: 200,
              offset
            }
          })

          const page: Row[] = response.data.data ?? []

          all.push(...page)

          if (page.length < 200) break

          offset += 200
        }

        if (!controller.signal.aborted) {
          setRows(all)
          setError('')
        }
      } catch (error) {
        if (!controller.signal.aborted) {
          setError(errorMessage(error))
        }
      }
    }

    void load()

    return () => controller.abort()
  }, [path, parentId])

  return (
    <label className="faculty-field">
      {label}

      <select
        value={value}
        disabled={parentId === ''}
        onChange={event => onChange(event.target.value)}
      >
        <option value="">Select {label}</option>

        {parentId !== '' && rows.map(row => (
          <option
            key={String(row[idField])}
            value={String(row[idField])}
          >
            {String(row[titleField])}
          </option>
        ))}
      </select>

      {error && <small className="sa-error">{error}</small>}
    </label>
  )
}

export default function SmartAIStudio() {
  const [syllabus, setSyllabus] = useState('')
  const [unit, setUnit] = useState('')
  const [chapter, setChapter] = useState('')
  const [topic, setTopic] = useState('')
  const [lesson, setLesson] = useState('')

  const [file, setFile] = useState<File | null>(null)
  const [documentTitle, setDocumentTitle] = useState('')
  const [documentId, setDocumentId] = useState('')
  const [videoTitle, setVideoTitle] = useState('')
  const [language, setLanguage] = useState('en')
  const [duration, setDuration] = useState('180')

  const [documents, setDocuments] = useState<Row[]>([])
  const [jobs, setJobs] = useState<Row[]>([])

  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [refreshError, setRefreshError] = useState('')
  const [reload, setReload] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    let timer: ReturnType<typeof setTimeout>

    async function refresh() {
      try {
        const [docs, tasks] = await Promise.all([
          api.get('/ai/documents', {
            signal: controller.signal
          }),
          api.get('/ai/jobs', {
            signal: controller.signal
          })
        ])

        if (!controller.signal.aborted) {
          setDocuments(docs.data.data ?? [])
          setJobs(tasks.data.data ?? [])
          setRefreshError('')
        }
      } catch (error) {
        if (!controller.signal.aborted) {
          setRefreshError(errorMessage(error))
        }
      } finally {
        if (!controller.signal.aborted) {
          timer = setTimeout(refresh, 5000)
        }
      }
    }

    void refresh()

    return () => {
      controller.abort()
      clearTimeout(timer)
    }
  }, [reload])

  async function upload(event: FormEvent) {
    event.preventDefault()

    if (!file || !topic || busy) return

    if (file.size > 10 * 1024 * 1024) {
      setError('Maximum file size is 10 MB.')
      return
    }

    if (!/\.(pdf|docx|pptx)$/i.test(file.name)) {
      setError('Select a PDF, DOCX or PPTX file.')
      return
    }

    setBusy(true)
    setError('')
    setSuccess('')

    try {
      const form = new FormData()

      form.append('file', file)
      form.append('topicId', topic)
      form.append('title', documentTitle.trim())
      form.append('language', language)

      await api.post('/ai/documents/upload', form, {
        timeout: 120000
      })

      setSuccess('Document uploaded and extracted successfully.')
      setFile(null)
      setDocumentTitle('')
      setReload(value => value + 1)
    } catch (error) {
      setError(errorMessage(error))
    } finally {
      setBusy(false)
    }
  }

  async function generate(event: FormEvent) {
    event.preventDefault()

    if (!documentId || !lesson || busy) return

    setBusy(true)
    setError('')
    setSuccess('')

    try {
      const response = await api.post('/ai/videos/generate', {
        documentId,
        lessonId: lesson,
        title: videoTitle.trim(),
        language,
        durationSeconds: Number(duration)
      })

      setSuccess(
        response.data.data?.status === 'EXISTING_JOB'
          ? 'A generation job already exists.'
          : 'Video generation queued successfully.'
      )

      setReload(value => value + 1)
    } catch (error) {
      setError(errorMessage(error))
    } finally {
      setBusy(false)
    }
  }

  const availableDocuments = documents.filter(row =>
    row.topic_id === topic &&
    row.document_status === 'READY' &&
    row.validation_status === 'VALIDATED'
  )

  const processing = jobs.filter(row =>
    ['PENDING', 'PROCESSING'].includes(String(row.job_status))
  ).length

  return (
    <div className="sa-page">

      <div className="sa-banner">
        <div>
          <h1>AI Learning Studio</h1>
          <p>Transform educational documents into narrated videos.</p>
        </div>
        <button onClick={() => setReload(value => value + 1)}>
          Refresh
        </button>
      </div>

      <div className="sa-stats">
        <div>
          <span>Source Documents</span>
          <strong>{documents.length}</strong>
        </div>
        <div>
          <span>Generation Jobs</span>
          <strong>{jobs.length}</strong>
        </div>
        <div>
          <span>Processing</span>
          <strong>{processing}</strong>
        </div>
        <div>
          <span>Awaiting Review</span>
          <strong>
            {jobs.filter(row =>
              row.job_status === 'UNDER_REVIEW'
            ).length}
          </strong>
        </div>
      </div>

      {error && <div className="sa-error">{error}</div>}
      {refreshError && (
        <div className="sa-error">{refreshError}</div>
      )}
      {success && <div className="sa-success">{success}</div>}

      <fieldset className="sa-card" disabled={busy}>
        <h2>1. Select Curriculum</h2>

        <AcademicSelect
          label="Syllabus"
          path="syllabuses"
          idField="syllabus_version_id"
          titleField="syllabus_title"
          value={syllabus}
          onChange={value => {
            setSyllabus(value)
            setUnit('')
            setChapter('')
            setTopic('')
            setLesson('')
            setDocumentId('')
          }}
        />

        <AcademicSelect
          key={'unit-' + syllabus}
          label="Unit"
          path="units"
          idField="unit_id"
          titleField="unit_title"
          parentId={syllabus}
          value={unit}
          onChange={value => {
            setUnit(value)
            setChapter('')
            setTopic('')
            setLesson('')
            setDocumentId('')
          }}
        />

        <AcademicSelect
          key={'chapter-' + unit}
          label="Chapter"
          path="chapters"
          idField="chapter_id"
          titleField="chapter_title"
          parentId={unit}
          value={chapter}
          onChange={value => {
            setChapter(value)
            setTopic('')
            setLesson('')
            setDocumentId('')
          }}
        />

        <AcademicSelect
          key={'topic-' + chapter}
          label="Topic"
          path="topics"
          idField="topic_id"
          titleField="topic_title"
          parentId={chapter}
          value={topic}
          onChange={value => {
            setTopic(value)
            setLesson('')
            setDocumentId('')
          }}
        />

        <AcademicSelect
          key={'lesson-' + topic}
          label="Lesson"
          path="lessons"
          idField="lesson_id"
          titleField="lesson_title"
          parentId={topic}
          value={lesson}
          onChange={setLesson}
        />
      </fieldset>

      <div className="faculty-grid">

        <form className="sa-card" onSubmit={upload}>
          <h2>2. Upload Source Document</h2>

          <label className="faculty-field">
            Document Title
            <input
              required
              minLength={3}
              maxLength={200}
              value={documentTitle}
              onChange={event =>
                setDocumentTitle(event.target.value)
              }
            />
          </label>

          <label className="faculty-field">
            Language
            <select
              value={language}
              onChange={event => setLanguage(event.target.value)}
            >
              <option value="en">English</option>
              <option value="ta">Tamil</option>
            </select>
          </label>

          <label className="faculty-field">
            PDF / Word / PowerPoint
            <input
              key={file === null ? 'empty' : 'selected'}
              type="file"
              accept=".pdf,.docx,.pptx"
              onChange={event =>
                setFile(event.target.files?.[0] ?? null)
              }
            />
          </label>

          <p>Maximum file size: 10 MB</p>
          {file && <p>Selected: {file.name}</p>}

          <button
            className="faculty-button"
            disabled={busy || !topic || !file}
          >
            {busy ? 'Processing...' : 'Upload Document'}
          </button>
        </form>

        <form className="sa-card" onSubmit={generate}>
          <h2>3. Generate AI Video</h2>

          <label className="faculty-field">
            Source Document

            <select
              required
              value={documentId}
              onChange={event => setDocumentId(event.target.value)}
            >
              <option value="">Select uploaded document</option>

              {availableDocuments.map(row => (
                <option
                  key={String(row.document_id)}
                  value={String(row.document_id)}
                >
                  {String(row.document_title)}
                </option>
              ))}
            </select>
          </label>

          <label className="faculty-field">
            Video Title
            <input
              required
              minLength={3}
              maxLength={200}
              value={videoTitle}
              onChange={event => setVideoTitle(event.target.value)}
            />
          </label>

          <label className="faculty-field">
            Narration Language
            <select
              value={language}
              onChange={event => setLanguage(event.target.value)}
            >
              <option value="en">English</option>
              <option value="ta">Tamil</option>
            </select>
          </label>

          <label className="faculty-field">
            Target Duration
            <select
              value={duration}
              onChange={event => setDuration(event.target.value)}
            >
              <option value="30">30 seconds</option>
              <option value="60">1 minute</option>
              <option value="120">2 minutes</option>
              <option value="180">3 minutes</option>
              <option value="300">5 minutes</option>
              <option value="600">10 minutes</option>
            </select>
          </label>

          <button
            className="faculty-button"
            disabled={busy || !documentId || !lesson}
          >
            {busy ? 'Processing...' : 'Generate AI Video'}
          </button>
        </form>

      </div>

      <section className="sa-card">
        <h2>4. Generation Progress</h2>
        <p>Automatically refreshed every 5 seconds.</p>

        {jobs.length === 0 && <p>No generation jobs yet.</p>}

        {jobs.map(job => {
          const progress = Math.max(
            0,
            Math.min(100, Number(job.progress_percentage) || 0)
          )

          return (
            <article
              className="sa-card"
              key={String(job.video_job_id)}
              style={{ marginTop: 16 }}
            >
              <h3>{job.video_title}</h3>

              <span className="sa-badge">
                {String(job.job_status).replaceAll('_', ' ')}
              </span>

              <p>
                Stage: {String(job.current_stage).replaceAll('_', ' ')}
              </p>

              <progress
                max={100}
                value={progress}
                style={{ width: '100%', height: 20 }}
              />

              <p>{progress}% completed</p>

              {job.job_status === 'UNDER_REVIEW' && (
                <div className="sa-success">
                  Video generated. Waiting for independent reviewer approval.
                </div>
              )}

              {job.job_status === 'FAILED' && (
                <div className="sa-error">
                  Generation failed. Check the AI worker terminal.
                </div>
              )}
            </article>
          )
        })}
      </section>

    </div>
  )
}
