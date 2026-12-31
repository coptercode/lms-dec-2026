import React, { useState } from 'react';
import {
  CheckCircle2,
  RotateCw,
} from 'lucide-react';
import {
  FLASHCARDS_DATA,
  MISTAKE_NOTEBOOK,
  TIMETABLE_TODAY,
} from '../../data/mockData';
import { Badge, Button, Card, ProgressBar, SectionHeader } from '../ui/Primitives';
import { useLMS } from '../../context/LMSContext';

export const TimetablePage: React.FC = () => {
  const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'];
  return (
    <div className="space-y-5">
      <SectionHeader title="Timetable" subtitle="Weekly academic schedule and live class rooms" />
      <Card className="overflow-x-auto">
        <table className="w-full text-left text-xs min-w-[680px]">
          <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase">
            <tr>
              <th className="p-3.5 font-semibold">Period</th>
              {days.map((d) => <th key={d} className="p-3.5 font-semibold">{d}</th>)}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {TIMETABLE_TODAY.map((row, idx) => (
              <tr key={idx}>
                <td className="p-3.5 font-semibold tabular-nums text-slate-700 whitespace-nowrap">{row.time}</td>
                {days.map((d, dIdx) => (
                  <td key={d} className="p-3.5">
                    <div className={`p-2 rounded-lg border ${dIdx === 2 && idx === 1 ? 'bg-blue-50 border-blue-200' : 'bg-slate-50 border-slate-100'}`}>
                      <p className="font-semibold text-slate-900">{dIdx % 2 === 0 ? row.subject : TIMETABLE_TODAY[(idx + dIdx) % 4].subject}</p>
                      <p className="text-[11px] text-slate-500">{row.room}</p>
                    </div>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
};

export const AttendancePage: React.FC = () => {
  const { role, pushToast } = useLMS();
  const [students, setStudents] = useState([
    { id: '1', name: 'Kavya Subramanian', present: true },
    { id: '2', name: 'Arjun Krishnan', present: true },
    { id: '3', name: 'Nandhini R.', present: false },
    { id: '4', name: 'Siddharth M.', present: true },
    { id: '5', name: 'Deepika V.', present: true },
  ]);

  if (role === 'teacher') {
    return (
      <div className="space-y-5">
        <SectionHeader
          title="Attendance Management"
          subtitle="Class 12 · Section A · Digital register (Manual faculty entry only)"
          actions={<Button size="sm" onClick={() => pushToast('Attendance register saved', 'success')}>Save Register</Button>}
        />
        <Card className="divide-y divide-slate-100">
          {students.map((st) => (
            <div key={st.id} className="p-4 flex items-center justify-between">
              <span className="text-sm font-medium text-slate-900">{st.name}</span>
              <div className="flex gap-2">
                <Button size="sm" variant={st.present ? 'success' : 'outline'} onClick={() => setStudents((p) => p.map((x) => x.id === st.id ? { ...x, present: true } : x))}>Present</Button>
                <Button size="sm" variant={!st.present ? 'danger' : 'outline'} onClick={() => setStudents((p) => p.map((x) => x.id === st.id ? { ...x, present: false } : x))}>Absent</Button>
              </div>
            </div>
          ))}
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <SectionHeader title="Attendance Record" subtitle="Monthly subject-wise and overall school attendance" />
      <div className="grid sm:grid-cols-3 gap-4">
        <Card className="p-4"><p className="text-xs text-slate-500">Overall Attendance</p><p className="text-2xl font-semibold tabular-nums mt-1">96%</p><ProgressBar value={96} color="green" /></Card>
        <Card className="p-4"><p className="text-xs text-slate-500">Days Present</p><p className="text-2xl font-semibold tabular-nums mt-1">115 / 120</p></Card>
        <Card className="p-4"><p className="text-xs text-slate-500">Minimum Required</p><p className="text-2xl font-semibold tabular-nums mt-1">75%</p><Badge tone="green">Healthy Margin</Badge></Card>
      </div>
      <Card className="p-5">
        <h2 className="text-sm font-semibold text-slate-900 mb-3">Subject-Wise Attendance</h2>
        <div className="space-y-3">
          {[{ s: 'Physics', p: 95 }, { s: 'Mathematics', p: 97 }, { s: 'Chemistry', p: 94 }, { s: 'Computer Science', p: 98 }].map((item) => (
            <ProgressBar key={item.s} value={item.p} color="green" label={item.s} showLabel />
          ))}
        </div>
      </Card>
    </div>
  );
};

export const StudyPlannerPage: React.FC = () => {
  const [tasks, setTasks] = useState([
    { id: 1, title: "Revise KVR loop sign convention", day: 'Today · 05:30 PM', done: false },
    { id: 2, title: 'Retry Physics Ch 2 Gate Assessment (>70%)', day: 'Today · 07:00 PM', done: false },
    { id: 3, title: 'Chemistry Boron halides revision worksheet', day: 'Tomorrow · 06:00 PM', done: false },
    { id: 4, title: 'Math Vieta formulas flashcards', day: 'Completed', done: true },
  ]);
  return (
    <div className="space-y-5">
      <SectionHeader title="Study Planner" subtitle="Balanced weekly study blocks aligned to upcoming board assessments" />
      <Card className="divide-y divide-slate-100">
        {tasks.map((task) => (
          <label key={task.id} className="p-4 flex items-center justify-between gap-3 cursor-pointer hover:bg-slate-50">
            <div className="flex items-center gap-3">
              <input type="checkbox" checked={task.done} onChange={() => setTasks((p) => p.map((t) => t.id === task.id ? { ...t, done: !t.done } : t))} />
              <div>
                <p className={`text-sm font-medium ${task.done ? 'line-through text-slate-400' : 'text-slate-900'}`}>{task.title}</p>
                <p className="text-xs text-slate-500">{task.day}</p>
              </div>
            </div>
            <Badge tone={task.done ? 'green' : 'blue'}>{task.done ? 'Done' : 'Planned'}</Badge>
          </label>
        ))}
      </Card>
    </div>
  );
};

export const FlashcardsPage: React.FC = () => {
  const [idx, setIdx] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const card = FLASHCARDS_DATA[idx];
  return (
    <div className="space-y-5 max-w-2xl mx-auto">
      <SectionHeader title="Flashcards" subtitle={`Card ${idx + 1} of ${FLASHCARDS_DATA.length} · Spaced repetition review`} />
      <Card
        onClick={() => setFlipped(!flipped)}
        className="p-8 min-h-[240px] flex flex-col items-center justify-center text-center cursor-pointer hover:border-blue-400"
      >
        <Badge tone={flipped ? 'green' : 'blue'} className="mb-3">{flipped ? 'Answer' : 'Prompt'} · {card.subject}</Badge>
        <p className="text-lg font-medium text-slate-900 leading-relaxed">{flipped ? card.back : card.front}</p>
        <p className="text-xs text-slate-400 mt-5 inline-flex items-center gap-1"><RotateCw className="h-3.5 w-3.5" /> Click card to flip</p>
      </Card>
      <div className="flex justify-between">
        <Button variant="outline" disabled={idx === 0} onClick={() => { setIdx(idx - 1); setFlipped(false); }}>Previous</Button>
        <Button disabled={idx === FLASHCARDS_DATA.length - 1} onClick={() => { setIdx(idx + 1); setFlipped(false); }}>Next Card</Button>
      </div>
    </div>
  );
};

export const MistakeNotebookPage: React.FC = () => (
  <div className="space-y-5">
    <SectionHeader title="Mistake Notebook" subtitle="Automatically captured misconceptions from assessments and practice" />
    <div className="space-y-3">
      {MISTAKE_NOTEBOOK.map((m) => (
        <Card key={m.id} className="p-4 space-y-2">
          <div className="flex items-center justify-between">
            <Badge tone="slate">{m.subject} · {m.chapter}</Badge>
            <Badge tone={m.resolved ? 'green' : 'amber'}>{m.resolved ? 'Resolved' : 'Needs Revision'}</Badge>
          </div>
          <p className="text-sm font-semibold text-slate-900">{m.question}</p>
          <div className="grid sm:grid-cols-2 gap-2 text-xs">
            <div className="p-2.5 rounded bg-rose-50 border border-rose-200 text-rose-900"><strong>Your Answer:</strong> {m.yourAnswer}</div>
            <div className="p-2.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-900"><strong>Correct Concept:</strong> {m.correctAnswer}</div>
          </div>
        </Card>
      ))}
    </div>
  </div>
);

export const RevisionSchedulePage: React.FC = () => {
  const { subjects, navigate } = useLMS();
  const revTopics = subjects.flatMap((s) =>
    s.chapters.flatMap((c) => c.topics.filter((t) => t.inRevision).map((t) => ({ subject: s, chapter: c, topic: t })))
  );
  return (
    <div className="space-y-5">
      <SectionHeader title="Revision Schedule" subtitle="Topics flagged for spaced repetition prior to chapter & board exams" />
      <div className="space-y-3">
        {revTopics.map(({ subject, chapter, topic }) => (
          <Card key={topic.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <p className="text-xs text-slate-500">{subject.name} · Ch {chapter.number}: {chapter.title}</p>
              <p className="text-sm font-semibold text-slate-900">{topic.title}</p>
              <p className="text-xs text-amber-700 mt-0.5">Mastery: {topic.masteryPct}% · Due today</p>
            </div>
            <Button size="sm" onClick={() => navigate('topic_learn', { subjectId: subject.id, chapterId: chapter.id, topicId: topic.id })}>
              <CheckCircle2 className="h-3.5 w-3.5" /> Start Revision
            </Button>
          </Card>
        ))}
      </div>
    </div>
  );
};
