
import { useState } from 'react'
import { Link } from 'react-router-dom'
import '../App.css'

type Board = 'Tamil Nadu' | 'CBSE' | 'ICSE' | 'ISC'
type Tab = 'videos' | 'units' | 'previous' | 'model' | 'answers'

const subjects: Record<Board, string[]> = {
  'Tamil Nadu': [
    'Tamil',
    'English',
    'Mathematics',
    'Science',
    'Social Science',
  ],
  CBSE: [
    'English',
    'Mathematics',
    'Science',
    'Social Science',
    'Computer Science',
  ],
  ICSE: [
    'English',
    'Mathematics',
    'Physics',
    'Chemistry',
    'Biology',
  ],
  ISC: [
    'English',
    'Mathematics',
    'Physics',
    'Chemistry',
    'Computer Science',
  ],
}

const units = [
  'Introduction and Fundamentals',
  'Basic Concepts',
  'Important Principles',
  'Applications and Examples',
  'Revision and Practice',
]

type VideoLesson = {
  id: number
  title: string
  topic: string
  duration: string
  language: string
  source: 'mp4' | 'youtube' | null
  videoUrl: string
  board: Board
  studentClass: string
  subject: string
}

const videoLessons: VideoLesson[] = [
  {
    id: 1,
    title: 'Chapter 1 - Relations and Functions',
    topic: 'Introduction to Relations and Functions',
    duration: 'Video lesson',
    language: 'English',
    source: 'youtube',
    videoUrl: 'https://www.youtube.com/embed/sEWCDOWcS0g',
    board: 'Tamil Nadu',
    studentClass: '10',
    subject: 'Mathematics',
  },
  {
    id: 2,
    title: 'Mathematics Sample Video',
    topic: 'Teacher uploaded MP4 demonstration',
    duration: 'Test clip',
    language: 'English',
    source: 'mp4',
    videoUrl:
      'https://interactive-examples.mdn.mozilla.net/media/cc0-videos/flower.mp4',
    board: 'Tamil Nadu',
    studentClass: '10',
    subject: 'Mathematics',
  },
]

const documentItems = [
  {
    title: 'Unit Notes',
    description: 'PDF Study Material',
    icon: '📕',
  },
  {
    title: 'Worksheet',
    description: 'Practice Questions',
    icon: '📘',
  },
  {
    title: 'Additional Materials',
    description: 'Reference Documents',
    icon: '📗',
  },
]

const previousPapers = ['2025', '2024', '2023', '2022', '2021']

