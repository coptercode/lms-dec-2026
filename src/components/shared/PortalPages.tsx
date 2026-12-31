import React, { useState } from 'react';
import {
  Award,
  Bell,
  BookOpen,
  CheckCircle2,
  Download,
  HelpCircle,
  MessageSquare,
  Plus,
  Search,
  Send,
  Trophy,
} from 'lucide-react';
import { useLMS } from '../../context/LMSContext';
import { Badge, Button, Card, InlineAlert, ProgressBar, SectionHeader, Tabs } from '../ui/Primitives';

/* -------------------- STUDENT: PRACTICE QUESTIONS -------------------- */
const PRACTICE_BANK = [
  {
    id: 'pr-1',
    subject: 'Physics',
    chapter: 'Current Electricity',
    difficulty: 'Medium',
    prompt: 'Two resistors of 6 Ω and 3 Ω are connected in parallel across a 12 V supply. What is the total current drawn from the battery?',
    options: ['2 A', '4 A', '6 A', '9 A'],
    correct: 2,
    explanation: 'Equivalent resistance R_p = (6×3)/(6+3) = 2 Ω. Total current I = V/R_p = 12/2 = 6 A.',
  },
  {
    id: 'pr-2',
    subject: 'Chemistry',
    chapter: 'p-Block Elements – I',
    difficulty: 'Easy',
    prompt: 'Which element exhibits a diagonal relationship with Silicon in the periodic table?',
    options: ['Carbon', 'Boron', 'Aluminium', 'Nitrogen'],
    correct: 1,
    explanation: 'Boron (Period 2, Group 13) shares similar electronegativity and covalent character with Silicon (Period 3, Group 14).',
  },
  {
    id: 'pr-3',
    subject: 'Mathematics',
    chapter: 'Theory of Equations',
    difficulty: 'Easy',
    prompt: 'For the quadratic equation x² − 9x + 20 = 0, what is the sum of its roots?',
    options: ['−9', '9', '20', '−20'],
    correct: 1,
    explanation: "By Vieta's formula, α + β = −b/a = −(−9)/1 = 9.",
  },
  {
    id: 'pr-4',
    subject: 'Computer Science',
    chapter: 'Python Structures',
    difficulty: 'Medium',
    prompt: 'Which Python data structure preserves key-value associations with O(1) average lookup time?',
    options: ['List', 'Tuple', 'Dictionary', 'String'],
    correct: 2,
    explanation: 'Dictionaries are implemented as hash tables supporting constant-time average key lookup.',
  },
];

