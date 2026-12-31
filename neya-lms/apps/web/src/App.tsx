import React, { useEffect, useState } from 'react';
import { CheckCircle2 } from 'lucide-react';
import type {
  AssignmentItem,
  AttendanceStatus,
  ChapterLesson,
  LmsState,
  PortalRole,
  SubjectCourse,
  TeacherProfile,
} from '@lms/shared';
import { INITIAL_LMS_STATE } from './data/seedData';
import { getNavItemsForPortal, LayoutShell } from './components/LayoutShell';
import { StudentPortal } from './components/StudentPortal';
import { TeacherPortal } from './components/TeacherPortal';
import { AdminPortal } from './components/AdminPortal';
import { AiTutorDrawer } from './components/AiTutorDrawer';

const STORAGE_KEY = 'meadowbrook_lms_state_v1';

function loadInitialState(): LmsState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return INITIAL_LMS_STATE;
    const parsed = JSON.parse(raw) as LmsState;
    if (!parsed || !Array.isArray(parsed.subjects) || !Array.isArray(parsed.assignments)) {
      return INITIAL_LMS_STATE;
    }
    return parsed;
  } catch {
    return INITIAL_LMS_STATE;
  }
}

export default function App() {
  const [state, setState] = useState<LmsState>(loadInitialState);
  const [activeView, setActiveView] = useState<string>('dashboard');
  const [selectedSubjectId, setSelectedSubjectId] = useState<string | null>(null);
  const [activeThreadId, setActiveThreadId] = useState<string | null>('msg-1');
  const [searchQuery, setSearchQuery] = useState('');
  const [tutorOpen, setTutorOpen] = useState(false);
  const [tutorSubjectId, setTutorSubjectId] = useState('science');
  const [tutorChapterId, setTutorChapterId] = useState('sci-3');
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore storage quota errors in restricted browsing contexts
    }
  }, [state]);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    window.setTimeout(() => {
      setToastMessage((prev) => (prev === msg ? null : prev));
    }, 3200);
  };

  const handlePortalChange = (role: PortalRole) => {
    setState((prev) => ({ ...prev, activePortal: role }));
    setSelectedSubjectId(null);
    setSearchQuery('');
    setActiveView(role === 'student' ? 'dashboard' : 'overview');
  };

  const handleCompleteChapter = (subjectId: string, chapterId: string) => {
    setState((prev) => {
      const nextSubjects = prev.subjects.map((subj) => {
        if (subj.id !== subjectId) return subj;
        const idx = subj.chapters.findIndex((c) => c.id === chapterId);
        if (idx === -1) return subj;
        const nextChapters = subj.chapters.map((ch, i) => {
          if (i === idx) return { ...ch, status: 'completed' as const };
          if (i === idx + 1 && (ch.status === 'locked' || ch.status === 'unlocked')) {
            return { ...ch, status: 'in-progress' as const };
          }
          return ch;
        });
        return { ...subj, chapters: nextChapters };
      });
      return { ...prev, subjects: nextSubjects };
    });
    showToast('Chapter marked complete! Next lesson is ready.');
  };

  const handleSubmitAssignment = (assignmentId: string, note: string) => {
    setState((prev) => {
      const target = prev.assignments.find((a) => a.id === assignmentId);
      const nextAssignments = prev.assignments.map((a) =>
        a.id === assignmentId
          ? {
              ...a,
              status: 'submitted' as const,
              submittedNote: note,
              submittedAt: 'Just now',
            }
          : a
      );

      const nextQueue = target
        ? [
            {
              id: `gq-${Date.now()}`,
              studentId: 'st-maya',
              studentName: 'Maya Lin',
              assignmentId: target.id,
              assignmentTitle: target.title,
              subjectId: target.subjectId,
              submittedAt: 'Just now',
              workSummary: note,
              rubricScores: {
                accuracy: Math.ceil(target.points / 3),
                reasoning: Math.ceil(target.points / 3) - 1,
                clarity: Math.ceil(target.points / 3),
              },
              maxScore: target.points,
              status: 'awaiting-review' as const,
              feedback: '',
            },
            ...prev.gradingQueue,
          ]
        : prev.gradingQueue;

      return {
        ...prev,
        assignments: nextAssignments,
        gradingQueue: nextQueue,
      };
    });
    showToast('Assignment submitted for teacher review.');
  };

  const handleCompleteAssessment = (assessmentId: string, scorePct: number) => {
    setState((prev) => ({
      ...prev,
      assessments: prev.assessments.map((q) =>
        q.id === assessmentId
          ? { ...q, status: 'completed', score: scorePct, timeWindow: 'Completed' }
          : q
      ),
    }));
    showToast(`Assessment saved with score ${scorePct}%.`);
  };

  const handleSendMessage = (threadId: string, text: string) => {
    setState((prev) => ({
      ...prev,
      messages: prev.messages.map((thread) =>
        thread.id === threadId
          ? {
              ...thread,
              unread: false,
              messages: [
                ...thread.messages,
                {
                  id: `msg-${Date.now()}`,
                  senderName: prev.activePortal === 'teacher' ? 'Ms. Elena Rivera' : 'Maya Lin',
                  senderRole: prev.activePortal === 'teacher' ? 'Teacher' : 'Student',
                  text,
                  timestamp: 'Just now',
                  isSelf: prev.activePortal === 'student',
                },
              ],
            }
          : thread
      ),
    }));
  };

  const handleMessageTeacher = (teacher: TeacherProfile) => {
    const existing = state.messages.find((m) => m.participantName === teacher.name);
    if (existing) {
      setActiveThreadId(existing.id);
    } else {
      const newId = `thread-${Date.now()}`;
      setState((prev) => ({
        ...prev,
        messages: [
          {
            id: newId,
            participantName: teacher.name,
            participantRole: teacher.roleTitle,
            subjectTag: teacher.department,
            avatarKey: teacher.avatarKey,
            unread: false,
            messages: [
              {
                id: `welcome-${Date.now()}`,
                senderName: teacher.name,
                senderRole: 'Teacher',
                text: `Hello Maya! Feel free to share any questions about ${teacher.department}.`,
                timestamp: 'Just now',
                isSelf: false,
              },
            ],
          },
          ...prev.messages,
        ],
      }));
      setActiveThreadId(newId);
    }
    setActiveView('messages');
  };

  const handleAskTutor = (subject: SubjectCourse, chapter: ChapterLesson) => {
    setTutorSubjectId(subject.id);
    setTutorChapterId(chapter.id);
    setTutorOpen(true);
  };

  const handleUpdateAttendance = (studentId: string, status: AttendanceStatus) => {
    setState((prev) => ({
      ...prev,
      roster: prev.roster.map((st) =>
        st.id === studentId ? { ...st, todayAttendance: status } : st
      ),
    }));
    showToast('Attendance roll call updated.');
  };

  const handleSaveGrade = (
    queueId: string,
    scores: { accuracy: number; reasoning: number; clarity: number },
    feedback: string
  ) => {
    setState((prev) => {
      const target = prev.gradingQueue.find((g) => g.id === queueId);
      const total = Math.min(
        scores.accuracy + scores.reasoning + scores.clarity,
        target?.maxScore ?? 30
      );
      const nextQueue = prev.gradingQueue.map((g) =>
        g.id === queueId
          ? { ...g, rubricScores: scores, status: 'graded' as const, feedback }
          : g
      );

      const nextAssignments = target
        ? prev.assignments.map((a) =>
            a.id === target.assignmentId && target.studentId === 'st-maya'
              ? { ...a, status: 'graded' as const, score: total, feedback }
              : a
          )
        : prev.assignments;

      return {
        ...prev,
        gradingQueue: nextQueue,
        assignments: nextAssignments,
      };
    });
    showToast('Grade and feedback published to student portal.');
  };

  const handleCreateAssignment = (payload: Omit<AssignmentItem, 'id' | 'status'>) => {
    const newAsg: AssignmentItem = {
      ...payload,
      id: `asg-${Date.now()}`,
      status: 'pending',
    };
    setState((prev) => ({
      ...prev,
      assignments: [newAsg, ...prev.assignments],
      notifications: [
        {
          id: `n-${Date.now()}`,
          title: 'New assignment published',
          detail: `${newAsg.title} is due ${newAsg.dueDate}.`,
          timestamp: 'Just now',
          read: false,
          accent: 'teal',
          targetPortal: 'student',
        },
        ...prev.notifications,
      ],
    }));
    showToast('New assignment published to students.');
  };

  const handleAddTeacher = (teacher: Omit<TeacherProfile, 'id'>) => {
    const newT: TeacherProfile = { ...teacher, id: `t-${Date.now()}` };
    setState((prev) => ({
      ...prev,
      teachers: [newT, ...prev.teachers],
      adminLogs: [
        {
          id: `log-${Date.now()}`,
          title: `Added ${newT.name} to Faculty`,
          detail: `Assigned to ${newT.department} (${newT.room}).`,
          actor: 'Claire Bennett',
          timestamp: 'Just now',
        },
        ...prev.adminLogs,
      ],
    }));
    showToast(`${newT.name} added to the faculty directory.`);
  };

  const handleUpdateTerm = (termName: string, academicYear: string) => {
    setState((prev) => ({
      ...prev,
      termName,
      academicYear,
      adminLogs: [
        {
          id: `log-${Date.now()}`,
          title: 'Updated active academic term',
          detail: `Set campus term to ${termName} (${academicYear}).`,
          actor: 'Claire Bennett',
          timestamp: 'Just now',
        },
        ...prev.adminLogs,
      ],
    }));
    showToast('Academic term updated.');
  };

  const handleSelectSearchResult = (
    type: 'subject' | 'assignment' | 'teacher' | 'student',
    id: string
  ) => {
    setSearchQuery('');
    if (type === 'subject') {
      if (state.activePortal === 'student') {
        setSelectedSubjectId(id);
        setActiveView('subjects');
      } else {
        setActiveView(state.activePortal === 'admin' ? 'curriculum' : 'overview');
      }
    } else if (type === 'assignment') {
      setActiveView('assignments');
    } else if (type === 'teacher') {
      const teacher = state.teachers.find((t) => t.id === id);
      if (state.activePortal === 'student' && teacher) {
        handleMessageTeacher(teacher);
      } else {
        setActiveView(state.activePortal === 'admin' ? 'faculty' : 'overview');
      }
    } else if (type === 'student' && state.activePortal === 'teacher') {
      setActiveView('students');
    }
  };

  const pendingAssignments = state.assignments.filter((a) => a.status === 'pending').length;
  const awaitingGrades = state.gradingQueue.filter((g) => g.status === 'awaiting-review').length;
  const unreadMessages = state.messages.filter((m) => m.unread).length;

  const navItems = getNavItemsForPortal(
    state.activePortal,
    pendingAssignments,
    awaitingGrades,
    unreadMessages
  );

  const activeTutorSubject =
    state.subjects.find((s) => s.id === tutorSubjectId) || state.subjects[0];
  const activeTutorChapter =
    activeTutorSubject.chapters.find((c) => c.id === tutorChapterId) ||
    activeTutorSubject.chapters[0];

  return (
    <>
      <LayoutShell
        portal={state.activePortal}
        onPortalChange={handlePortalChange}
        activeView={activeView}
        onViewChange={(view) => {
          setActiveView(view);
          if (view === 'subjects') setSelectedSubjectId(null);
        }}
        navItems={navItems}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        notifications={state.notifications}
        onMarkAllNotificationsRead={() =>
          setState((prev) => ({
            ...prev,
            notifications: prev.notifications.map((n) => ({ ...n, read: true })),
          }))
        }
        unreadMessageCount={unreadMessages}
        onOpenMessages={() => setActiveView(state.activePortal === 'admin' ? 'overview' : 'messages')}
        subjects={state.subjects}
        assignments={state.assignments}
        teachers={state.teachers}
        roster={state.roster}
        onSelectSearchResult={handleSelectSearchResult}
      >
        {state.activePortal === 'student' && (
          <StudentPortal
            activeView={activeView}
            onViewChange={setActiveView}
            selectedSubjectId={selectedSubjectId}
            onSelectSubject={setSelectedSubjectId}
            subjects={state.subjects}
            assignments={state.assignments}
            assessments={state.assessments}
            teachers={state.teachers}
            attendance={state.studentAttendance}
            messages={state.messages}
            streakDays={state.streakDays}
            onCompleteChapter={handleCompleteChapter}
            onSubmitAssignment={handleSubmitAssignment}
            onCompleteAssessment={handleCompleteAssessment}
            onSendMessage={handleSendMessage}
            onMessageTeacher={handleMessageTeacher}
            onAskTutor={handleAskTutor}
            activeThreadId={activeThreadId}
            onSelectThread={(id) => {
              setActiveThreadId(id);
              setState((prev) => ({
                ...prev,
                messages: prev.messages.map((m) => (m.id === id ? { ...m, unread: false } : m)),
              }));
            }}
          />
        )}

        {state.activePortal === 'teacher' && (
          <TeacherPortal
            activeView={activeView}
            onViewChange={setActiveView}
            subjects={state.subjects}
            assignments={state.assignments}
            roster={state.roster}
            gradingQueue={state.gradingQueue}
            messages={state.messages}
            activeThreadId={activeThreadId}
            onSelectThread={setActiveThreadId}
            onSendMessage={handleSendMessage}
            onUpdateAttendance={handleUpdateAttendance}
            onSaveGrade={handleSaveGrade}
            onCreateAssignment={handleCreateAssignment}
          />
        )}

        {state.activePortal === 'admin' && (
          <AdminPortal
            activeView={activeView}
            subjects={state.subjects}
            teachers={state.teachers}
            assessments={state.assessments}
            logs={state.adminLogs}
            termName={state.termName}
            academicYear={state.academicYear}
            onAddTeacher={handleAddTeacher}
            onUpdateTerm={handleUpdateTerm}
          />
        )}
      </LayoutShell>

      {/* Floating Teal AI Personal Tutor on learning views */}
      <AiTutorDrawer
        isOpen={tutorOpen}
        onToggle={setTutorOpen}
        subjects={state.subjects}
        activeSubject={activeTutorSubject}
        activeChapter={activeTutorChapter}
        onContextChange={(sId, cId) => {
          setTutorSubjectId(sId);
          setTutorChapterId(cId);
        }}
      />

      {/* Feedback Toast */}
      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 px-5 py-3 rounded-2xl bg-[#19162F] text-white text-[13.5px] font-medium shadow-xl flex items-center gap-2.5 whitespace-nowrap"
        >
          <CheckCircle2 className="w-4 h-4 text-[#55B3A7] shrink-0" />
          {toastMessage}
        </div>
      )}
    </>
  );
}
