import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  ClipboardCheck,
  Plus,
  Send,
  Users,
  X,
} from 'lucide-react';
import type {
  AssignmentItem,
  AttendanceStatus,
  MessageThread,
  StudentRosterEntry,
  SubjectCourse,
  TeacherSubmissionQueueItem,
} from '@lms/shared';
import { ACCENT_STYLES, TERM_PROGRESS_TREND } from '../data/seedData';
import { AttendanceDonut, SmoothTrendChart } from './Charts';
import { FlatAvatar } from './Illustrations';

interface TeacherPortalProps {
  activeView: string;
  onViewChange: (v: string) => void;
  subjects: SubjectCourse[];
  assignments: AssignmentItem[];
  roster: StudentRosterEntry[];
  gradingQueue: TeacherSubmissionQueueItem[];
  messages: MessageThread[];
  activeThreadId: string | null;
  onSelectThread: (id: string) => void;
  onSendMessage: (threadId: string, text: string) => void;
  onUpdateAttendance: (studentId: string, status: AttendanceStatus) => void;
  onSaveGrade: (
    queueId: string,
    scores: { accuracy: number; reasoning: number; clarity: number },
    feedback: string
  ) => void;
  onCreateAssignment: (payload: Omit<AssignmentItem, 'id' | 'status'>) => void;
}

const ATTENDANCE_OPTIONS: { value: AttendanceStatus; label: string; activeCls: string }[] = [
  { value: 'present', label: 'Present', activeCls: 'bg-[#55B3A7] text-white' },
  { value: 'late', label: 'Late', activeCls: 'bg-[#F5BD08] text-[#19162F]' },
  { value: 'excused', label: 'Excused', activeCls: 'bg-[#F5B5BE] text-[#19162F]' },
  { value: 'absent', label: 'Absent', activeCls: 'bg-[#FF7163] text-white' },
];

