import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  Award,
  BookOpen,
  CalendarDays,
  CheckCircle2,
  Clock,
  Send,
  X,
} from 'lucide-react';
import type {
  AssessmentItem,
  AssignmentItem,
  AttendanceRecord,
  ChapterLesson,
  MessageThread,
  SubjectCourse,
  TeacherProfile,
} from '@lms/shared';
import {
  ACCENT_STYLES,
  HERO_BANNER_IMAGE,
  TERM_PROGRESS_TREND,
  WEEKLY_STUDY_HOURS,
} from '../data/seedData';
import { AttendanceDonut, SmoothTrendChart, WeeklyStudyChart } from './Charts';
import { FlatAvatar } from './Illustrations';
import { SubjectArtwork, SubjectWorkspace } from './SubjectWorkspace';
import { AssessmentRunner } from './AssessmentRunner';

interface StudentPortalProps {
  activeView: string;
  onViewChange: (v: string) => void;
  selectedSubjectId: string | null;
  onSelectSubject: (id: string | null) => void;
  subjects: SubjectCourse[];
  assignments: AssignmentItem[];
  assessments: AssessmentItem[];
  teachers: TeacherProfile[];
  attendance: AttendanceRecord[];
  messages: MessageThread[];
  streakDays: number;
  onCompleteChapter: (subjectId: string, chapterId: string) => void;
  onSubmitAssignment: (assignmentId: string, note: string) => void;
  onCompleteAssessment: (assessmentId: string, scorePct: number) => void;
  onSendMessage: (threadId: string, text: string) => void;
  onMessageTeacher: (teacher: TeacherProfile) => void;
  onAskTutor: (subject: SubjectCourse, chapter: ChapterLesson) => void;
  activeThreadId: string | null;
  onSelectThread: (id: string) => void;
}

const SCHEDULE_SLOTS = [
  { time: '09:00 AM', mon: 'Literature', tue: 'Mathematics', wed: 'Literature', thu: 'Mathematics', fri: 'Literature' },
  { time: '10:15 AM', mon: 'Mathematics', tue: 'Science', wed: 'Mathematics', thu: 'Science', fri: 'Mathematics' },
  { time: '11:30 AM', mon: 'Science', tue: 'History', wed: 'Science', thu: 'History', fri: 'Science' },
  { time: '01:15 PM', mon: 'History', tue: 'Computing', wed: 'Art & Design', thu: 'Computing', fri: 'Art & Design' },
];

const ATTENDANCE_LABEL = {
  present: { text: 'Present', cls: 'text-[#1F6A61] bg-[#EBF6F4]' },
  late: { text: 'Late', cls: 'text-[#7D5D00] bg-[#FFF8E1]' },
  excused: { text: 'Excused', cls: 'text-[#8F3343] bg-[#FDF0F2]' },
  absent: { text: 'Absent', cls: 'text-[#B83428] bg-[#FFF1EF]' },
};

