import { useState } from 'react'
import { isAxiosError } from 'axios'
import { api } from './services/api'

type Option = {
  optionId: string
  label: string
  text: string
}

type Question = {
  assessment_question_id: string
  question_order: number
  question_text: string
  type_code: string
  marks: number
  options: Option[]
}

type Props = {
  assessmentId: string
  enrolmentId: string
  onClose: () => void
}

function errorMessage(error: unknown) {
  if (isAxiosError(error)) {
    return error.response?.data?.message ??
      error.message
  }

  return error instanceof Error
    ? error.message
    : 'Assessment operation failed'
}

export default function AssessmentPlayer({
  assessmentId,
  enrolmentId,
  onClose
}: Props) {

  const [attemptId, setAttemptId] = useState('')
  const [questions, setQuestions] = useState<Question[]>([])
  const [index, setIndex] = useState(0)
  const [answers, setAnswers] = useState<Record<string, string[]>>({})
  const [texts, setTexts] = useState<Record<string, string>>({})
  const [saved, setSaved] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [submitted, setSubmitted] = useState(false)
  const [result, setResult] = useState<unknown>(null)

  const question = questions[index]

  async function start() {
    setBusy(true)
    setError('')

    try {
      if (!assessmentId || !enrolmentId) {
        throw new Error('Assessment ID or enrolment ID missing')
      }

      const response = await api.post('/attempts/start', {
        assessmentId,
        enrolmentId
      })

      const data = response.data.data ?? response.data
      const id = data.attempt_id ?? data.attemptId

      if (!id) {
        throw new Error('Attempt ID missing in server response')
      }

      setAttemptId(id)

      let rows = data.questions

      if (!Array.isArray(rows) || rows.length === 0) {
        const loaded = await api.get(
          `/attempts/${id}/questions`
        )

        rows = loaded.data.data ?? loaded.data
      }

      if (!Array.isArray(rows) || rows.length === 0) {
        throw new Error('No questions returned by server')
      }

      setQuestions(rows)
      setIndex(0)

    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  function selectOption(optionId: string) {
    const id = question.assessment_question_id
    const previous = answers[id] ?? []

    const next = question.type_code === 'MCQ_MULTIPLE'
      ? previous.includes(optionId)
        ? previous.filter(item => item !== optionId)
        : [...previous, optionId]
      : [optionId]

    setAnswers(old => ({ ...old, [id]: next }))
    setSaved(old => old.filter(item => item !== id))
  }

  async function save() {
    if (!question) return

    const id = question.assessment_question_id
    const options = answers[id] ?? []
    const text = texts[id]?.trim() ?? ''

    if (!options.length && !text) {
      setError('Please select or enter an answer')
      return
    }

    setBusy(true)
    setError('')

    try {
      await api.post(`/attempts/${attemptId}/answer`, {
        assessmentQuestionId: id,
        ...(options.length
          ? { optionIds: options }
          : { answerText: text })
      })

      setSaved(old => [...new Set([...old, id])])

    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  async function submit() {
    if (!window.confirm(
      `Saved answers: ${saved.length}/${questions.length}. Submit assessment? Unsaved answers will not be submitted.`
    )) return

    setBusy(true)
    setError('')

    try {
      const response = await api.post(
        `/attempts/${attemptId}/submit`, {}
      )

      setResult(response.data.data ?? response.data)
      setSubmitted(true)

    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="faculty-card exam-player">

      <div className="exam-header">
        <h2>Assessment Challenge</h2>

        <button disabled={busy} onClick={onClose}>
          Close
        </button>
      </div>

      {error && (
        <p className="faculty-error">{error}</p>
      )}

      {!questions.length && !submitted && (
        <button
          className="faculty-button"
          disabled={busy}
          onClick={start}
        >
          {busy ? 'Loading Questions...' : 'Begin Assessment'}
        </button>
      )}

      {question && !submitted && (
        <>
          <p>
            Question {index + 1} of {questions.length}
            {' | '} Saved: {saved.length}
          </p>

          <progress
            value={saved.length}
            max={questions.length}
          />

          <h3>{question.question_text}</h3>

          <p>Marks: {question.marks}</p>

          {(question.options ?? []).length > 0 ? (
            <div className="exam-options">
              {question.options.map(option => (
                <label
                  className="exam-option"
                  key={option.optionId}
                >
                  <input
                    type={
                      question.type_code === 'MCQ_MULTIPLE'
                        ? 'checkbox'
                        : 'radio'
                    }
                    name={question.assessment_question_id}
                    disabled={busy}
                    checked={
                      (answers[question.assessment_question_id] ?? [])
                        .includes(option.optionId)
                    }
                    onChange={() => selectOption(option.optionId)}
                  />

                  <span>
                    {option.label}. {option.text}
                  </span>
                </label>
              ))}
            </div>
          ) : (
            <textarea
              rows={5}
              disabled={busy}
              placeholder="Enter your answer"
              value={texts[question.assessment_question_id] ?? ''}
              onChange={e => {
                const id = question.assessment_question_id
                setTexts(old => ({
                  ...old,
                  [id]: e.target.value
                }))
                setSaved(old => old.filter(item => item !== id))
              }}
            />
          )}

          <div className="exam-actions">

            <button
              disabled={busy || index === 0}
              onClick={() => setIndex(i => i - 1)}
            >
              Previous
            </button>

            <button
              className="faculty-button"
              disabled={busy}
              onClick={save}
            >
              Save Answer
            </button>

            <button
              disabled={busy || index === questions.length - 1}
              onClick={() => setIndex(i => i + 1)}
            >
              Next
            </button>

          </div>

          {saved.includes(question.assessment_question_id) && (
            <p className="faculty-success">Answer saved</p>
          )}

          <button
            className="faculty-button"
            disabled={busy}
            onClick={submit}
          >
            Submit Assessment
          </button>
        </>
      )}

      {submitted && (
        <>
          <h2>Assessment Submitted</h2>

          <pre className="faculty-result">
            {JSON.stringify(result, null, 2)}
          </pre>

          <button
            className="faculty-button"
            onClick={onClose}
          >
            Return to Challenges
          </button>
        </>
      )}

    </section>
  )
}
