import React, { useState } from 'react';
import {
  ArrowLeft,
  Bookmark,
  CheckCircle2,
  Download,
  FileText,
  Maximize2,
  MessageSquare,
  Pause,
  Play,
  Sliders,
  Sparkles,
  Subtitles,
  Volume2,
} from 'lucide-react';
import { useLMS } from '../../context/LMSContext';
import {
  Badge,
  Button,
  Card,
  InlineAlert,
  ProgressBar,
  Tabs,
} from '../ui/Primitives';

const LEARNING_TABS = [
  { id: 'overview', label: 'Overview' },
  { id: 'animated', label: 'Animated Concept' },
  { id: 'video', label: 'Lesson Video' },
  { id: 'simulation', label: 'Interactive Simulation' },
  { id: 'notes', label: 'Notes' },
  { id: 'examples', label: 'Worked Examples' },
  { id: 'practice', label: 'Practice' },
  { id: 'assessment', label: 'Topic Assessment' },
  { id: 'assignment', label: 'Assignment' },
  { id: 'doubts', label: 'Doubts' },
  { id: 'resources', label: 'Resources' },
];

export const TopicLearningPage: React.FC = () => {
  const {
    subjects,
    routeParams,
    navigate,
    language,
    lowBandwidth,
    toggleBookmark,
    markTopicComplete,
    saveNote,
    pushToast,
  } = useLMS();

  const subject = subjects.find((s) => s.id === routeParams.subjectId) || subjects[0];
  const chapter = subject.chapters.find((c) => c.id === routeParams.chapterId) || subject.chapters[1] || subject.chapters[0];
  const topic = chapter.topics.find((tp) => tp.id === routeParams.topicId) || chapter.topics[0];

  const [activeTab, setActiveTab] = useState('video');
  // Video Player Controls
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(topic.videoProgressPct || 42);
  const [speed, setSpeed] = useState('1.0x');
  const [quality, setQuality] = useState(lowBandwidth ? 'Audio Only (Low BW)' : '720p HD');
  const [captionsOn, setCaptionsOn] = useState(true);
  const [captionLang, setCaptionLang] = useState<'en' | 'ta'>(language);
  const [annotation, setAnnotation] = useState('');
  const [annotations, setAnnotations] = useState([
    { time: '08:14', text: 'Sign convention: moving with current gives -IR drop.' },
    { time: '14:32', text: 'Balanced bridge means galvanometer current Ig = 0.' },
  ]);

  // Interactive Ohm's Law & Wheatstone Simulation state
  const [voltage, setVoltage] = useState(12);
  const [resistance, setResistance] = useState(6);
  const current = +(voltage / resistance).toFixed(2);
  const power = +(voltage * current).toFixed(1);

  // Practice mini-quiz
  const [practiceChoice, setPracticeChoice] = useState<string | null>(null);
  const [doubtText, setDoubtText] = useState('');
  const [doubts, setDoubts] = useState([
    {
      id: 'd-1',
      author: 'Kavya S.',
      question: 'Does swapping the battery and galvanometer change the Wheatstone balance condition?',
      answer: 'No! The ratio P/Q = R/S stays mathematically identical, though sensitivity may change slightly.',
      answeredBy: 'Dr. Aravind Narayanan (Verified)',
    },
  ]);

  const [noteDraft, setNoteDraft] = useState(
    `${topic.title}\n\n• ${topic.keyPoints.join('\n• ')}\n\nFormula: ${topic.keyFormula || ''}`
  );

  const [checklist, setChecklist] = useState({
    overview: true,
    video: topic.videoProgressPct >= 80,
    simulation: false,
    practice: false,
    notes: false,
  });

  const completedChecklistCount = Object.values(checklist).filter(Boolean).length;

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <button
            onClick={() => navigate('subjects', { subjectId: subject.id })}
            className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-900 mb-1"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> {subject.name} · Chapter {chapter.number}: {chapter.title}
          </button>
          <h1 className="text-xl sm:text-2xl font-semibold tracking-tight text-slate-900">
            {language === 'ta' ? topic.titleTa : topic.title}
          </h1>
          <div className="mt-1.5 flex flex-wrap items-center gap-2">
            <Badge tone="blue">{topic.durationMin} min</Badge>
            <Badge tone="slate">Video: {topic.videoProgressPct}%</Badge>
            <Badge tone={topic.masteryPct > 70 ? 'green' : 'amber'}>Mastery: {topic.masteryPct}%</Badge>
            {lowBandwidth && <Badge tone="amber">Low-Bandwidth Mode</Badge>}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={() => toggleBookmark(subject.id, chapter.id, topic.id)}>
            <Bookmark className="h-3.5 w-3.5" /> {topic.bookmarked ? 'Bookmarked' : 'Bookmark'}
          </Button>
          <Button variant="outline" size="sm" onClick={() => navigate('ai_tutor')}>
            <Sparkles className="h-3.5 w-3.5" /> Ask AI Tutor
          </Button>
          <Button
            size="sm"
            variant={topic.completed ? 'success' : 'primary'}
            onClick={() => markTopicComplete(subject.id, chapter.id, topic.id, !topic.completed)}
          >
            <CheckCircle2 className="h-3.5 w-3.5" /> {topic.completed ? 'Completed' : 'Mark Topic Complete'}
          </Button>
        </div>
      </div>

      {/* All 11 Tabs */}
      <Tabs tabs={LEARNING_TABS} active={activeTab} onChange={setActiveTab} />

      <div className="grid xl:grid-cols-4 gap-5">
        {/* Main Tab Content */}
        <div className="xl:col-span-3 space-y-4">
          {activeTab === 'overview' && (
            <Card className="p-5 space-y-4">
              <h2 className="text-base font-semibold text-slate-900">Topic Overview</h2>
              <p className="text-sm text-slate-700 leading-relaxed">
                {language === 'ta' ? topic.summaryTa : topic.summary}
              </p>
              {topic.keyFormula && (
                <div className="p-3.5 rounded-lg bg-slate-900 text-white font-mono text-sm">
                  {topic.keyFormula}
                </div>
              )}
              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2">Learning Objectives</h3>
                <ul className="space-y-1.5 text-sm text-slate-700 list-disc pl-5">
                  {topic.keyPoints.map((pt, i) => <li key={i}>{pt}</li>)}
                </ul>
              </div>
            </Card>
          )}

          {activeTab === 'animated' && (
            <Card className="p-5 space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-base font-semibold text-slate-900">AI Animated Concept Summary</h2>
                  <p className="text-xs text-slate-500">Human-reviewed &amp; published · Bilingual narration (EN / தமிழ்)</p>
                </div>
                <Badge tone="green">Reviewed &amp; Verified</Badge>
              </div>
              <div className="rounded-xl bg-slate-900 text-white p-6 flex flex-col items-center justify-center min-h-[260px] relative overflow-hidden">
                {lowBandwidth ? (
                  <p className="text-xs text-amber-300 text-center max-w-md">
                    Low-Bandwidth Mode is enabled. Animation frames paused — switch to audio/text summary or disable Lite mode to play vector animation.
                  </p>
                ) : (
                  <svg viewBox="0 0 520 180" className="w-full max-w-lg">
                    <rect x="60" y="30" width="400" height="120" rx="8" fill="none" stroke="#60a5fa" strokeWidth="3" />
                    <circle cx="60" cy="90" r="14" fill="#1e3a8a" stroke="#93c5fd" strokeWidth="2" />
                    <text x="55" y="95" fill="#fff" fontSize="13">+</text>
                    <rect x="220" y="18" width="80" height="24" rx="4" fill="#0f172a" stroke="#f59e0b" strokeWidth="2" />
                    <text x="242" y="34" fill="#fde68a" fontSize="11">R = {resistance}Ω</text>
                    <circle r="5" fill="#38bdf8" className="anim-wave">
                      <animateMotion dur="3s" repeatCount="indefinite" path="M60,30 L460,30 L460,150 L60,150 Z" />
                    </circle>
                    <circle r="5" fill="#38bdf8">
                      <animateMotion dur="3s" begin="1s" repeatCount="indefinite" path="M60,30 L460,30 L460,150 L60,150 Z" />
                    </circle>
                    <circle r="5" fill="#38bdf8">
                      <animateMotion dur="3s" begin="2s" repeatCount="indefinite" path="M60,30 L460,30 L460,150 L60,150 Z" />
                    </circle>
                    <text x="175" y="102" fill="#e2e8f0" fontSize="12">Conventional Current I = V / R</text>
                  </svg>
                )}
              </div>
            </Card>
          )}

          {activeTab === 'video' && (
            <Card className="overflow-hidden">
              {/* Video Player Stage */}
              <div className="bg-slate-950 text-white relative aspect-video flex flex-col items-center justify-center p-6">
                {quality === 'Audio Only (Low BW)' || lowBandwidth ? (
                  <div className="text-center space-y-2 max-w-md">
                    <Volume2 className="h-10 w-10 text-blue-400 mx-auto" />
                    <p className="text-sm font-semibold">Audio-Only Low-Bandwidth Stream Active</p>
                    <p className="text-xs text-slate-400">Uses ~85% less mobile data. Captions and full bilingual transcript remain available below.</p>
                  </div>
                ) : (
                  <div className="text-center space-y-2">
                    <p className="text-xs uppercase tracking-widest text-blue-300">Approved Lesson Recording · {quality}</p>
                    <p className="text-lg sm:text-xl font-semibold">{topic.title}</p>
                    <p className="text-xs text-slate-400">Instructor: {subject.teacher} · Playback {speed}</p>
                  </div>
                )}

                {captionsOn && (
                  <div className="absolute bottom-4 left-1/2 -translate-x-1/2 bg-black/80 px-4 py-1.5 rounded-lg text-xs sm:text-sm text-center max-w-[90%]">
                    {captionLang === 'ta'
                      ? 'கிர்ச்ஹாஃப் மின்னோட்ட விதிப்படி, ஒரு சந்தியில் சேரும் மின்னோட்டங்களின் கூட்டுத்தொகை பூச்சியம்.'
                      : "According to Kirchhoff's Current Rule, the algebraic sum of currents meeting at a junction equals zero."}
                  </div>
                )}
              </div>

              {/* Player Controls */}
              <div className="p-3.5 bg-slate-900 text-slate-100 space-y-2.5">
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={progress}
                  onChange={(e) => setProgress(Number(e.target.value))}
                  className="w-full accent-blue-500"
                  aria-label="Video playback progress"
                />
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => setPlaying(!playing)}
                      className="px-2.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 inline-flex items-center gap-1 font-medium"
                    >
                      {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                      {playing ? 'Pause' : 'Play'}
                    </button>
                    <span className="tabular-nums text-slate-300">
                      {Math.floor((progress / 100) * topic.durationMin)}:00 / {topic.durationMin}:00
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      onClick={() => setCaptionsOn(!captionsOn)}
                      className={`px-2 py-1 rounded border text-[11px] inline-flex items-center gap-1 ${
                        captionsOn ? 'border-blue-400 text-blue-200' : 'border-slate-600 text-slate-400'
                      }`}
                    >
                      <Subtitles className="h-3.5 w-3.5" /> CC
                    </button>
                    <select
                      value={captionLang}
                      onChange={(e) => setCaptionLang(e.target.value as 'en' | 'ta')}
                      className="bg-slate-800 border border-slate-700 rounded px-2 py-1 text-[11px]"
                      aria-label="Caption language"
                    >
                      <option value="en">EN</option>
                      <option value="ta">தமிழ்</option>
                    </select>
                    <select
                      value={speed}
                      onChange={(e) => setSpeed(e.target.value)}
                      className="bg-slate-800 border border-slate-700 rounded px-2 py-1 text-[11px]"
                      aria-label="Playback speed"
                    >
                      {['0.75x', '1.0x', '1.25x', '1.5x', '2.0x'].map((sp) => (
                        <option key={sp}>{sp}</option>
                      ))}
                    </select>
                    <select
                      value={quality}
                      onChange={(e) => setQuality(e.target.value)}
                      className="bg-slate-800 border border-slate-700 rounded px-2 py-1 text-[11px]"
                      aria-label="Video quality"
                    >
                      <option>Audio Only (Low BW)</option>
                      <option>240p</option>
                      <option>480p</option>
                      <option>720p HD</option>
                      <option>1080p HD</option>
                    </select>
                    <button onClick={() => pushToast('Fullscreen toggled', 'info')} className="p-1 rounded hover:bg-slate-800" aria-label="Fullscreen">
                      <Maximize2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </div>

              {/* Transcript & Timestamped Annotations */}
              <div className="p-4 grid md:grid-cols-2 gap-4 bg-white">
                <div>
                  <h3 className="text-xs font-semibold uppercase text-slate-500 mb-2">Synchronized Transcript</h3>
                  <div className="space-y-2 text-xs text-slate-700 max-h-48 overflow-y-auto pr-1">
                    <p><button onClick={() => setProgress(10)} className="font-mono text-blue-700 hover:underline mr-1.5">02:15</button>Review of Ohm&apos;s Law limitation for branching networks.</p>
                    <p><button onClick={() => setProgress(35)} className="font-mono text-blue-700 hover:underline mr-1.5">08:14</button>Kirchhoff&apos;s Current Rule: charge entering a node equals charge leaving.</p>
                    <p><button onClick={() => setProgress(62)} className="font-mono text-blue-700 hover:underline mr-1.5">14:32</button>Wheatstone Bridge balance condition P/Q = R/S derived cleanly.</p>
                  </div>
                </div>
                <div>
                  <h3 className="text-xs font-semibold uppercase text-slate-500 mb-2">Timestamped Notes Annotation</h3>
                  <div className="space-y-1.5 mb-2 max-h-32 overflow-y-auto">
                    {annotations.map((an, i) => (
                      <div key={i} className="text-xs p-2 rounded bg-slate-50 border border-slate-100">
                        <span className="font-mono text-blue-700 mr-1.5">{an.time}</span>{an.text}
                      </div>
                    ))}
                  </div>
                  <div className="flex gap-2">
                    <input
                      value={annotation}
                      onChange={(e) => setAnnotation(e.target.value)}
                      placeholder="Add note at current timestamp..."
                      className="flex-1 px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
                    />
                    <Button
                      size="sm"
                      onClick={() => {
                        if (!annotation.trim()) return;
                        const ts = `${Math.floor((progress / 100) * topic.durationMin)}:00`;
                        setAnnotations((prev) => [...prev, { time: ts, text: annotation }]);
                        saveNote(`${topic.title} (${ts})`, annotation, `Video Annotation`);
                        setAnnotation('');
                      }}
                    >
                      Save
                    </Button>
                  </div>
                </div>
              </div>
            </Card>
          )}

          {activeTab === 'simulation' && (
            <Card className="p-5 space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-base font-semibold text-slate-900 inline-flex items-center gap-2">
                    <Sliders className="h-4 w-4 text-blue-700" /> Interactive Ohm&apos;s Law &amp; Circuit Lab
                  </h2>
                  <p className="text-xs text-slate-500">Adjust voltage and resistance to observe live current &amp; power dissipation.</p>
                </div>
                <Badge tone="blue">Live Simulation</Badge>
              </div>
              <div className="grid sm:grid-cols-2 gap-4">
                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-4">
                  <div>
                    <div className="flex justify-between text-xs font-medium mb-1">
                      <span>Supply Voltage (V)</span>
                      <span className="tabular-nums text-blue-700 font-semibold">{voltage} V</span>
                    </div>
                    <input type="range" min={1} max={24} value={voltage} onChange={(e) => setVoltage(Number(e.target.value))} className="w-full accent-blue-700" />
                  </div>
                  <div>
                    <div className="flex justify-between text-xs font-medium mb-1">
                      <span>Load Resistance (R)</span>
                      <span className="tabular-nums text-amber-700 font-semibold">{resistance} Ω</span>
                    </div>
                    <input type="range" min={2} max={24} value={resistance} onChange={(e) => setResistance(Number(e.target.value))} className="w-full accent-amber-600" />
                  </div>
                  <div className="grid grid-cols-2 gap-3 pt-2">
                    <div className="p-3 bg-white border border-slate-200 rounded-lg">
                      <p className="text-[10px] uppercase text-slate-500">Current (I = V/R)</p>
                      <p className="text-xl font-semibold tabular-nums text-slate-900">{current} A</p>
                    </div>
                    <div className="p-3 bg-white border border-slate-200 rounded-lg">
                      <p className="text-[10px] uppercase text-slate-500">Power (P = VI)</p>
                      <p className="text-xl font-semibold tabular-nums text-slate-900">{power} W</p>
                    </div>
                  </div>
                </div>
                <div className="p-4 rounded-xl border border-slate-200 bg-white flex flex-col items-center justify-center">
                  <div className="w-full flex items-end gap-1.5 h-32 px-4">
                    {[0.25, 0.5, 0.75, 1].map((frac) => {
                      const vVal = Math.round(voltage * frac);
                      const iVal = +(vVal / resistance).toFixed(2);
                      const hPct = Math.min(100, (iVal / 12) * 100);
                      return (
                        <div key={frac} className="flex-1 flex flex-col items-center justify-end gap-1 h-full">
                          <span className="text-[10px] tabular-nums text-slate-600">{iVal}A</span>
                          <div className="w-full bg-blue-600 rounded-t-md transition-all" style={{ height: `${Math.max(8, hPct)}%` }} />
                          <span className="text-[10px] tabular-nums text-slate-500">{vVal}V</span>
                        </div>
                      );
                    })}
                  </div>
                  <p className="text-[11px] text-slate-500 mt-2">Linear Ohmic V–I Characteristic</p>
                </div>
              </div>
            </Card>
          )}

          {activeTab === 'notes' && (
            <Card className="p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-semibold text-slate-900">Editable Study Notes</h2>
                <Button size="sm" onClick={() => saveNote(topic.title, noteDraft, `${subject.name} · Ch ${chapter.number}`)}>
                  Save to My Notes
                </Button>
              </div>
              <textarea
                rows={10}
                value={noteDraft}
                onChange={(e) => setNoteDraft(e.target.value)}
                className="w-full p-3 text-sm font-sans border border-slate-300 rounded-lg leading-relaxed"
              />
            </Card>
          )}

          {activeTab === 'examples' && (
            <Card className="p-5 space-y-3">
              <h2 className="text-base font-semibold text-slate-900">Worked Examples</h2>
              <div className="p-4 rounded-lg border border-slate-200 bg-slate-50 space-y-2 text-sm">
                <p className="font-semibold text-slate-900">Example 2.4: Balancing a Wheatstone Bridge</p>
                <p className="text-xs text-slate-600">Given P = 100 Ω, Q = 200 Ω, R = 150 Ω. Find S for zero galvanometer deflection.</p>
                <div className="p-3 bg-white border border-slate-200 rounded-lg font-mono text-xs space-y-1">
                  <p>Step 1: Balance condition ⇒ P / Q = R / S</p>
                  <p>Step 2: S = (Q × R) / P = (200 × 150) / 100</p>
                  <p className="font-semibold text-emerald-700">Answer: S = 300 Ω</p>
                </div>
              </div>
            </Card>
          )}

          {activeTab === 'practice' && (
            <Card className="p-5 space-y-4">
              <h2 className="text-base font-semibold text-slate-900">Concept Practice</h2>
              <p className="text-sm text-slate-800">If resistors P=10Ω, Q=20Ω, R=15Ω balance a Wheatstone bridge, what is S?</p>
              <div className="grid sm:grid-cols-2 gap-2">
                {['15 Ω', '25 Ω', '30 Ω', '45 Ω'].map((opt) => (
                  <button
                    key={opt}
                    onClick={() => setPracticeChoice(opt)}
                    className={`p-3 text-left text-sm rounded-lg border ${
                      practiceChoice === opt
                        ? opt === '30 Ω'
                          ? 'bg-emerald-50 border-emerald-600 text-emerald-900'
                          : 'bg-rose-50 border-rose-600 text-rose-900'
                        : 'bg-white border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    {opt}
                  </button>
                ))}
              </div>
              {practiceChoice && (
                <InlineAlert tone={practiceChoice === '30 Ω' ? 'success' : 'error'}>
                  {practiceChoice === '30 Ω'
                    ? 'Correct! S = (Q × R) / P = (20 × 15) / 10 = 30 Ω.'
                    : 'Not quite. Apply P/Q = R/S ⇒ S = (20 × 15) / 10 = 30 Ω. Added to your Mistake Notebook for revision.'}
                </InlineAlert>
              )}
            </Card>
          )}

          {activeTab === 'assessment' && (
            <Card className="p-5 space-y-3">
              <h2 className="text-base font-semibold text-slate-900">Topic &amp; Chapter Gate Assessment</h2>
              <p className="text-sm text-slate-600">Scoring strictly greater than <strong>70%</strong> unlocks the next chapter automatically. AI Tutor assistance is restricted during graded exams.</p>
              <Button onClick={() => navigate('assessments', { assessmentId: 'asm-phy-ch2' })}>
                Open Assessment Interface
              </Button>
            </Card>
          )}

          {activeTab === 'assignment' && (
            <Card className="p-5 space-y-3">
              <h2 className="text-base font-semibold text-slate-900">Linked Topic Assignment</h2>
              <p className="text-sm text-slate-700">Wheatstone Bridge Numerical Problem Set (20 marks · Due 02 Jan 2027)</p>
              <Button variant="outline" onClick={() => navigate('assignments')}>Go to Assignments &amp; Upload</Button>
            </Card>
          )}

          {activeTab === 'doubts' && (
            <Card className="p-5 space-y-4">
              <h2 className="text-base font-semibold text-slate-900">Topic Doubts &amp; Teacher Q&amp;A</h2>
              <div className="space-y-3">
                {doubts.map((d) => (
                  <div key={d.id} className="p-3.5 rounded-lg border border-slate-200 space-y-1.5">
                    <p className="text-xs font-semibold text-slate-900">{d.question}</p>
                    <p className="text-xs text-slate-700 bg-emerald-50 border border-emerald-100 p-2 rounded">{d.answer}</p>
                    <p className="text-[11px] text-slate-500">Asked by {d.author} · Answered by {d.answeredBy}</p>
                  </div>
                ))}
              </div>
              <div className="flex gap-2">
                <input value={doubtText} onChange={(e) => setDoubtText(e.target.value)} placeholder="Ask a concept question to your teacher..." className="flex-1 px-3 py-2 text-sm border border-slate-300 rounded-lg" />
                <Button onClick={() => {
                  if (!doubtText.trim()) return;
                  setDoubts((p) => [...p, { id: `d-${Date.now()}`, author: 'You', question: doubtText, answer: 'Pending faculty review (SLA: 24 hours).', answeredBy: 'Awaiting Teacher' }]);
                  setDoubtText('');
                  pushToast('Doubt submitted to subject teacher', 'success');
                }}>
                  <MessageSquare className="h-4 w-4" /> Post
                </Button>
              </div>
            </Card>
          )}

          {activeTab === 'resources' && (
            <Card className="p-5 space-y-3">
              <h2 className="text-base font-semibold text-slate-900">Approved Learning Resources</h2>
              {[
                { name: 'TN State Physics Vol-1 Ch-2 Official Notes.pdf', size: '1.8 MB' },
                { name: 'Wheatstone Bridge Formula Sheet (Bilingual).pdf', size: '640 KB' },
                { name: 'Meter Bridge Lab Manual.pdf', size: '2.1 MB' },
              ].map((res) => (
                <div key={res.name} className="p-3 rounded-lg border border-slate-200 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <FileText className="h-4 w-4 text-blue-700" />
                    <div>
                      <p className="text-xs font-medium text-slate-900">{res.name}</p>
                      <p className="text-[11px] text-slate-500">{res.size}</p>
                    </div>
                  </div>
                  <Button size="sm" variant="outline" onClick={() => pushToast('Resource downloaded', 'success', res.name)}>
                    <Download className="h-3.5 w-3.5" /> Download
                  </Button>
                </div>
              ))}
            </Card>
          )}
        </div>

        {/* Right Completion Checklist Panel */}
        <Card className="p-4 h-fit space-y-3">
          <h3 className="text-sm font-semibold text-slate-900">Topic Completion Checklist</h3>
          <ProgressBar value={(completedChecklistCount / 5) * 100} color="green" label={`${completedChecklistCount} of 5 steps`} />
          <div className="space-y-2 pt-1">
            {[
              { key: 'overview', label: 'Read Topic Overview' },
              { key: 'video', label: 'Watch Lesson Video' },
              { key: 'simulation', label: 'Run Circuit Simulation' },
              { key: 'practice', label: 'Solve Practice Question' },
              { key: 'notes', label: 'Review / Save Notes' },
            ].map((item) => {
              const k = item.key as keyof typeof checklist;
              return (
                <label key={k} className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer p-1.5 rounded hover:bg-slate-50">
                  <input
                    type="checkbox"
                    checked={checklist[k]}
                    onChange={() => setChecklist((prev) => ({ ...prev, [k]: !prev[k] }))}
                    className="rounded border-slate-300 text-blue-700"
                  />
                  <span className={checklist[k] ? 'line-through text-slate-400' : ''}>{item.label}</span>
                </label>
              );
            })}
          </div>
          <div className="pt-2 border-t border-slate-100 text-[11px] text-slate-500">
            Note: Completing videos &amp; checklists is tracked separately from your academic mastery score.
          </div>
        </Card>
      </div>
    </div>
  );
};