function Courses() {
  const [board, setBoard] = useState<Board>('Tamil Nadu')
  const [studentClass, setStudentClass] = useState('10')
  const [selectedSubject, setSelectedSubject] = useState('Mathematics')
  const [activeTab, setActiveTab] = useState<Tab>('videos')
  const [expandedUnit, setExpandedUnit] = useState<number | null>(0)
  const [selectedVideo, setSelectedVideo] =
    useState<VideoLesson | null>(null)

  const filteredVideos = videoLessons.filter(
    (video) =>
      video.board === board &&
      video.studentClass === studentClass &&
      video.subject === selectedSubject,
  )

  const tabs: [Tab, string][] = [
    ['videos', '▶ Video Lessons'],
    ['units', '📚 Unit Documents'],
    ['previous', '📄 Previous Papers'],
    ['model', '📝 Model Papers'],
    ['answers', '✅ Answer Keys'],
  ]

  return (
    <main className="login-page">
      <nav className="navbar">
        <Link className="brand" to="/dashboard">
          <span className="brand-icon">A</span>
          <span>
            AVORA<span className="brand-dot">.</span>
          </span>
        </Link>

        <div className="nav-right">
          <Link to="/dashboard">Back to Dashboard</Link>
        </div>
      </nav>

      <section
        style={{
          width: 'min(1100px, 92%)',
          margin: '50px auto',
          color: 'white',
        }}
      >
        <p style={{ color: '#a78bfa', letterSpacing: '3px' }}>
          STUDENT LEARNING SPACE
        </p>

        <h1 style={{ fontSize: '38px', margin: '12px 0' }}>
          My Courses
        </h1>

        <p style={{ color: '#aaa' }}>
          Choose your board, class and subject to start learning.
        </p>

        {/* BOARD SELECTION */}
        <h2 style={{ marginTop: '35px', fontSize: '18px' }}>
          1. Select Education Board
        </h2>

        <div style={buttonContainer}>
          {(Object.keys(subjects) as Board[]).map((item) => (
            <button
              key={item}
              onClick={() => {
                setBoard(item)
                setSelectedSubject('')
                setActiveTab('videos')
                setExpandedUnit(0)
                setSelectedVideo(null)
              }}
              style={selectionButton(board === item)}
            >
              {item}
            </button>
          ))}
        </div>

        {/* CLASS SELECTION */}
        <h2 style={{ marginTop: '30px', fontSize: '18px' }}>
          2. Select Class
        </h2>

        <div style={buttonContainer}>
          {['9', '10', '11', '12'].map((item) => (
            <button
              key={item}
              onClick={() => {
                setStudentClass(item)
                setSelectedSubject('')
                setExpandedUnit(0)
                setSelectedVideo(null)
              }}
              style={selectionButton(studentClass === item)}
            >
              Class {item}
            </button>
          ))}
        </div>

        {/* SUBJECT SELECTION */}
        <h2 style={{ marginTop: '30px', fontSize: '18px' }}>
          3. Select Subject
        </h2>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
            gap: '15px',
            marginTop: '15px',
          }}
        >
          {subjects[board].map((subject, index) => (
            <button
              key={subject}
              onClick={() => {
                setSelectedSubject(subject)
                setActiveTab('videos')
                setExpandedUnit(0)
                setSelectedVideo(null)
              }}
              style={{
                textAlign: 'left',
                padding: '20px',
                borderRadius: '14px',
                border:
                  selectedSubject === subject
                    ? '2px solid #a78bfa'
                    : '1px solid #403650',
                background:
                  selectedSubject === subject ? '#493080' : '#211d30',
                color: 'white',
                cursor: 'pointer',
              }}
            >
              <span style={{ fontSize: '25px' }}>
                {['📘', '📗', '📐', '🔬', '💻'][index % 5]}
              </span>

              <h3 style={{ marginTop: '12px', fontSize: '15px' }}>
                {subject}
              </h3>

              <small style={{ color: '#bbb' }}>
                Class {studentClass} · {board}
              </small>
            </button>
          ))}
        </div>

        {/* LEARNING MATERIALS */}
        {selectedSubject && (
          <section style={{ marginTop: '40px' }}>
            <p
              style={{
                color: '#a78bfa',
                letterSpacing: '2px',
                fontSize: '12px',
              }}
            >
              YOUR LEARNING MATERIALS
            </p>

            <h2 style={{ marginTop: '10px' }}>
              {selectedSubject}
            </h2>

            <p style={{ color: '#aaa', marginTop: '8px' }}>
              Class {studentClass} · {board}
            </p>

            {/* TABS */}
            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                gap: '8px',
                marginTop: '20px',
                borderBottom: '1px solid #403650',
                paddingBottom: '15px',
              }}
            >
              {tabs.map(([tab, label]) => (
                <button
                  key={tab}
                  onClick={() => {
                    setActiveTab(tab)
                    setSelectedVideo(null)
                  }}
                  style={{
                    padding: '11px 14px',
                    borderRadius: '9px',
                    border:
                      activeTab === tab
                        ? '1px solid #a78bfa'
                        : '1px solid #403650',
                    background:
                      activeTab === tab ? '#493080' : '#211d30',
                    color: 'white',
                    cursor: 'pointer',
                    fontSize: '12px',
                  }}
                >
                  {label}
                </button>
              ))}
            </div>

            {/* VIDEO LESSONS */}
            {activeTab === 'videos' && (
              <div style={{ marginTop: '25px' }}>
                <h3>Subject Video Lessons</h3>

                <p style={{ color: '#aaa', marginTop: '8px' }}>
                  Learn each topic through video lessons.
                </p>

                {/* VIDEO PLAYER */}
                {selectedVideo && (
                  <section
                    style={{
                      marginTop: '22px',
                      padding: '18px',
                      border: '1px solid #7252b5',
                      borderRadius: '14px',
                      background: '#211d30',
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: '10px',
                        flexWrap: 'wrap',
                        marginBottom: '15px',
                      }}
                    >
                      <div>
                        <h3>{selectedVideo.title}</h3>
                        <p
                          style={{
                            color: '#aaa',
                            fontSize: '12px',
                            marginTop: '5px',
                          }}
                        >
                          {selectedVideo.language} · {selectedVideo.duration}
                        </p>
                      </div>

                      <button
                        onClick={() => setSelectedVideo(null)}
                        style={closeButton}
                      >
                        ✕ Close Player
                      </button>
                    </div>

                    {selectedVideo.source === 'mp4' &&
                    selectedVideo.videoUrl ? (
                      <video
                        key={selectedVideo.id}
                        controls
                        playsInline
                        preload="metadata"
                        style={{
                          width: '100%',
                          maxHeight: '480px',
                          display: 'block',
                          background: '#000',
                          borderRadius: '10px',
                        }}
                      >
                        <source
                          src={selectedVideo.videoUrl}
                          type="video/mp4"
                        />
                        Your browser does not support video playback.
                      </video>
                    ) : selectedVideo.source === 'youtube' &&
                      selectedVideo.videoUrl ? (
                      <iframe
                        key={selectedVideo.id}
                        src={selectedVideo.videoUrl}
                        title={selectedVideo.title}
                        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                        allowFullScreen
                        style={{
                          width: '100%',
                          aspectRatio: '16 / 9',
                          border: 'none',
                          borderRadius: '10px',
                          background: '#000',
                        }}
                      />
                    ) : (
                      <div
                        style={{
                          padding: '45px 15px',
                          textAlign: 'center',
                          borderRadius: '10px',
                          background: '#30263d',
                          color: '#ccc',
                        }}
                      >
                        <div style={{ fontSize: '35px' }}>🎬</div>
                        <h3 style={{ marginTop: '12px' }}>
                          Video not available yet
                        </h3>
                        <p style={{ marginTop: '8px', fontSize: '13px' }}>
                          Your teacher has not added this lesson video.
                        </p>
                      </div>
                    )}
                  </section>
                )}

                {/* VIDEO CARDS */}
                {filteredVideos.length > 0 ? (
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns:
                        'repeat(auto-fit, minmax(230px, 1fr))',
                      gap: '15px',
                      marginTop: '20px',
                    }}
                  >
                    {filteredVideos.map((video) => (
                      <article
                        key={video.id}
                        style={{
                          padding: '15px',
                          borderRadius: '13px',
                          border:
                            selectedVideo?.id === video.id
                              ? '1px solid #a78bfa'
                              : '1px solid #403650',
                          background: '#211d30',
                        }}
                      >
                        <div
                          style={{
                            height: '135px',
                            borderRadius: '10px',
                            background:
                              'linear-gradient(135deg, #493080, #172554)',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            marginBottom: '15px',
                          }}
                        >
                          <span style={{ fontSize: '40px' }}>▶</span>
                        </div>

                        <h3 style={{ fontSize: '15px' }}>
                          {video.title}
                        </h3>

                        <p
                          style={{
                            color: '#aaa',
                            fontSize: '13px',
                            marginTop: '8px',
                          }}
                        >
                          {video.topic}
                        </p>

                        <div
                          style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            marginTop: '18px',
                            color: '#a78bfa',
                            fontSize: '12px',
                          }}
                        >
                          <span>⏱ {video.duration}</span>
                          <span>{video.language}</span>
                        </div>

                        <button
                          onClick={() => setSelectedVideo(video)}
                          style={{
                            width: '100%',
                            padding: '11px',
                            marginTop: '16px',
                            border: 'none',
                            borderRadius: '8px',
                            background: '#7c3aed',
                            color: 'white',
                            cursor: 'pointer',
                            fontWeight: 600,
                          }}
                        >
                          ▶ Play Video
                        </button>

                        <p
                          style={{
                            color: '#aaa',
                            fontSize: '11px',
                            marginTop: '10px',
                          }}
                        >
                          {video.source === 'mp4'
                            ? 'MP4 Video'
                            : 'YouTube Video'}
                        </p>
                      </article>
                    ))}
                  </div>
                ) : (
                  <div
                    style={{
                      marginTop: '20px',
                      padding: '35px 20px',
                      border: '1px solid #403650',
                      borderRadius: '12px',
                      background: '#211d30',
                      textAlign: 'center',
                    }}
                  >
                    <div style={{ fontSize: '35px' }}>🎬</div>
                    <h3 style={{ marginTop: '12px' }}>
                      No videos available yet
                    </h3>
                    <p
                      style={{
                        color: '#aaa',
                        fontSize: '13px',
                        marginTop: '8px',
                      }}
                    >
                      Videos for this board, class and subject
                      will be added soon.
                    </p>
                  </div>
                )}
              </div>
            )}

            {/* UNIT DOCUMENTS */}
            {activeTab === 'units' && (
              <div style={{ marginTop: '25px' }}>
                <h3>Unit-wise Study Documents</h3>

                <p style={{ color: '#aaa', marginTop: '8px' }}>
                  Select a unit to view its learning materials.
                </p>

                <div
                  style={{
                    display: 'grid',
                    gap: '10px',
                    marginTop: '18px',
                  }}
                >
                  {units.map((unit, index) => (
                    <article
                      key={unit}
                      style={{
                        border: '1px solid #403650',
                        borderRadius: '12px',
                        background: '#211d30',
                        overflow: 'hidden',
                      }}
                    >
                      <button
                        onClick={() =>
                          setExpandedUnit(
                            expandedUnit === index ? null : index,
                          )
                        }
                        style={{
                          width: '100%',
                          padding: '17px',
                          display: 'flex',
                          justifyContent: 'space-between',
                          background: 'transparent',
                          color: 'white',
                          border: 'none',
                          cursor: 'pointer',
                          textAlign: 'left',
                        }}
                      >
                        <strong>
                          Unit {index + 1} - {unit}
                        </strong>
                        <span style={{ color: '#a78bfa' }}>
                          {expandedUnit === index ? '−' : '+'}
                        </span>
                      </button>

                      {expandedUnit === index && (
                        <div
                          style={{
                            padding: '0 12px 12px',
                            display: 'grid',
                            gap: '8px',
                          }}
                        >
                          {documentItems.map((document) => (
                            <div
                              key={document.title}
                              style={{
                                padding: '13px',
                                background: '#30263d',
                                borderRadius: '8px',
                                display: 'flex',
                                justifyContent: 'space-between',
                                alignItems: 'center',
                                gap: '10px',
                              }}
                            >
                              <div>
                                <strong style={{ fontSize: '13px' }}>
                                  {document.icon} {document.title}
                                </strong>
                                <p
                                  style={{
                                    color: '#aaa',
                                    fontSize: '11px',
                                    marginTop: '5px',
                                  }}
                                >
                                  {document.description}
                                </p>
                              </div>

                              <span
                                style={{
                                  color: '#a78bfa',
                                  fontSize: '11px',
                                }}
                              >
                                Upload pending
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </article>
                  ))}
                </div>
              </div>
            )}

            {/* PREVIOUS PAPERS */}
            {activeTab === 'previous' && (
              <div style={{ marginTop: '25px' }}>
                <h3>Previous Year Question Papers</h3>
                <p style={{ color: '#aaa', marginTop: '8px' }}>
                  Select a year to access previous question papers.
                </p>

                {previousPapers.map((year) => (
                  <div key={year} style={paperCard}>
                    <strong>{year} Question Paper</strong>
                    <span style={{ color: '#a78bfa', fontSize: '12px' }}>
                      PDF upload pending
                    </span>
                  </div>
                ))}
              </div>
            )}

            {/* MODEL PAPERS */}
            {activeTab === 'model' && (
              <div style={{ marginTop: '25px' }}>
                <h3>Model Question Papers</h3>
                {[1, 2, 3].map((number) => (
                  <div key={number} style={paperCard}>
                    <strong>Model Paper {number}</strong>
                    <span style={{ color: '#a78bfa', fontSize: '12px' }}>
                      PDF upload pending
                    </span>
                  </div>
                ))}
              </div>
            )}

            {/* ANSWER KEYS */}
            {activeTab === 'answers' && (
              <div style={{ marginTop: '25px' }}>
                <h3>Answer Keys</h3>
                {previousPapers.map((year) => (
                  <div key={year} style={paperCard}>
                    <strong>{year} Answer Key</strong>
                    <span style={{ color: '#a78bfa', fontSize: '12px' }}>
                      PDF upload pending
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        <p
          style={{
            marginTop: '35px',
            color: '#999',
            fontSize: '12px',
          }}
        >
          Note: This is sample interface content. Official syllabus,
          video links and PDF documents will be connected through
          the database in the next stages.
        </p>
      </section>
    </main>
  )
}

const buttonContainer: React.CSSProperties = {
  display: 'flex',
  flexWrap: 'wrap',
  gap: '12px',
  marginTop: '15px',
}

function selectionButton(selected: boolean): React.CSSProperties {
  return {
    padding: '12px 20px',
    borderRadius: '10px',
    border: selected ? '2px solid #a78bfa' : '1px solid #555',
    background: selected ? '#493080' : '#211d30',
    color: 'white',
    cursor: 'pointer',
  }
}

const closeButton: React.CSSProperties = {
  padding: '9px 12px',
  borderRadius: '8px',
  border: '1px solid #7252b5',
  background: '#30263d',
  color: 'white',
  cursor: 'pointer',
}

const paperCard: React.CSSProperties = {
  padding: '16px',
  border: '1px solid #403650',
  borderRadius: '10px',
  background: '#211d30',
  marginTop: '10px',
  display: 'flex',
  justifyContent: 'space-between',
  alignItems: 'center',
  gap: '12px',
}

export default Courses