export const StudentPortal: React.FC<StudentPortalProps> = ({
  activeView,
  onViewChange,
  selectedSubjectId,
  onSelectSubject,
  subjects,
  assignments,
  assessments,
  teachers,
  attendance,
  messages,
  streakDays,
  onCompleteChapter,
  onSubmitAssignment,
  onCompleteAssessment,
  onSendMessage,
  onMessageTeacher,
  onAskTutor,
  activeThreadId,
  onSelectThread,
}) => {
  const [assignmentFilter, setAssignmentFilter] = useState<'all' | 'pending' | 'submitted' | 'graded'>('all');
  const [submittingAssignment, setSubmittingAssignment] = useState<AssignmentItem | null>(null);
  const [submissionNote, setSubmissionNote] = useState('');
  const [activeQuiz, setActiveQuiz] = useState<AssessmentItem | null>(null);
  const [draftMessage, setDraftMessage] = useState('');

  const attendanceCounts = useMemo(() => {
    return attendance.reduce(
      (acc, r) => {
        acc[r.status] += 1;
        return acc;
      },
      { present: 0, late: 0, excused: 0, absent: 0 }
    );
  }, [attendance]);

  const totalChapters = subjects.reduce((sum, s) => sum + s.chapters.length, 0);
  const completedChapters = subjects.reduce(
    (sum, s) => sum + s.chapters.filter((c) => c.status === 'completed').length,
    0
  );
  const overallProgress = Math.round((completedChapters / Math.max(totalChapters, 1)) * 100);
  const pendingAssignments = assignments.filter((a) => a.status === 'pending');
  const upcomingAssessments = assessments.filter((a) => a.status === 'upcoming');

  const getSubject = (id: string) => subjects.find((s) => s.id === id);
  const getTeacher = (id: string) => teachers.find((t) => t.id === id);

  // If viewing a specific subject roadmap
  if (activeView === 'subjects' && selectedSubjectId) {
    const subj = getSubject(selectedSubjectId);
    if (subj) {
      return (
        <SubjectWorkspace
          subject={subj}
          teacher={getTeacher(subj.teacherId)}
          onBack={() => onSelectSubject(null)}
          onCompleteChapter={onCompleteChapter}
          onAskTutor={onAskTutor}
          onMessageTeacher={onMessageTeacher}
        />
      );
    }
  }

  // Dashboard View
  if (activeView === 'dashboard') {
    return (
      <div className="space-y-7">
        {/* Large Teal Welcome Banner */}
        <section className="rounded-3xl bg-[#55B3A7] overflow-hidden shadow-[0_12px_32px_-12px_rgba(37,115,105,0.45)] grid grid-cols-1 lg:grid-cols-12 items-stretch">
          <div className="lg:col-span-6 p-7 sm:p-9 lg:p-10 flex flex-col justify-center gap-4 text-white">
            <p className="text-[13px] font-medium text-white/90">
              Spring Term · Grade 9A · {streakDays}-day study streak
            </p>
            <h1 className="text-[28px] sm:text-[34px] font-bold leading-tight tracking-tight text-balance">
              Welcome back, Maya!
            </h1>
            <p className="text-[15px] text-white/92 leading-relaxed max-w-lg">
              You have completed {overallProgress}% of your term chapters. Two assignments are due soon, and your Geometry quiz opens Jan 4.
            </p>
            <div className="flex flex-wrap items-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => {
                  onSelectSubject('science');
                  onViewChange('subjects');
                }}
                className="px-5 py-2.5 rounded-2xl bg-[#19162F] text-white text-[14px] font-semibold hover:bg-[#2A2648] transition-colors inline-flex items-center gap-2 cursor-pointer"
              >
                Resume Science
                <ArrowRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => onViewChange('assignments')}
                className="px-5 py-2.5 rounded-2xl bg-white text-[#1F6A61] text-[14px] font-semibold hover:bg-[#EBF6F4] transition-colors cursor-pointer"
              >
                View Assignments ({pendingAssignments.length})
              </button>
            </div>
          </div>

          <div className="lg:col-span-6 bg-[#55B3A7] flex items-end justify-center min-h-[220px] lg:min-h-[280px]">
            <img
              src={HERO_BANNER_IMAGE}
              alt="Smiling school students studying together with books, laptop, globe, and flask"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover object-center"
            />
          </div>
        </section>

        {/* Highlight Summary Row */}
        <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {[
            {
              label: 'Completed chapters',
              value: `${completedChapters}/${totalChapters}`,
              meta: `${overallProgress}% term pace`,
              bg: '#EBF6F4',
              text: '#1F6A61',
              action: () => onViewChange('subjects'),
            },
            {
              label: 'Due assignments',
              value: String(pendingAssignments.length),
              meta: pendingAssignments[0] ? `Next: ${pendingAssignments[0].dueDate}` : 'All caught up',
              bg: '#FFF1EF',
              text: '#B83428',
              action: () => onViewChange('assignments'),
            },
            {
              label: 'Upcoming quizzes',
              value: String(upcomingAssessments.length),
              meta: upcomingAssessments[0] ? `Next: ${upcomingAssessments[0].date}` : 'No upcoming tests',
              bg: '#FFF8E1',
              text: '#7D5D00',
              action: () => onViewChange('assessments'),
            },
            {
              label: 'Attendance rate',
              value: `${Math.round(((attendanceCounts.present + attendanceCounts.late * 0.5) / Math.max(attendance.length, 1)) * 100)}%`,
              meta: `${attendanceCounts.present} present days logged`,
              bg: '#FDF0F2',
              text: '#8F3343',
              action: () => onViewChange('attendance'),
            },
          ].map((stat) => (
            <button
              key={stat.label}
              type="button"
              onClick={stat.action}
              className="text-left rounded-[20px] p-5 border border-[#19162F]/[0.05] hover:-translate-y-0.5 transition-transform cursor-pointer"
              style={{ backgroundColor: stat.bg }}
            >
              <p className="text-[13px] font-medium" style={{ color: stat.text }}>
                {stat.label}
              </p>
              <p className="text-[30px] font-bold text-[#19162F] tabular-nums mt-1 leading-none">
                {stat.value}
              </p>
              <p className="text-[12px] text-[#5A5770] mt-2">{stat.meta}</p>
            </button>
          ))}
        </section>

        {/* Subjects Showcase */}
        <section className="space-y-4">
          <div className="flex items-center justify-between gap-4">
            <h2 className="text-[20px] font-semibold text-[#19162F]">Your Subjects</h2>
            <button
              type="button"
              onClick={() => {
                onSelectSubject(null);
                onViewChange('subjects');
              }}
              className="text-[14px] font-medium text-[#257369] hover:underline inline-flex items-center gap-1 cursor-pointer"
            >
              See all subjects
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-5">
            {subjects.slice(0, 4).map((subj) => {
              const accent = ACCENT_STYLES[subj.accent];
              const done = subj.chapters.filter((c) => c.status === 'completed').length;
              const pct = Math.round((done / Math.max(subj.chapters.length, 1)) * 100);
              const teacher = getTeacher(subj.teacherId);

              return (
                <button
                  key={subj.id}
                  type="button"
                  onClick={() => {
                    onSelectSubject(subj.id);
                    onViewChange('subjects');
                  }}
                  className="lms-card-interactive overflow-hidden text-left flex flex-col cursor-pointer"
                >
                  <div className="h-36 w-full overflow-hidden" style={{ backgroundColor: accent.softBg }}>
                    <SubjectArtwork subject={subj} className="w-full h-full object-cover" />
                  </div>
                  <div className="p-5 flex-1 flex flex-col gap-3 w-full">
                    <div>
                      <p className="text-[12px] font-medium" style={{ color: accent.text }}>
                        {subj.shortTitle} · {subj.chapters.length} chapters
                      </p>
                      <h3 className="text-[16px] font-semibold text-[#19162F] mt-0.5 leading-snug">
                        {subj.title}
                      </h3>
                      {teacher && (
                        <p className="text-[12px] text-[#5A5770] mt-1">{teacher.name}</p>
                      )}
                    </div>

                    <div className="mt-auto pt-1 space-y-1.5">
                      <div className="flex items-center justify-between text-[12px]">
                        <span className="text-[#5A5770]">Progress</span>
                        <span className="font-semibold tabular-nums" style={{ color: accent.text }}>
                          {pct}%
                        </span>
                      </div>
                      <div className="h-2 rounded-full bg-[#F1F3F5] overflow-hidden">
                        <div
                          className="h-full rounded-full transition-all duration-300"
                          style={{ width: `${pct}%`, backgroundColor: accent.bar }}
                        />
                      </div>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* Charts Row */}
        <section className="grid grid-cols-1 xl:grid-cols-3 gap-6">
          <div className="lms-card p-6 xl:col-span-2">
            <div className="flex flex-wrap items-baseline justify-between gap-2 mb-4">
              <div>
                <h2 className="text-[18px] font-semibold text-[#19162F]">Weekly Study Time</h2>
                <p className="text-[13px] text-[#5A5770]">Hours focused across your core subjects</p>
              </div>
              <span className="text-[13px] font-semibold text-[#1F6A61] tabular-nums">
                18.5 hrs this week
              </span>
            </div>
            <WeeklyStudyChart data={WEEKLY_STUDY_HOURS} />
          </div>

          <div className="lms-card p-6 flex flex-col justify-between gap-4">
            <div>
              <h2 className="text-[18px] font-semibold text-[#19162F]">Attendance Summary</h2>
              <p className="text-[13px] text-[#5A5770] mt-0.5">Recent school days recorded</p>
            </div>
            <AttendanceDonut
              present={attendanceCounts.present}
              late={attendanceCounts.late}
              excused={attendanceCounts.excused}
              absent={attendanceCounts.absent}
            />
            <button
              type="button"
              onClick={() => onViewChange('attendance')}
              className="text-[13px] font-medium text-[#257369] hover:underline self-start cursor-pointer"
            >
              Open full schedule & log
            </button>
          </div>
        </section>

        {/* Assignments, Assessments, Teachers */}
        <section className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Assignments Due */}
          <div className="lms-card p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-[18px] font-semibold text-[#19162F]">Assignments</h2>
              <button
                type="button"
                onClick={() => onViewChange('assignments')}
                className="text-[13px] font-medium text-[#257369] hover:underline cursor-pointer"
              >
                All
              </button>
            </div>
            <div className="space-y-3">
              {assignments.slice(0, 3).map((a) => {
                const subj = getSubject(a.subjectId);
                const accent = subj ? ACCENT_STYLES[subj.accent] : ACCENT_STYLES.teal;
                return (
                  <div
                    key={a.id}
                    className="p-3.5 rounded-2xl bg-[#F8F9FA] flex flex-col gap-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-[12px] font-medium" style={{ color: accent.text }}>
                          {subj?.shortTitle} · Due {a.dueDate}
                        </p>
                        <p className="text-[14px] font-semibold text-[#19162F] mt-0.5 leading-snug">
                          {a.title}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center justify-between gap-2 pt-1">
                      <span className="text-[12px] text-[#5A5770] tabular-nums">
                        {a.points} pts · {a.status === 'pending' ? 'To do' : a.status === 'submitted' ? 'Submitted' : `Graded ${a.score}/${a.points}`}
                      </span>
                      {a.status === 'pending' && (
                        <button
                          type="button"
                          onClick={() => {
                            setSubmittingAssignment(a);
                            setSubmissionNote('');
                          }}
                          className="text-[12px] font-semibold text-[#257369] hover:underline cursor-pointer"
                        >
                          Submit
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Upcoming Assessments */}
          <div className="lms-card p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-[18px] font-semibold text-[#19162F]">Upcoming Assessments</h2>
              <button
                type="button"
                onClick={() => onViewChange('assessments')}
                className="text-[13px] font-medium text-[#257369] hover:underline cursor-pointer"
              >
                All
              </button>
            </div>
            <div className="space-y-3">
              {assessments.slice(0, 3).map((q) => {
                const subj = getSubject(q.subjectId);
                return (
                  <div
                    key={q.id}
                    className="p-3.5 rounded-2xl bg-[#F8F9FA] flex flex-col gap-2"
                  >
                    <p className="text-[12px] text-[#5A5770]">
                      {subj?.shortTitle} · {q.date} · {q.durationMinutes} min
                    </p>
                    <p className="text-[14px] font-semibold text-[#19162F] leading-snug">
                      {q.title}
                    </p>
                    <div className="flex items-center justify-between pt-1">
                      <span className="text-[12px] font-medium text-[#5A5770] tabular-nums">
                        {q.status === 'completed' ? `Score: ${q.score}%` : `${q.totalPoints} pts`}
                      </span>
                      {q.status === 'upcoming' && q.questions.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setActiveQuiz(q)}
                          className="px-3 py-1 rounded-xl bg-[#55B3A7] text-white text-[12px] font-semibold hover:bg-[#257369] cursor-pointer"
                        >
                          Practice Quiz
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Teacher Directory Card */}
          <div className="lms-card p-6 space-y-4">
            <h2 className="text-[18px] font-semibold text-[#19162F]">Your Teachers</h2>
            <div className="space-y-3">
              {teachers.slice(0, 4).map((t) => (
                <div
                  key={t.id}
                  className="flex items-center justify-between gap-3 py-1.5"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <FlatAvatar avatarKey={t.avatarKey} size="sm" />
                    <div className="min-w-0">
                      <p className="text-[14px] font-semibold text-[#19162F] truncate">{t.name}</p>
                      <p className="text-[12px] text-[#5A5770] truncate">
                        {t.department} · {t.room}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onMessageTeacher(t)}
                    className="px-3 py-1.5 rounded-xl bg-[#EBF6F4] text-[#1F6A61] text-[12px] font-semibold hover:bg-[#55B3A7] hover:text-white transition-colors shrink-0 cursor-pointer"
                  >
                    Message
                  </button>
                </div>
              ))}
            </div>
          </div>
        </section>

        {renderModals()}
      </div>
    );
  }

  // Subjects Catalog View
  if (activeView === 'subjects') {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-[26px] font-bold text-[#19162F]">My Subjects</h1>
          <p className="text-[14px] text-[#5A5770] mt-1">
            Open any course to explore chapter status, lesson readings, and guided AI tutoring.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
          {subjects.map((subj) => {
            const accent = ACCENT_STYLES[subj.accent];
            const done = subj.chapters.filter((c) => c.status === 'completed').length;
            const pct = Math.round((done / Math.max(subj.chapters.length, 1)) * 100);
            const teacher = getTeacher(subj.teacherId);

            return (
              <button
                key={subj.id}
                type="button"
                onClick={() => onSelectSubject(subj.id)}
                className="lms-card-interactive overflow-hidden text-left flex flex-col cursor-pointer"
              >
                <div className="h-44 w-full overflow-hidden" style={{ backgroundColor: accent.softBg }}>
                  <SubjectArtwork subject={subj} className="w-full h-full object-cover" />
                </div>
                <div className="p-6 flex-1 flex flex-col gap-3 w-full">
                  <div className="flex items-center justify-between text-[12px] font-medium">
                    <span style={{ color: accent.text }}>{subj.shortTitle}</span>
                    <span className="text-[#5A5770]">{subj.room}</span>
                  </div>
                  <h2 className="text-[18px] font-semibold text-[#19162F]">{subj.title}</h2>
                  <p className="text-[13px] text-[#5A5770] leading-relaxed line-clamp-2">
                    {subj.description}
                  </p>
                  {teacher && (
                    <div className="flex items-center gap-2.5 pt-1">
                      <FlatAvatar avatarKey={teacher.avatarKey} size="sm" />
                      <span className="text-[13px] font-medium text-[#19162F]">{teacher.name}</span>
                    </div>
                  )}
                  <div className="mt-auto pt-3 space-y-1.5 border-t border-[#19162F]/[0.06] w-full">
                    <div className="flex justify-between text-[12px]">
                      <span className="text-[#5A5770] tabular-nums">
                        {done} of {subj.chapters.length} chapters done
                      </span>
                      <span className="font-semibold tabular-nums" style={{ color: accent.text }}>
                        {pct}%
                      </span>
                    </div>
                    <div className="h-2.5 rounded-full bg-[#F1F3F5] overflow-hidden">
                      <div
                        className="h-full rounded-full"
                        style={{ width: `${pct}%`, backgroundColor: accent.bar }}
                      />
                    </div>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  // Assignments View
  if (activeView === 'assignments') {
    const filtered =
      assignmentFilter === 'all'
        ? assignments
        : assignments.filter((a) => a.status === assignmentFilter);

    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-[26px] font-bold text-[#19162F]">Assignments</h1>
            <p className="text-[14px] text-[#5A5770] mt-1">
              Submit pending coursework and review feedback from your teachers.
            </p>
          </div>
          <div className="flex items-center gap-1 p-1 bg-white rounded-2xl border border-[#19162F]/[0.07]">
            {(['all', 'pending', 'submitted', 'graded'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setAssignmentFilter(tab)}
                className={`px-3.5 py-2 rounded-xl text-[13px] font-medium capitalize transition-colors cursor-pointer whitespace-nowrap ${
                  assignmentFilter === tab
                    ? 'bg-[#55B3A7] text-white'
                    : 'text-[#5A5770] hover:text-[#19162F]'
                }`}
              >
                {tab}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {filtered.map((a) => {
            const subj = getSubject(a.subjectId);
            const accent = subj ? ACCENT_STYLES[subj.accent] : ACCENT_STYLES.teal;
            return (
              <article key={a.id} className="lms-card p-6 flex flex-col gap-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-[12px] font-medium" style={{ color: accent.text }}>
                      {subj?.shortTitle} · {a.type} · Due {a.dueDate}
                    </p>
                    <h2 className="text-[17px] font-semibold text-[#19162F] mt-1 leading-snug">
                      {a.title}
                    </h2>
                  </div>
                  <span className="text-[13px] font-semibold text-[#19162F] tabular-nums shrink-0">
                    {a.status === 'graded' ? `${a.score}/${a.points} pts` : `${a.points} pts`}
                  </span>
                </div>

                <p className="text-[14px] text-[#5A5770] leading-relaxed">{a.description}</p>

                {a.feedback && (
                  <div className="rounded-2xl bg-[#EBF6F4] p-3.5 text-[13px] text-[#1F6A61]">
                    <strong className="font-semibold">Teacher note:</strong> {a.feedback}
                  </div>
                )}

                {a.submittedNote && a.status === 'submitted' && (
                  <div className="rounded-2xl bg-[#FFF8E1] p-3.5 text-[13px] text-[#7D5D00]">
                    <strong className="font-semibold">Your submission:</strong> {a.submittedNote}
                  </div>
                )}

                <div className="mt-auto pt-3 border-t border-[#19162F]/[0.06] flex items-center justify-between">
                  <span className="text-[13px] font-medium text-[#5A5770] capitalize">
                    Status: <span className="text-[#19162F] font-semibold">{a.status}</span>
                  </span>
                  {a.status === 'pending' && (
                    <button
                      type="button"
                      onClick={() => {
                        setSubmittingAssignment(a);
                        setSubmissionNote('');
                      }}
                      className="px-4 py-2 rounded-xl bg-[#55B3A7] text-white text-[13px] font-semibold hover:bg-[#257369] transition-colors cursor-pointer"
                    >
                      Submit Work
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>

        {renderModals()}
      </div>
    );
  }

  // Assessments View
  if (activeView === 'assessments') {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-[26px] font-bold text-[#19162F]">Assessments & Quizzes</h1>
          <p className="text-[14px] text-[#5A5770] mt-1">
            Review upcoming checks, launch interactive practice quizzes, and track score trends.
          </p>
        </div>

        <div className="lms-card p-6">
          <h2 className="text-[18px] font-semibold text-[#19162F] mb-3">Term Score Growth</h2>
          <SmoothTrendChart
            data={TERM_PROGRESS_TREND.map((d) => ({
              label: d.label,
              primary: d.studentAvg,
              secondary: d.classAvg,
            }))}
            primaryLabel="Your average"
            secondaryLabel="Class average"
          />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {assessments.map((q) => {
            const subj = getSubject(q.subjectId);
            const accent = subj ? ACCENT_STYLES[subj.accent] : ACCENT_STYLES.teal;
            return (
              <div key={q.id} className="lms-card p-6 flex flex-col gap-3">
                <div className="flex items-center justify-between text-[12px] font-medium">
                  <span style={{ color: accent.text }}>{subj?.shortTitle}</span>
                  <span className="text-[#5A5770]">{q.format}</span>
                </div>
                <h3 className="text-[17px] font-semibold text-[#19162F] leading-snug">{q.title}</h3>
                <p className="text-[13px] text-[#5A5770] flex items-center gap-2">
                  <CalendarDays className="w-4 h-4" />
                  {q.date} · {q.timeWindow}
                </p>
                <p className="text-[13px] text-[#5A5770] flex items-center gap-2 tabular-nums">
                  <Clock className="w-4 h-4" />
                  {q.durationMinutes} min · {q.totalPoints} points
                </p>

                <div className="mt-auto pt-4 border-t border-[#19162F]/[0.06] flex items-center justify-between">
                  {q.status === 'completed' ? (
                    <span className="inline-flex items-center gap-1.5 text-[14px] font-semibold text-[#1F6A61] tabular-nums">
                      <CheckCircle2 className="w-4 h-4" />
                      Scored {q.score}%
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 text-[13px] font-medium text-[#7D5D00]">
                      <Award className="w-4 h-4" />
                      Upcoming
                    </span>
                  )}

                  {q.questions.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setActiveQuiz(q)}
                      className="px-4 py-2 rounded-xl bg-[#55B3A7] text-white text-[13px] font-semibold hover:bg-[#257369] cursor-pointer"
                    >
                      {q.status === 'completed' ? 'Retake Quiz' : 'Start Quiz'}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {renderModals()}
      </div>
    );
  }

  // Attendance & Schedule View
  if (activeView === 'attendance') {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-[26px] font-bold text-[#19162F]">Schedule & Attendance</h1>
          <p className="text-[14px] text-[#5A5770] mt-1">
            Weekly timetable for Grade 9A alongside your daily attendance record.
          </p>
        </div>

        <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
          <div className="lms-card p-6 xl:col-span-2 overflow-x-auto">
            <h2 className="text-[18px] font-semibold text-[#19162F] mb-4">Weekly Class Timetable</h2>
            <table className="w-full text-left text-[13px] min-w-[540px]">
              <thead>
                <tr className="border-b border-[#19162F]/[0.08] text-[#5A5770]">
                  <th className="py-2.5 pr-4 font-medium">Time</th>
                  <th className="py-2.5 px-3 font-medium">Monday</th>
                  <th className="py-2.5 px-3 font-medium">Tuesday</th>
                  <th className="py-2.5 px-3 font-medium">Wednesday</th>
                  <th className="py-2.5 px-3 font-medium">Thursday</th>
                  <th className="py-2.5 pl-3 font-medium">Friday</th>
                </tr>
              </thead>
              <tbody>
                {SCHEDULE_SLOTS.map((slot) => (
                  <tr key={slot.time} className="border-b border-[#19162F]/[0.05] last:border-0">
                    <td className="py-3.5 pr-4 font-semibold text-[#19162F] tabular-nums whitespace-nowrap">
                      {slot.time}
                    </td>
                    {([slot.mon, slot.tue, slot.wed, slot.thu, slot.fri] as const).map((cls, i) => (
                      <td key={`${slot.time}-${i}`} className="py-3 px-2">
                        <span className="inline-block px-3 py-1.5 rounded-xl bg-[#F8F9FA] text-[#19162F] font-medium whitespace-nowrap">
                          {cls}
                        </span>
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="lms-card p-6 flex flex-col justify-between gap-4">
            <h2 className="text-[18px] font-semibold text-[#19162F]">Term Breakdown</h2>
            <AttendanceDonut
              present={attendanceCounts.present}
              late={attendanceCounts.late}
              excused={attendanceCounts.excused}
              absent={attendanceCounts.absent}
            />
            <p className="text-[13px] text-[#5A5770]">
              Consistent morning attendance supports stronger lab and discussion participation.
            </p>
          </div>
        </div>

        <div className="lms-card p-6">
          <h2 className="text-[18px] font-semibold text-[#19162F] mb-4">Recent Attendance Log</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {attendance.map((rec) => {
              const style = ATTENDANCE_LABEL[rec.status];
              return (
                <div
                  key={rec.date}
                  className="p-4 rounded-2xl bg-[#F8F9FA] flex items-center justify-between gap-3"
                >
                  <div>
                    <p className="text-[14px] font-semibold text-[#19162F] tabular-nums">
                      {rec.dayLabel}, {rec.date}
                    </p>
                    <p className="text-[12px] text-[#5A5770]">{rec.note || 'All classes attended'}</p>
                  </div>
                  <span className={`px-3 py-1 rounded-xl text-[12px] font-semibold ${style.cls}`}>
                    {style.text}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    );
  }

  // Messages View
  const activeThread = messages.find((m) => m.id === activeThreadId) || messages[0];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-[26px] font-bold text-[#19162F]">Messages</h1>
        <p className="text-[14px] text-[#5A5770] mt-1">
          Reach out to your teachers about lessons, labs, and feedback.
        </p>
      </div>

      <div className="lms-card overflow-hidden grid grid-cols-1 md:grid-cols-3 min-h-[500px]">
        <div className="border-b md:border-b-0 md:border-r border-[#19162F]/[0.07] p-3 space-y-1.5">
          {messages.map((thread) => {
            const isSelected = activeThread?.id === thread.id;
            return (
              <button
                key={thread.id}
                type="button"
                onClick={() => onSelectThread(thread.id)}
                className={`w-full p-3.5 rounded-2xl flex items-center gap-3 text-left transition-colors cursor-pointer ${
                  isSelected ? 'bg-[#EBF6F4]' : 'hover:bg-[#F8F9FA]'
                }`}
              >
                <FlatAvatar avatarKey={thread.avatarKey} size="sm" />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-[14px] font-semibold text-[#19162F] truncate">
                      {thread.participantName}
                    </p>
                    {thread.unread && (
                      <span className="text-[11px] font-semibold text-[#C43B2E] shrink-0">New</span>
                    )}
                  </div>
                  <p className="text-[12px] text-[#5A5770] truncate">{thread.subjectTag}</p>
                </div>
              </button>
            );
          })}
        </div>

        <div className="md:col-span-2 flex flex-col">
          {activeThread ? (
            <>
              <div className="px-6 py-4 border-b border-[#19162F]/[0.06] flex items-center gap-3">
                <FlatAvatar avatarKey={activeThread.avatarKey} size="sm" />
                <div>
                  <h2 className="text-[15px] font-semibold text-[#19162F]">
                    {activeThread.participantName}
                  </h2>
                  <p className="text-[12px] text-[#5A5770]">
                    {activeThread.participantRole} · {activeThread.subjectTag}
                  </p>
                </div>
              </div>

              <div className="flex-1 p-6 space-y-4 overflow-y-auto lms-scrollbar max-h-[380px]">
                {activeThread.messages.map((msg) => (
                  <div
                    key={msg.id}
                    className={`flex flex-col max-w-[82%] ${
                      msg.isSelf ? 'ml-auto items-end' : 'items-start'
                    }`}
                  >
                    <div
                      className={`px-4 py-3 rounded-2xl text-[14px] leading-relaxed ${
                        msg.isSelf
                          ? 'bg-[#55B3A7] text-white rounded-br-sm'
                          : 'bg-[#F4F6F8] text-[#19162F] rounded-bl-sm'
                      }`}
                    >
                      {msg.text}
                    </div>
                    <span className="text-[11px] text-[#5A5770] mt-1 px-1">{msg.timestamp}</span>
                  </div>
                ))}
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const txt = draftMessage.trim();
                  if (!txt) return;
                  onSendMessage(activeThread.id, txt);
                  setDraftMessage('');
                }}
                className="p-4 border-t border-[#19162F]/[0.06] flex items-center gap-3"
              >
                <input
                  type="text"
                  value={draftMessage}
                  onChange={(e) => setDraftMessage(e.target.value)}
                  placeholder={`Write a message to ${activeThread.participantName}...`}
                  className="flex-1 h-11 px-4 rounded-2xl bg-[#F8F9FA] border border-[#19162F]/[0.08] text-[14px] text-[#19162F] focus:outline-none focus:border-[#55B3A7]"
                />
                <button
                  type="submit"
                  className="h-11 px-5 rounded-2xl bg-[#55B3A7] text-white text-[14px] font-semibold inline-flex items-center gap-2 hover:bg-[#257369] transition-colors cursor-pointer"
                >
                  <Send className="w-4 h-4" />
                  Send
                </button>
              </form>
            </>
          ) : (
            <div className="flex-1 flex items-center justify-center text-[#5A5770] p-8">
              <BookOpen className="w-5 h-5 mr-2" />
              Select a conversation to begin.
            </div>
          )}
        </div>
      </div>
    </div>
  );

  function renderModals() {
    return (
      <>
        {submittingAssignment && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#19162F]/45 backdrop-blur-[2px]">
            <div
              className="bg-white rounded-3xl w-full max-w-lg shadow-2xl overflow-hidden"
              role="dialog"
              aria-modal="true"
            >
              <div className="px-6 py-5 border-b border-[#19162F]/[0.07] flex items-center justify-between">
                <h2 className="text-[18px] font-bold text-[#19162F]">Submit Assignment</h2>
                <button
                  type="button"
                  onClick={() => setSubmittingAssignment(null)}
                  className="w-9 h-9 rounded-xl bg-[#F8F9FA] flex items-center justify-center text-[#5A5770] cursor-pointer"
                  aria-label="Close modal"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  onSubmitAssignment(
                    submittingAssignment.id,
                    submissionNote.trim() || 'Completed and uploaded work for review.'
                  );
                  setSubmittingAssignment(null);
                }}
                className="p-6 space-y-4"
              >
                <div className="rounded-2xl bg-[#F8F9FA] p-4">
                  <p className="text-[14px] font-semibold text-[#19162F]">
                    {submittingAssignment.title}
                  </p>
                  <p className="text-[12px] text-[#5A5770] mt-1">
                    Due {submittingAssignment.dueDate} · {submittingAssignment.points} points
                  </p>
                </div>
                <div>
                  <label
                    htmlFor="assignment-note"
                    className="block text-[13px] font-medium text-[#19162F] mb-1.5"
                  >
                    Summary or response notes
                  </label>
                  <textarea
                    id="assignment-note"
                    rows={4}
                    required
                    value={submissionNote}
                    onChange={(e) => setSubmissionNote(e.target.value)}
                    placeholder="Share your completed answers, link, or reflection for your teacher..."
                    className="w-full rounded-2xl border border-[#19162F]/[0.1] bg-white p-3.5 text-[14px] text-[#19162F] focus:outline-none focus:border-[#55B3A7]"
                  />
                </div>
                <div className="flex justify-end gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => setSubmittingAssignment(null)}
                    className="px-4 py-2.5 rounded-2xl bg-[#F8F9FA] text-[#5A5770] text-[14px] font-medium cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-5 py-2.5 rounded-2xl bg-[#55B3A7] text-white text-[14px] font-semibold hover:bg-[#257369] cursor-pointer"
                  >
                    Turn In Assignment
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {activeQuiz && (
          <AssessmentRunner
            assessment={activeQuiz}
            subjectTitle={getSubject(activeQuiz.subjectId)?.shortTitle || 'Course'}
            onClose={() => setActiveQuiz(null)}
            onComplete={onCompleteAssessment}
          />
        )}
      </>
    );
  }
};
