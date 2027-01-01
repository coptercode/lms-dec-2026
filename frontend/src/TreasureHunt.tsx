import AssessmentPlayer from './AssessmentPlayer'
import { useState } from 'react'
import {
  Mountain, KeyRound, Trophy, LockKeyhole,
  Flame, Map, Flag, ShieldCheck
} from 'lucide-react'
import { api } from './services/api'

type Row = Record<string, unknown>

function rows(value: unknown): Row[] {
  if (Array.isArray(value)) return value as Row[]

  if (value && typeof value === 'object') {
    const object = value as Row

    for (const key of [
      'data', 'rows', 'items', 'games',
      'adventures', 'records', 'checkpoints'
    ]) {
      if (object[key] !== undefined) {
        return rows(object[key])
      }
    }

    return [object]
  }

  return []
}

const stages = [
  { title: 'Treasure Map', path: 'treasure-map', icon: Map },
  { title: 'Challenges', path: 'challenges', icon: Flame },
  { title: 'Unit Keys', path: 'keys', icon: KeyRound },
  { title: 'Final Assessment', path: 'final-assessment', icon: LockKeyhole },
  { title: 'My Badges', path: 'badges', icon: Trophy },
  { title: 'My Progress', path: 'progress', icon: Flag }
]

export default function TreasureHunt() {
  const [games, setGames] = useState<Row[]>([])
  const [selected, setSelected] = useState<Row | null>(null)
  const [records, setRecords] = useState<Row[]>([])
  const [active, setActive] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [loaded, setLoaded] = useState(false)
  const [exam, setExam] = useState<{
    assessmentId: string
    enrolmentId: string
  } | null>(null)

  async function loadGames() {
    setBusy(true)
    setMessage('')

    try {
      const response = await api.get('/gamification/games')
      setGames(rows(response.data))
      setLoaded(true)
    } catch {
      setMessage('Unable to load adventures.')
    } finally {
      setBusy(false)
    }
  }

  async function start(game: Row) {
    if (!game.adventure_id || !game.enrolment_id) {
      setMessage('Adventure or enrolment identifier unavailable.')
      return
    }

    setBusy(true)
    setMessage('')

    try {
      await api.post('/gamification/start', {
        adventureId: game.adventure_id,
        enrolmentId: game.enrolment_id
      })

      setSelected(game)
      setRecords([])
      setActive('')
      setMessage('Adventure opened successfully.')
    } catch {
      setMessage('Unable to start adventure. Check eligibility.')
    } finally {
      setBusy(false)
    }
  }

  async function openStage(path: string, title: string) {
    if (!selected) return

    setBusy(true)
    setMessage('')
    setActive(title)
    setRecords([])

    try {
      const response = await api.get(
        `/gamification/${encodeURIComponent(String(selected.adventure_id))}/${path}`,
        {
          params: {
            enrolmentId: selected.enrolment_id
          }
        }
      )

      setRecords(rows(response.data))
    } catch {
      setMessage('Stage unavailable or access restricted.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="treasure-page">
  {exam && (
    <AssessmentPlayer
      key={exam.assessmentId}
      {...exam}
      onClose={() => {
        setExam(null)
        if (active === 'Challenges') {
          void openStage('challenges', 'Challenges')
        } else if (active === 'Final Assessment') {
          void openStage('final-assessment', 'Final Assessment')
        }
      }}
    />
  )}
      <section className="volcano-banner">
        <Mountain size={65} />
        <h1>Volcano Treasure Hunt</h1>
        <p>Master your topics. Collect unit keys. Unlock the treasure.</p>
        <div className="volcano-rule">
          <ShieldCheck size={20} />
          Progression requires a score greater than 70%.
        </div>
      </section>

      {!selected ? (
        <section className="data-panel">
          <div className="data-heading">
            <h2>Choose Your Adventure</h2>
            <button disabled={busy} onClick={loadGames}>
              {busy ? 'Loading...' : 'Load Adventures'}
            </button>
          </div>

          {loaded && games.length === 0 && (
            <div className="empty-state">
              No adventures available for your enrolment.
            </div>
          )}

          <div className="cards">
            {games.map((game, index) => (
              <article className="feature-card" key={index}>
                <Mountain size={36} color="#ea580c" />

                <h3>{String(
                  game.adventure_title ??
                  game.adventure_name ??
                  game.title ??
                  'Learning Adventure'
                )}</h3>

                <p>{String(game.description ?? '')}</p>

                <button
                  className="play-button"
                  disabled={busy}
                  onClick={() => start(game)}
                >
                  Start / Resume Adventure
                </button>
              </article>
            ))}
          </div>
        </section>
      ) : (
        <>
          <button
            className="play-button"
            disabled={busy}
            onClick={() => {
              setSelected(null)
              setRecords([])
              setActive('')
              setMessage('')
            }}
          >
            Back to Adventures
          </button>

          <div className="treasure-stages">
            {stages.map(({ title, path, icon: Icon }) => (
              <button
                key={path}
                className={
                  active === title
                    ? 'treasure-stage selected'
                    : 'treasure-stage'
                }
                disabled={busy}
                onClick={() => openStage(path, title)}
              >
                <Icon size={32} />
                <strong>{title}</strong>
              </button>
            ))}
          </div>

          {active && (
            <section className="data-panel">
              <h2>{active}</h2>

              {busy ? <p>Loading...</p> :
               records.length === 0 ? (
                <div className="empty-state">
                  No records available.
                </div>
              ) : (
                <div className="treasure-records">
                  {records.map((record, index) => (
                    <article className="treasure-record" key={index}>
  {(active === 'Challenges' || active === 'Final Assessment') && (
    <div className="challenge-action">
      <button
        className="play-button"
        disabled={
          busy ||
          exam !== null ||
          !selected?.enrolment_id ||
          !(record.assessment_id || record.final_assessment_id) ||
          !['UNLOCKED', 'REVISION_REQUIRED'].includes(
            String(record.progress_status ?? record.access_status ?? '')
          )
        }
        onClick={() => setExam({
          assessmentId: String(
            record.assessment_id ?? record.final_assessment_id
          ),
          enrolmentId: String(selected?.enrolment_id)
        })}
      >
        {record.progress_status === 'REVISION_REQUIRED'
          ? 'Retry Challenge'
          : 'Take Challenge'}
      </button>
    </div>
  )}
                      {Object.entries(record)
                        .filter(([key, value]) =>
                          !/(^id$|_id$|token|secret|password|answer_key|storage_path)/i.test(key) &&
                          value !== null &&
                          typeof value !== 'object'
                        )
                        .map(([key, value]) => (
                          <div className="treasure-field" key={key}>
                            <span>{key.replaceAll('_', ' ')}</span>
                            <strong className={
                              value === 'LOCKED' ? 'status-locked' :
                              value === 'UNLOCKED' ||
                              value === 'COMPLETED' ||
                              value === 'COLLECTED'
                                ? 'status-unlocked' : ''
                            }>
                              {String(value)}
                            </strong>
                          </div>
                        ))}
                    </article>
                  ))}
                </div>
              )}
            </section>
          )}
        </>
      )}

      {message && <div className="data-panel" role="status">{message}</div>}
    </div>
  )
}