export const TeacherPortal: React.FC<TeacherPortalProps> = ({
  activeView,
  onViewChange,
  subjects,
  assignments,
  roster,
  gradingQueue,
  messages,
  activeThreadId,
  onSelectThread,
  onSendMessage,
  onUpdateAttendance,
  onSaveGrade,
  onCreateAssignment,
}) => {
  const [selectedQueueId, setSelectedQueueId] = useState<string>(gradingQueue[0]?.id || '');
  const [rubricAccuracy, setRubricAccuracy] = useState<number>(gradingQueue[0]?.rubricScores.accuracy ?? 9);
  const [rubricReasoning, setRubricReasoning] = useState<number>(gradingQueue[0]?.rubricScores.reasoning ?? 9);
  const [rubricClarity, setRubricClarity] = useState<number>(gradingQueue[0]?.rubricScores.clarity ?? 9);
  const [gradeFeedback, setGradeFeedback] = useState<string>(gradingQueue[0]?.feedback ?? '');

  const [createOpen, setCreateOpen] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newSubjectId, setNewSubjectId] = useState(subjects[0]?.id || 'math');
  const [newType, setNewType] = useState<AssignmentItem['type']>('Problem Set');
  const [newDue, setNewDue] = useState('Next Friday');
  const [newPoints, setNewPoints] = useState(30);
  const [newDesc, setNewDesc] = useState('');

  const [rosterSearch, setRosterSearch] = useState('');
  const [draftMsg, setDraftMsg] = useState('');

  const pendingReviews = gradingQueue.filter((g) => g.status === 'awaiting-review');
  const classAvg = Math.round(
    roster.reduce((sum, s) => sum + s.averageScore, 0) / Math.max(roster.length, 1)
  );

  const attendanceCounts = useMemo(() => {
    return roster.reduce(
      (acc, r) => {
        acc[r.todayAttendance] += 1;
        return acc;
      },
      { present: 0, late: 0, excused: 0, absent: 0 }
    );
  }, [roster]);

  const activeQueueItem = gradingQueue.find((g) => g.id === selectedQueueId) || gradingQueue[0];

  const selectQueueItem = (item: TeacherSubmissionQueueItem) => {
    setSelectedQueueId(item.id);
    setRubricAccuracy(item.rubricScores.accuracy);
    setRubricReasoning(item.rubricScores.reasoning);
    setRubricClarity(item.rubricScores.clarity);
    setGradeFeedback(item.feedback);
  };

  const getSubject = (id: string) => subjects.find((s) => s.id === id);

  const renderCreateModal = () =>
    createOpen && (
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#19162F]/45 backdrop-blur-[2px]">
        <div
          className="bg-white rounded-3xl w-full max-w-lg shadow-2xl overflow-hidden"
          role="dialog"
          aria-modal="true"
        >
          <div className="px-6 py-5 border-b border-[#19162F]/[0.07] flex items-center justify-between">
            <h2 className="text-[18px] font-bold text-[#19162F]">Create New Assignment</h2>
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="w-9 h-9 rounded-xl bg-[#F8F9FA] flex items-center justify-center text-[#5A5770] cursor-pointer"
              aria-label="Close modal"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!newTitle.trim()) return;
              onCreateAssignment({
                subjectId: newSubjectId,
                title: newTitle.trim(),
                description: newDesc.trim() || 'Complete the assigned worksheet and upload summary notes.',
                dueDate: newDue.trim() || 'Next Friday',
                points: Number(newPoints) || 25,
                type: newType,
              });
              setNewTitle('');
              setNewDesc('');
              setCreateOpen(false);
            }}
            className="p-6 space-y-4"
          >
            <div>
              <label htmlFor="asg-title" className="block text-[13px] font-medium text-[#19162F] mb-1">
                Assignment title
              </label>
              <input
                id="asg-title"
                required
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="e.g., Triangle Congruence Exit Ticket"
                className="w-full h-11 px-4 rounded-2xl border border-[#19162F]/[0.1] text-[14px] focus:outline-none focus:border-[#55B3A7]"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="asg-subject" className="block text-[13px] font-medium text-[#19162F] mb-1">
                  Subject
                </label>
                <select
                  id="asg-subject"
                  value={newSubjectId}
                  onChange={(e) => setNewSubjectId(e.target.value)}
                  className="w-full h-11 px-3 rounded-2xl border border-[#19162F]/[0.1] text-[14px] bg-white focus:outline-none focus:border-[#55B3A7]"
                >
                  {subjects.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.shortTitle}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="asg-type" className="block text-[13px] font-medium text-[#19162F] mb-1">
                  Format
                </label>
                <select
                  id="asg-type"
                  value={newType}
                  onChange={(e) => setNewType(e.target.value as AssignmentItem['type'])}
                  className="w-full h-11 px-3 rounded-2xl border border-[#19162F]/[0.1] text-[14px] bg-white focus:outline-none focus:border-[#55B3A7]"
                >
                  {(['Problem Set', 'Worksheet', 'Lab Report', 'Essay', 'Project'] as const).map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="asg-due" className="block text-[13px] font-medium text-[#19162F] mb-1">
                  Due date
                </label>
                <input
                  id="asg-due"
                  value={newDue}
                  onChange={(e) => setNewDue(e.target.value)}
                  className="w-full h-11 px-4 rounded-2xl border border-[#19162F]/[0.1] text-[14px] focus:outline-none focus:border-[#55B3A7]"
                />
              </div>
              <div>
                <label htmlFor="asg-points" className="block text-[13px] font-medium text-[#19162F] mb-1">
                  Points
                </label>
                <input
                  id="asg-points"
                  type="number"
                  min={5}
                  max={100}
                  value={newPoints}
                  onChange={(e) => setNewPoints(Number(e.target.value))}
                  className="w-full h-11 px-4 rounded-2xl border border-[#19162F]/[0.1] text-[14px] tabular-nums focus:outline-none focus:border-[#55B3A7]"
                />
              </div>
            </div>

            <div>
              <label htmlFor="asg-desc" className="block text-[13px] font-medium text-[#19162F] mb-1">
                Instructions
              </label>
              <textarea
                id="asg-desc"
                rows={3}
                value={newDesc}
                onChange={(e) => setNewDesc(e.target.value)}
                placeholder="Outline expectations and submission guidelines..."
                className="w-full rounded-2xl border border-[#19162F]/[0.1] p-3.5 text-[14px] focus:outline-none focus:border-[#55B3A7]"
              />
            </div>

            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="px-4 py-2.5 rounded-2xl bg-[#F8F9FA] text-[#5A5770] text-[14px] font-medium cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-5 py-2.5 rounded-2xl bg-[#55B3A7] text-white text-[14px] font-semibold hover:bg-[#257369] cursor-pointer"
              >
                Publish Assignment
              </button>
            </div>
          </form>
        </div>
      </div>
    );

  // Overview
  if (activeView === 'overview') {
    return (
      <div className="space-y-6">
        {/* Clean professional teal header banner */}
        <section className="rounded-3xl bg-[#55B3A7] p-7 sm:p-8 text-white flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="space-y-2 max-w-2xl">
            <p className="text-[13px] font-medium text-white/90">
              Teacher Portal · Grade 9A Homeroom · Room 204
            </p>
            <h1 className="text-[26px] sm:text-[32px] font-bold tracking-tight">
              Good morning, Ms. Rivera
            </h1>
            <p className="text-[15px] text-white/92">
              {pendingReviews.length} student submissions are ready for grading today, and {attendanceCounts.present} of {roster.length} students are marked present.
            </p>
          </div>
          <div className="flex flex-wrap gap-3 shrink-0">
            <button
              type="button"
              onClick={() => onViewChange('grading')}
              className="px-5 py-2.5 rounded-2xl bg-[#19162F] text-white text-[14px] font-semibold hover:bg-[#2A2648] cursor-pointer whitespace-nowrap"
            >
              Open Grading Queue
            </button>
            <button
              type="button"
              onClick={() => setCreateOpen(true)}
              className="px-4 py-2.5 rounded-2xl bg-white text-[#1F6A61] text-[14px] font-semibold inline-flex items-center gap-1.5 hover:bg-[#EBF6F4] cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              New Assignment
            </button>
          </div>
        </section>

        {/* KPI Cards */}
        <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {[
            { label: 'Class average', value: `${classAvg}%`, sub: 'Up 3% since November', bg: '#FFFFFF' },
            { label: 'Pending grading', value: String(pendingReviews.length), sub: 'Essays, labs & sets', bg: '#FFF1EF' },
            { label: 'Active students', value: String(roster.length), sub: 'Grade 9A section', bg: '#FFFFFF' },
            { label: 'Today present', value: `${attendanceCounts.present}/${roster.length}`, sub: 'Morning roll call', bg: '#EBF6F4' },
          ].map((k) => (
            <div
              key={k.label}
              className="rounded-[20px] p-5 border border-[#19162F]/[0.06] shadow-[0_4px_18px_-4px_rgba(25,22,47,0.04)]"
              style={{ backgroundColor: k.bg }}
            >
              <p className="text-[13px] font-medium text-[#5A5770]">{k.label}</p>
              <p className="text-[30px] font-bold text-[#19162F] tabular-nums mt-1 leading-none">
                {k.value}
              </p>
              <p className="text-[12px] text-[#5A5770] mt-2">{k.sub}</p>
            </div>
          ))}
        </section>

        <section className="grid grid-cols-1 xl:grid-cols-3 gap-6">
          <div className="lms-card p-6 xl:col-span-2">
            <h2 className="text-[18px] font-semibold text-[#19162F] mb-1">Class Performance Trend</h2>
            <p className="text-[13px] text-[#5A5770] mb-4">
              Monthly grade average across Mathematics and core assessments
            </p>
            <SmoothTrendChart
              data={TERM_PROGRESS_TREND.map((d) => ({
                label: d.label,
                primary: d.classAvg,
                secondary: d.studentAvg,
              }))}
              primaryLabel="Section 9A average"
              secondaryLabel="Top quartile average"
            />
          </div>

          <div className="lms-card p-6 flex flex-col justify-between gap-4">
            <div>
              <h2 className="text-[18px] font-semibold text-[#19162F]">Today&apos;s Attendance</h2>
              <p className="text-[13px] text-[#5A5770] mt-0.5">Live Grade 9A roll call</p>
            </div>
            <AttendanceDonut
              present={attendanceCounts.present}
              late={attendanceCounts.late}
              excused={attendanceCounts.excused}
              absent={attendanceCounts.absent}
              label="Present"
            />
            <button
              type="button"
              onClick={() => onViewChange('attendance')}
              className="text-[13px] font-medium text-[#257369] hover:underline self-start cursor-pointer"
            >
              Update roll call
            </button>
          </div>
        </section>

        <section className="lms-card p-6 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-[18px] font-semibold text-[#19162F]">Grading Queue Preview</h2>
            <button
              type="button"
              onClick={() => onViewChange('grading')}
              className="text-[13px] font-medium text-[#257369] hover:underline cursor-pointer"
            >
              Review all ({gradingQueue.length})
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[13px] min-w-[600px]">
              <thead>
                <tr className="border-b border-[#19162F]/[0.08] text-[#5A5770]">
                  <th className="py-2.5 pr-4 font-medium">Student</th>
                  <th className="py-2.5 px-3 font-medium">Assignment</th>
                  <th className="py-2.5 px-3 font-medium">Submitted</th>
                  <th className="py-2.5 px-3 font-medium">Status</th>
                  <th className="py-2.5 pl-3 text-right font-medium">Action</th>
                </tr>
              </thead>
              <tbody>
                {gradingQueue.map((item) => (
                  <tr key={item.id} className="border-b border-[#19162F]/[0.05] last:border-0 hover:bg-[#F8F9FA]">
                    <td className="py-3 pr-4 font-semibold text-[#19162F]">{item.studentName}</td>
                    <td className="py-3 px-3 text-[#45425A]">{item.assignmentTitle}</td>
                    <td className="py-3 px-3 text-[#5A5770] tabular-nums">{item.submittedAt}</td>
                    <td className="py-3 px-3">
                      <span
                        className={`text-[12px] font-semibold ${
                          item.status === 'graded' ? 'text-[#1F6A61]' : 'text-[#B83428]'
                        }`}
                      >
                        {item.status === 'graded' ? 'Graded' : 'Needs Review'}
                      </span>
                    </td>
                    <td className="py-3 pl-3 text-right">
                      <button
                        type="button"
                        onClick={() => {
                          selectQueueItem(item);
                          onViewChange('grading');
                        }}
                        className="text-[13px] font-semibold text-[#257369] hover:underline cursor-pointer"
                      >
                        {item.status === 'graded' ? 'Edit Grade' : 'Grade'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {renderCreateModal()}
      </div>
    );
  }

  // Grading Queue View
  if (activeView === 'grading') {
    const totalScore = rubricAccuracy + rubricReasoning + rubricClarity;
    const clampedTotal = Math.min(totalScore, activeQueueItem?.maxScore ?? 30);

    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-[26px] font-bold text-[#19162F]">Grading Queue</h1>
          <p className="text-[14px] text-[#5A5770] mt-1">
            Score submissions using the three-part rubric and send constructive feedback directly to students.
          </p>
        </div>

        <div className="grid grid-cols-1 xl:grid-cols-3 gap-6 items-start">
          <div className="space-y-3">
            {gradingQueue.map((item) => {
              const isSel = activeQueueItem?.id === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => selectQueueItem(item)}
                  className={`w-full text-left p-4 rounded-2xl border transition-all cursor-pointer ${
                    isSel
                      ? 'bg-[#EBF6F4] border-[#55B3A7]'
                      : 'bg-white border-[#19162F]/[0.06] hover:border-[#55B3A7]/40'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[14px] font-semibold text-[#19162F]">
                      {item.studentName}
                    </span>
                    <span
                      className={`text-[12px] font-semibold ${
                        item.status === 'graded' ? 'text-[#1F6A61]' : 'text-[#B83428]'
                      }`}
                    >
                      {item.status === 'graded' ? 'Graded' : 'Review'}
                    </span>
                  </div>
                  <p className="text-[13px] text-[#45425A] mt-1 leading-snug">
                    {item.assignmentTitle}
                  </p>
                  <p className="text-[11px] text-[#5A5770] mt-1.5 tabular-nums">{item.submittedAt}</p>
                </button>
              );
            })}
          </div>

          {activeQueueItem && (
            <div className="xl:col-span-2 lms-card p-6 sm:p-7 space-y-6">
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#19162F]/[0.06] pb-4">
                <div>
                  <p className="text-[12px] font-medium text-[#257369]">
                    {getSubject(activeQueueItem.subjectId)?.shortTitle} · Submitted {activeQueueItem.submittedAt}
                  </p>
                  <h2 className="text-[20px] font-bold text-[#19162F] mt-1">
                    {activeQueueItem.assignmentTitle}
                  </h2>
                  <p className="text-[14px] text-[#5A5770] mt-0.5">Student: {activeQueueItem.studentName}</p>
                </div>
                <div className="text-right">
                  <p className="text-[12px] text-[#5A5770]">Rubric total</p>
                  <p className="text-[26px] font-bold text-[#19162F] tabular-nums">
                    {clampedTotal} / {activeQueueItem.maxScore}
                  </p>
                </div>
              </div>

              <div className="rounded-2xl bg-[#F8F9FA] p-4">
                <p className="text-[12px] font-semibold text-[#5A5770] mb-1">Submission summary</p>
                <p className="text-[14px] text-[#19162F] leading-relaxed">
                  {activeQueueItem.workSummary}
                </p>
              </div>

              <div className="space-y-4">
                {[
                  { label: 'Concept accuracy', val: rubricAccuracy, setter: setRubricAccuracy, max: Math.ceil(activeQueueItem.maxScore / 3) },
                  { label: 'Reasoning & evidence', val: rubricReasoning, setter: setRubricReasoning, max: Math.ceil(activeQueueItem.maxScore / 3) },
                  { label: 'Clarity & presentation', val: rubricClarity, setter: setRubricClarity, max: Math.ceil(activeQueueItem.maxScore / 3) },
                ].map((crit) => (
                  <div key={crit.label} className="space-y-1.5">
                    <div className="flex justify-between text-[13px]">
                      <label className="font-medium text-[#19162F]">{crit.label}</label>
                      <span className="font-semibold text-[#1F6A61] tabular-nums">
                        {crit.val} / {crit.max} pts
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={crit.max}
                      value={Math.min(crit.val, crit.max)}
                      onChange={(e) => crit.setter(Number(e.target.value))}
                      className="w-full accent-[#55B3A7] cursor-pointer"
                    />
                  </div>
                ))}
              </div>

              <div>
                <label htmlFor="teacher-feedback" className="block text-[13px] font-medium text-[#19162F] mb-1.5">
                  Written feedback
                </label>
                <textarea
                  id="teacher-feedback"
                  rows={3}
                  value={gradeFeedback}
                  onChange={(e) => setGradeFeedback(e.target.value)}
                  placeholder="Share specific praise and one clear suggestion for growth..."
                  className="w-full rounded-2xl border border-[#19162F]/[0.1] p-3.5 text-[14px] focus:outline-none focus:border-[#55B3A7]"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-1">
                <button
                  type="button"
                  onClick={() =>
                    onSaveGrade(
                      activeQueueItem.id,
                      {
                        accuracy: rubricAccuracy,
                        reasoning: rubricReasoning,
                        clarity: rubricClarity,
                      },
                      gradeFeedback.trim() || 'Well-structured work. Keep up the thoughtful effort!'
                    )
                  }
                  className="px-6 py-2.5 rounded-2xl bg-[#55B3A7] text-white text-[14px] font-semibold inline-flex items-center gap-2 hover:bg-[#257369] transition-colors cursor-pointer"
                >
                  <ClipboardCheck className="w-4 h-4" />
                  Save & Publish Grade
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  // Attendance View
  if (activeView === 'attendance') {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-[26px] font-bold text-[#19162F]">Attendance Roll Call</h1>
          <p className="text-[14px] text-[#5A5770] mt-1">
            Mark today&apos;s attendance for Grade 9A Homeroom. Changes update summaries immediately.
          </p>
        </div>

        <div className="lms-card p-6 overflow-x-auto">
          <table className="w-full text-left text-[14px] min-w-[680px]">
            <thead>
              <tr className="border-b border-[#19162F]/[0.08] text-[13px] text-[#5A5770]">
                <th className="py-3 pr-4 font-medium">Student</th>
                <th className="py-3 px-3 font-medium">Term rate</th>
                <th className="py-3 pl-3 font-medium text-right">Today&apos;s status</th>
              </tr>
            </thead>
            <tbody>
              {roster.map((st) => (
                <tr key={st.id} className="border-b border-[#19162F]/[0.05] last:border-0">
                  <td className="py-3.5 pr-4">
                    <p className="font-semibold text-[#19162F]">{st.name}</p>
                    <p className="text-[12px] text-[#5A5770]">{st.email}</p>
                  </td>
                  <td className="py-3.5 px-3 font-semibold text-[#19162F] tabular-nums">
                    {st.attendanceRate}%
                  </td>
                  <td className="py-3.5 pl-3">
                    <div className="flex items-center justify-end gap-1.5">
                      {ATTENDANCE_OPTIONS.map((opt) => {
                        const active = st.todayAttendance === opt.value;
                        return (
                          <button
                            key={opt.value}
                            type="button"
                            onClick={() => onUpdateAttendance(st.id, opt.value)}
                            className={`px-3 py-1.5 rounded-xl text-[12px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                              active ? opt.activeCls : 'bg-[#F4F6F8] text-[#5A5770] hover:text-[#19162F]'
                            }`}
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  // Assignments View
  if (activeView === 'assignments') {
    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-[26px] font-bold text-[#19162F]">Manage Assignments</h1>
            <p className="text-[14px] text-[#5A5770] mt-1">
              Assignments published here appear immediately in the Student Portal.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="px-5 py-2.5 rounded-2xl bg-[#55B3A7] text-white text-[14px] font-semibold inline-flex items-center gap-2 hover:bg-[#257369] cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Create Assignment
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {assignments.map((a) => {
            const subj = getSubject(a.subjectId);
            const accent = subj ? ACCENT_STYLES[subj.accent] : ACCENT_STYLES.teal;
            return (
              <div key={a.id} className="lms-card p-6 space-y-3">
                <div className="flex items-center justify-between text-[12px] font-medium">
                  <span style={{ color: accent.text }}>{subj?.shortTitle} · {a.type}</span>
                  <span className="text-[#5A5770] tabular-nums">{a.points} pts</span>
                </div>
                <h2 className="text-[17px] font-semibold text-[#19162F]">{a.title}</h2>
                <p className="text-[13px] text-[#5A5770] leading-relaxed">{a.description}</p>
                <div className="pt-3 border-t border-[#19162F]/[0.06] flex items-center justify-between text-[13px] text-[#5A5770]">
                  <span>Due {a.dueDate}</span>
                  <span className="inline-flex items-center gap-1.5 font-medium text-[#1F6A61]">
                    <CheckCircle2 className="w-4 h-4" />
                    Published
                  </span>
                </div>
              </div>
            );
          })}
        </div>

        {renderCreateModal()}
      </div>
    );
  }

  // Class Roster View
  if (activeView === 'students') {
    const filteredRoster = roster.filter(
      (s) =>
        s.name.toLowerCase().includes(rosterSearch.toLowerCase()) ||
        s.email.toLowerCase().includes(rosterSearch.toLowerCase())
    );
    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-[26px] font-bold text-[#19162F]">Class Roster</h1>
            <p className="text-[14px] text-[#5A5770] mt-1">
              Academic progress and attendance summary for Grade 9A.
            </p>
          </div>
          <input
            type="search"
            value={rosterSearch}
            onChange={(e) => setRosterSearch(e.target.value)}
            placeholder="Filter students..."
            className="h-10 px-4 rounded-full bg-white border border-[#19162F]/[0.08] text-[13px] w-64 focus:outline-none focus:border-[#55B3A7]"
          />
        </div>

        <div className="lms-card p-6 overflow-x-auto">
          <table className="w-full text-left text-[13px] min-w-[680px]">
            <thead>
              <tr className="border-b border-[#19162F]/[0.08] text-[#5A5770]">
                <th className="py-3 pr-4 font-medium">Student</th>
                <th className="py-3 px-3 font-medium">Homeroom</th>
                <th className="py-3 px-3 font-medium text-right">Average Score</th>
                <th className="py-3 px-3 font-medium text-right">Attendance</th>
                <th className="py-3 pl-3 font-medium text-right">Assignments</th>
              </tr>
            </thead>
            <tbody>
              {filteredRoster.map((st) => (
                <tr key={st.id} className="border-b border-[#19162F]/[0.05] last:border-0 hover:bg-[#F8F9FA]">
                  <td className="py-3.5 pr-4">
                    <p className="font-semibold text-[#19162F]">{st.name}</p>
                    <p className="text-[12px] text-[#5A5770]">{st.email}</p>
                  </td>
                  <td className="py-3.5 px-3 text-[#45425A]">{st.homeroom}</td>
                  <td className="py-3.5 px-3 text-right font-semibold text-[#19162F] tabular-nums">
                    {st.averageScore}%
                  </td>
                  <td className="py-3.5 px-3 text-right font-semibold text-[#1F6A61] tabular-nums">
                    {st.attendanceRate}%
                  </td>
                  <td className="py-3.5 pl-3 text-right text-[#45425A] tabular-nums">
                    {st.assignmentsCompleted}/{st.assignmentsTotal}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {filteredRoster.length === 0 && (
            <div className="py-10 text-center text-[#5A5770] flex flex-col items-center gap-2">
              <Users className="w-6 h-6" />
              No students match your filter.
            </div>
          )}
        </div>
      </div>
    );
  }

  // Messages View
  const activeThread = messages.find((m) => m.id === activeThreadId) || messages[0];
  return (
    <div className="space-y-6">
      <h1 className="text-[26px] font-bold text-[#19162F]">Student & Family Messages</h1>
      <div className="lms-card overflow-hidden grid grid-cols-1 md:grid-cols-3 min-h-[460px]">
        <div className="border-b md:border-b-0 md:border-r border-[#19162F]/[0.07] p-3 space-y-1.5">
          {messages.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => onSelectThread(t.id)}
              className={`w-full p-3.5 rounded-2xl flex items-center gap-3 text-left cursor-pointer ${
                activeThread?.id === t.id ? 'bg-[#EBF6F4]' : 'hover:bg-[#F8F9FA]'
              }`}
            >
              <FlatAvatar avatarKey={t.avatarKey} size="sm" />
              <div className="min-w-0">
                <p className="text-[14px] font-semibold text-[#19162F] truncate">{t.participantName}</p>
                <p className="text-[12px] text-[#5A5770] truncate">{t.subjectTag}</p>
              </div>
            </button>
          ))}
        </div>
        {activeThread && (
          <div className="md:col-span-2 flex flex-col">
            <div className="px-6 py-4 border-b border-[#19162F]/[0.06]">
              <p className="text-[15px] font-semibold text-[#19162F]">{activeThread.participantName}</p>
              <p className="text-[12px] text-[#5A5770]">{activeThread.subjectTag}</p>
            </div>
            <div className="flex-1 p-6 space-y-3 overflow-y-auto lms-scrollbar max-h-[340px]">
              {activeThread.messages.map((msg) => (
                <div
                  key={msg.id}
                  className={`max-w-[82%] px-4 py-3 rounded-2xl text-[14px] ${
                    msg.isSelf ? 'bg-[#F4F6F8] text-[#19162F]' : 'bg-[#55B3A7] text-white ml-auto'
                  }`}
                >
                  {msg.text}
                </div>
              ))}
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!draftMsg.trim()) return;
                onSendMessage(activeThread.id, draftMsg.trim());
                setDraftMsg('');
              }}
              className="p-4 border-t border-[#19162F]/[0.06] flex gap-3"
            >
              <input
                type="text"
                value={draftMsg}
                onChange={(e) => setDraftMsg(e.target.value)}
                placeholder="Write a reply..."
                className="flex-1 h-11 px-4 rounded-2xl bg-[#F8F9FA] border border-[#19162F]/[0.08] text-[14px] focus:outline-none focus:border-[#55B3A7]"
              />
              <button
                type="submit"
                className="h-11 px-5 rounded-2xl bg-[#55B3A7] text-white text-[14px] font-semibold inline-flex items-center gap-2 cursor-pointer"
              >
                <Send className="w-4 h-4" />
                Send
              </button>
            </form>
          </div>
        )}
      </div>
    </div>
  );
};