export const PracticeQuestionsPage: React.FC = () => {
  const [subject, setSubject] = useState('All');
  const [selected, setSelected] = useState<Record<string, number>>({});
  const filtered = PRACTICE_BANK.filter((q) => subject === 'All' || q.subject === subject);
  const solvedCount = Object.keys(selected).length;

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Practice Questions"
        subtitle="Build conceptual fluency across chapters with instant explanations"
        actions={<Badge tone="primary">{solvedCount}/{PRACTICE_BANK.length} Attempted</Badge>}
      />

      <div className="flex flex-wrap gap-1.5">
        {['All', 'Physics', 'Chemistry', 'Mathematics', 'Computer Science'].map((sub) => (
          <button
            key={sub}
            onClick={() => setSubject(sub)}
            className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors ${
              subject === sub
                ? 'bg-[var(--lms-primary)] text-white border-[var(--lms-primary)]'
                : 'bg-white text-[var(--lms-muted)] border-[var(--lms-border)] hover:bg-[var(--lms-secondary)]/35'
            }`}
          >
            {sub}
          </button>
        ))}
      </div>

      <div className="space-y-4">
        {filtered.map((q, idx) => {
          const picked = selected[q.id];
          const answered = picked !== undefined;
          const isCorrect = picked === q.correct;
          return (
            <Card key={q.id} className="p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Badge tone="sand">{q.subject}</Badge>
                  <Badge tone="slate">{q.chapter}</Badge>
                </div>
                <Badge tone={q.difficulty === 'Easy' ? 'green' : 'amber'}>{q.difficulty}</Badge>
              </div>
              <p className="text-sm font-semibold text-[var(--lms-primary)]">
                {idx + 1}. {q.prompt}
              </p>
              <div className="grid sm:grid-cols-2 gap-2">
                {q.options.map((opt, optIdx) => {
                  const isPicked = picked === optIdx;
                  const tone = !answered
                    ? 'bg-white border-[var(--lms-border)] hover:bg-[var(--lms-secondary)]'
                    : optIdx === q.correct
                    ? 'bg-[#16A34A]/10 border-[#16A34A] text-[#15803d]'
                    : isPicked
                    ? 'bg-[#EF4444]/10 border-[#EF4444] text-[#b91c1c]'
                    : 'bg-[var(--lms-secondary)] border-[var(--lms-border)] text-[var(--lms-muted)]';
                  return (
                    <button
                      key={opt}
                      onClick={() => setSelected((p) => ({ ...p, [q.id]: optIdx }))}
                      className={`p-3 rounded-lg border text-left text-xs font-medium transition-colors ${tone}`}
                    >
                      {opt}
                    </button>
                  );
                })}
              </div>
              {answered && (
                <InlineAlert tone={isCorrect ? 'success' : 'warning'} title={isCorrect ? 'Correct!' : 'Review Explanation'}>
                  {q.explanation}
                </InlineAlert>
              )}
            </Card>
          );
        })}
      </div>
    </div>
  );
};

/* -------------------- STUDENT: ACHIEVEMENTS & CERTIFICATES -------------------- */
export const AchievementsCertificatesPage: React.FC = () => {
  const { user, pushToast } = useLMS();
  const [tab, setTab] = useState('achievements');

  const achievements = [
    { title: 'Consistent Learner', detail: 'Completed 12 study days in the past 2 weeks', pct: 86, status: 'In Progress' },
    { title: 'Electrostatics Distinction', detail: 'Scored 86% in Physics Chapter 1 Assessment', pct: 100, status: 'Earned' },
    { title: 'Matrix Mastery', detail: 'Scored 91% in Mathematics Chapter 1 Assessment', pct: 100, status: 'Earned' },
    { title: 'Python Structures Track', detail: 'Completed 65% of Computer Science Chapter 2', pct: 65, status: 'In Progress' },
  ];

  const certificates = [
    { id: 'CERT-2026-014', title: 'Electrostatics & Gauss Law Mastery', issued: '05 Dec 2026', board: 'TN State Board · Class 12', score: '86%' },
    { id: 'CERT-2026-011', title: 'Matrices & Determinants Excellence', issued: '28 Nov 2026', board: 'TN State Board · Class 12', score: '91%' },
    { id: 'CERT-2026-019', title: 'Functions & Data Abstraction', issued: '03 Dec 2026', board: 'TN State Board · Class 12', score: '94%' },
  ];

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Achievements & Certificates"
        subtitle={`Recognitions and verified academic milestones for ${user.name}`}
      />
      <Tabs
        tabs={[
          { id: 'achievements', label: 'Achievements & Milestones', badge: achievements.length },
          { id: 'certificates', label: 'Certificates', badge: certificates.length },
        ]}
        active={tab}
        onChange={setTab}
      />

      {tab === 'achievements' ? (
        <div className="grid sm:grid-cols-2 gap-4">
          {achievements.map((a) => (
            <Card key={a.title} className="p-5 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <div className="h-10 w-10 rounded-xl bg-[var(--lms-secondary)]/60 text-[var(--lms-primary)] flex items-center justify-center">
                    <Trophy className="h-5 w-5" />
                  </div>
                  <div>
                    <h3 className="text-sm font-semibold text-[var(--lms-primary)]">{a.title}</h3>
                    <p className="text-xs text-[var(--lms-muted)]">{a.detail}</p>
                  </div>
                </div>
                <Badge tone={a.status === 'Earned' ? 'green' : 'amber'}>{a.status}</Badge>
              </div>
              <ProgressBar value={a.pct} color={a.status === 'Earned' ? 'green' : 'primary'} label="Progress" showLabel />
            </Card>
          ))}
        </div>
      ) : (
        <div className="grid md:grid-cols-3 gap-4">
          {certificates.map((cert) => (
            <Card key={cert.id} className="p-5 flex flex-col justify-between gap-4 border-t-4 border-t-[var(--lms-primary)]">
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Award className="h-6 w-6 text-[var(--lms-primary)]" />
                  <span className="text-[11px] font-mono text-[var(--lms-muted)]">{cert.id}</span>
                </div>
                <h3 className="text-sm font-semibold text-[var(--lms-primary)]">{cert.title}</h3>
                <p className="text-xs text-[var(--lms-muted)]">{cert.board}</p>
                <div className="flex items-center justify-between text-xs pt-1">
                  <span className="text-[var(--lms-muted)]">Issued {cert.issued}</span>
                  <Badge tone="green">Score {cert.score}</Badge>
                </div>
              </div>
              <Button size="sm" variant="outline" className="w-full" onClick={() => pushToast(`Certificate ${cert.id} prepared for download`, 'success')}>
                <Download className="h-3.5 w-3.5" /> Download PDF
              </Button>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
};

/* -------------------- TEACHER: STUDENT DOUBTS -------------------- */
export const TeacherDoubtsPage: React.FC = () => {
  const { pushToast } = useLMS();
  const [replyMap, setReplyMap] = useState<Record<string, string>>({});
  const [doubts, setDoubts] = useState([
    {
      id: 'd-101',
      student: 'Kavya Subramanian · 12-A',
      topic: 'Physics · Kirchhoff’s Voltage Rule',
      question: 'Why do we take −IR when traversing a resistor in the direction of current?',
      status: 'Open',
      reply: '',
    },
    {
      id: 'd-102',
      student: 'Arjun Krishnan · 12-A',
      topic: 'Physics · Wheatstone Bridge',
      question: 'Does swapping the battery and galvanometer preserve the balance ratio?',
      status: 'Answered',
      reply: 'Yes — the balance ratio P/Q = R/S stays unchanged because the nodes satisfy the same potential condition.',
    },
  ]);

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Student Doubts"
        subtitle="Respond to chapter-linked student questions and mark verified explanations"
      />
      <div className="space-y-3">
        {doubts.map((d) => (
          <Card key={d.id} className="p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <MessageSquare className="h-4 w-4 text-[var(--lms-primary)]" />
                <span className="text-xs font-semibold text-[var(--lms-primary)]">{d.student}</span>
                <Badge tone="sand">{d.topic}</Badge>
              </div>
              <Badge tone={d.status === 'Answered' ? 'green' : 'amber'}>{d.status}</Badge>
            </div>
            <p className="text-sm text-[var(--lms-primary)]">{d.question}</p>
            {d.reply ? (
              <div className="p-3 rounded-lg bg-[#16A34A]/8 border border-[#16A34A]/25 text-xs text-[var(--lms-primary)]">
                <strong>Faculty Reply:</strong> {d.reply}
              </div>
            ) : (
              <div className="flex gap-2">
                <input
                  value={replyMap[d.id] || ''}
                  onChange={(e) => setReplyMap((p) => ({ ...p, [d.id]: e.target.value }))}
                  placeholder="Write a clear explanation..."
                  className="flex-1 px-3 py-2 text-xs border border-[var(--lms-border)] rounded-lg"
                />
                <Button
                  size="sm"
                  onClick={() => {
                    const txt = (replyMap[d.id] || '').trim();
                    if (!txt) return;
                    setDoubts((prev) => prev.map((x) => (x.id === d.id ? { ...x, reply: txt, status: 'Answered' } : x)));
                    pushToast('Reply posted to student', 'success');
                  }}
                >
                  <Send className="h-3.5 w-3.5" /> Reply
                </Button>
              </div>
            )}
          </Card>
        ))}
      </div>
    </div>
  );
};

/* -------------------- TEACHER / ADMIN: ANNOUNCEMENTS -------------------- */
export const AnnouncementsPage: React.FC = () => {
  const { pushToast } = useLMS();
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [audience, setAudience] = useState('Class 12 · Section A');
  const [items, setItems] = useState([
    { id: 'an-1', title: 'Half-Yearly Practical Schedule Published', body: 'Physics and Chemistry laboratory assessments start on 18 Jan 2027.', audience: 'All Classes 11–12', date: '29 Dec 2026' },
    { id: 'an-2', title: 'Remedial Physics Session — Kirchhoff’s Rules', body: 'Extra problem-solving session scheduled for Thursday at 3:30 PM in Room 204.', audience: 'Class 12 · Section A', date: '27 Dec 2026' },
  ]);

  return (
    <div className="space-y-5">
      <SectionHeader title="Announcements" subtitle="Broadcast verified academic notices to students, classes, and guardians" />
      <Card className="p-5 space-y-3">
        <h2 className="text-sm font-semibold text-[var(--lms-primary)] flex items-center gap-2">
          <Plus className="h-4 w-4 text-[var(--lms-primary)]" /> New Announcement
        </h2>
        <div className="grid sm:grid-cols-2 gap-3">
          <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Announcement title" className="px-3 py-2 text-sm border border-[var(--lms-border)] rounded-lg" />
          <select value={audience} onChange={(e) => setAudience(e.target.value)} className="px-3 py-2 text-sm border border-[var(--lms-border)] rounded-lg bg-white">
            <option>Class 12 · Section A</option>
            <option>All Classes 11–12</option>
            <option>Students &amp; Guardians</option>
          </select>
        </div>
        <textarea rows={2} value={body} onChange={(e) => setBody(e.target.value)} placeholder="Write announcement message..." className="w-full px-3 py-2 text-sm border border-[var(--lms-border)] rounded-lg" />
        <Button
          size="sm"
          onClick={() => {
            if (!title.trim() || !body.trim()) return;
            setItems((p) => [{ id: `an-${Date.now()}`, title, body, audience, date: 'Today' }, ...p]);
            setTitle('');
            setBody('');
            pushToast('Announcement published', 'success');
          }}
        >
          <Bell className="h-3.5 w-3.5" /> Publish Announcement
        </Button>
      </Card>

      <div className="space-y-3">
        {items.map((item) => (
          <Card key={item.id} className="p-4 space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-[var(--lms-primary)]">{item.title}</h3>
              <span className="text-[11px] text-[var(--lms-muted)]">{item.date}</span>
            </div>
            <p className="text-xs text-[var(--lms-muted)] leading-relaxed">{item.body}</p>
            <Badge tone="sand">{item.audience}</Badge>
          </Card>
        ))}
      </div>
    </div>
  );
};

/* -------------------- SUPPORT: KNOWLEDGE BASE -------------------- */
const KB_ARTICLES = [
  { id: 'kb-1', category: 'Progression Policy', title: 'Understanding the >70% Chapter Unlock Threshold', summary: 'Students must score strictly above 70% to automatically unlock the next chapter. Faculty overrides unlock access without changing the original assessment mark.' },
  { id: 'kb-2', category: 'Account Access', title: 'Linking Multiple Wards to a Guardian Account', summary: 'School Administrators can verify guardian OTP linkage so parents view all authorized wards across TN State Board, CBSE, ICSE, or ISC.' },
  { id: 'kb-3', category: 'Video Studio', title: 'Mandatory Human Review Before Publishing Videos', summary: 'AI-generated concept videos stay locked from student view until a subject reviewer approves citations, equations, and bilingual captions.' },
  { id: 'kb-4', category: 'Privacy & Security', title: 'Support Access Approval & PII Masking', summary: 'Support agents view masked emails and phone numbers by default and must obtain time-boxed administrator approval before inspecting tenant details.' },
];

export const KnowledgeBasePage: React.FC = () => {
  const [query, setQuery] = useState('');
  const filtered = KB_ARTICLES.filter(
    (a) =>
      !query.trim() ||
      a.title.toLowerCase().includes(query.toLowerCase()) ||
      a.category.toLowerCase().includes(query.toLowerCase()) ||
      a.summary.toLowerCase().includes(query.toLowerCase())
  );

  return (
    <div className="space-y-5">
      <SectionHeader title="Support Knowledge Base" subtitle="Categorized guides, policy references, and troubleshooting procedures" />
      <div className="relative max-w-lg">
        <Search className="h-4 w-4 text-[var(--lms-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search policies, guides, or issue categories..."
          className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-[var(--lms-border)] rounded-lg"
        />
      </div>
      <div className="grid md:grid-cols-2 gap-4">
        {filtered.map((art) => (
          <Card key={art.id} className="p-5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <Badge tone="primary">{art.category}</Badge>
              <HelpCircle className="h-4 w-4 text-[var(--lms-muted)]" />
            </div>
            <h3 className="text-sm font-semibold text-[var(--lms-primary)] flex items-center gap-1.5">
              <BookOpen className="h-4 w-4 text-[var(--lms-primary)] shrink-0" /> {art.title}
            </h3>
            <p className="text-xs text-[var(--lms-muted)] leading-relaxed">{art.summary}</p>
            <div className="pt-1 flex items-center gap-1 text-[11px] font-medium text-[#16A34A]">
              <CheckCircle2 className="h-3.5 w-3.5" /> Verified LMS Policy Article
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
};
