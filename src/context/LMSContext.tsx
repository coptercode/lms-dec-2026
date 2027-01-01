interface PendingPaper {
  answers: Record<string, unknown>;
  objectiveMarks: number;
  possible: number;
}

import { passesGate, rawPercentage } from '../progression';
import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import {
  AssessmentItem,
  AssignmentItem,
  BoardId,
  ClassLevel,
  ContentLifecycle,
  Language,
  MediaAsset,
  NotificationItem,
  OverrideRequest,
  SubjectItem,
  SupportTicket,
  UserRole,
} from '../types/lms';
import { ROLES } from '../data/roles';
import { INITIAL_SUBJECTS } from '../data/curriculum';
import {
  INITIAL_ASSESSMENTS,
  INITIAL_ASSIGNMENTS,
  INITIAL_MEDIA,
  INITIAL_NOTIFICATIONS,
  INITIAL_OVERRIDES,
  INITIAL_TICKETS,
} from '../data/mockData';

export interface ToastMessage {
  id: string;
  title: string;
  description?: string;
  type: 'success' | 'info' | 'warning' | 'error';
}

interface SavedNote {
  id: string;
  title: string;
  body: string;
  source: string;
  createdAt: string;
}

interface LMSContextValue {
  // Auth & Role
  isAuthenticated: boolean;
  role: UserRole;
  user: {
    id: string;
    name: string;
    email: string;
    phone: string;
    avatarInitials: string;
    school: string;
    board: BoardId;
    classLevel: ClassLevel;
    academicYear: string;
    title: string;
  };
  signIn: (role: UserRole, school?: string, board?: BoardId, classLevel?: ClassLevel, academicYear?: string) => void;
  signOut: () => void;
  switchRole: (role: UserRole) => void;
  updateAcademicContext: (board: BoardId, classLevel: ClassLevel, academicYear: string, school?: string) => void;

  // Navigation
  activeRoute: string;
  routeParams: { subjectId?: string; chapterId?: string; topicId?: string; assessmentId?: string };
  navigate: (route: string, params?: { subjectId?: string; chapterId?: string; topicId?: string; assessmentId?: string }) => void;

  // Accessibility & Localization
  language: Language;
  setLanguage: (l: Language) => void;
  lowBandwidth: boolean;
  setLowBandwidth: (v: boolean) => void;
  reducedMotion: boolean;
  setReducedMotion: (v: boolean) => void;
  offlineMode: boolean;
  setOfflineMode: (v: boolean) => void;

  // Academic & Exam Mode
  gradedExamActive: boolean;
  setGradedExamActive: (v: boolean) => void;
  globalSearch: string;
  setGlobalSearch: (v: string) => void;

  // Core Data
  subjects: SubjectItem[];
  assessments: AssessmentItem[];
  assignments: AssignmentItem[];
  overrides: OverrideRequest[];
  media: MediaAsset[];
  notifications: NotificationItem[];
  tickets: SupportTicket[];
  notes: SavedNote[];

  // Actions
  toggleBookmark: (subjectId: string, chapterId: string, topicId: string) => void;
  toggleRevision: (subjectId: string, chapterId: string, topicId: string) => void;
  markTopicComplete: (subjectId: string, chapterId: string, topicId: string, completed: boolean) => void;
  pendingMarking: Record<string, PendingPaper>;
  queueMarking: (assessmentId: string, paper: PendingPaper) => void;
  recordAssessmentAttempt: (assessmentId: string, earned: number, possible: number) => { unlockedNext: boolean; message: string };
  submitOverrideRequest: (payload: Omit<OverrideRequest, 'id' | 'requestedAt' | 'status' | 'auditHistory'>) => void;
  decideOverrideRequest: (
    overrideId: string,
    decision: 'approved' | 'rejected' | 'info_requested',
    reason: string,
    actorName: string
  ) => void;
  updateAssignmentStatus: (id: string, status: AssignmentItem['status'], fileName?: string) => void;
  gradeAssignment: (id: string, marks: number, feedback: string) => void;
  updateMediaLifecycle: (id: string, lifecycle: ContentLifecycle) => void;
  toggleMediaArchive: (id: string, archived: boolean) => void;
  deleteMedia: (id: string) => void;
  addMediaAsset: (asset: Omit<MediaAsset, 'id' | 'updatedAt'>) => void;
  renameMedia: (id: string, title: string) => void;
  markNotificationRead: (id: string) => void;
  markAllNotificationsRead: () => void;
  updateTicket: (id: string, patch: Partial<SupportTicket>) => void;
  saveNote: (title: string, body: string, source: string) => void;

  // Toasts
  toasts: ToastMessage[];
  pushToast: (title: string, type?: ToastMessage['type'], description?: string) => void;
  dismissToast: (id: string) => void;
}

const LMSContext = createContext<LMSContextValue | null>(null);

export const LMSProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const savedSession = (() => {
    try {
      return JSON.parse(sessionStorage.getItem('lms-session') || 'null') as {
        role?: UserRole;
      } | null;
    } catch {
      return null;
    }
  })();
  const [isAuthenticated, setIsAuthenticated] = useState(Boolean(savedSession));
  const [role, setRole] = useState<UserRole>(savedSession?.role || 'student');
  const [user, setUser] = useState(savedSession?.role ? ROLES[savedSession.role].defaultUser : ROLES.student.defaultUser);

  const [activeRoute, setActiveRoute] = useState('dashboard');
  const [routeParams, setRouteParams] = useState<{ subjectId?: string; chapterId?: string; topicId?: string; assessmentId?: string }>({
    subjectId: 'sub-phy-12',
    chapterId: 'ch-phy-2',
    topicId: 'tp-phy-2-2',
  });

  const [language, setLanguage] = useState<Language>('en');
  const [lowBandwidth, setLowBandwidth] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [offlineMode, setOfflineMode] = useState(false);
  const [gradedExamActive, setGradedExamActive] = useState(false);
  const [globalSearch, setGlobalSearch] = useState('');

  const [subjects, setSubjects] = useState<SubjectItem[]>(INITIAL_SUBJECTS);
  const [assessments, setAssessments] = useState<AssessmentItem[]>(INITIAL_ASSESSMENTS);
  const [assignments, setAssignments] = useState<AssignmentItem[]>(INITIAL_ASSIGNMENTS);
  const [overrides, setOverrides] = useState<OverrideRequest[]>(INITIAL_OVERRIDES);
  const [media, setMedia] = useState<MediaAsset[]>(INITIAL_MEDIA);
  const [notifications, setNotifications] = useState<NotificationItem[]>(INITIAL_NOTIFICATIONS);
  const [tickets, setTickets] = useState<SupportTicket[]>(INITIAL_TICKETS);
  const [notes, setNotes] = useState<SavedNote[]>([
    {
      id: 'n-1',
      title: 'Wheatstone Bridge Balance Condition',
      body: 'Zero deflection occurs when P/Q = R/S. Swapping galvanometer and cell preserves balance.',
      source: 'Physics · Ch 2 · Worked Example 2.4',
      createdAt: '2026-12-22',
    },
  ]);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  useEffect(() => {
    document.documentElement.classList.toggle('reduced-motion', reducedMotion);
    document.documentElement.classList.toggle('low-bandwidth', lowBandwidth);
  }, [reducedMotion, lowBandwidth]);

  const pushToast = useCallback((title: string, type: ToastMessage['type'] = 'info', description?: string) => {
    const id = `t-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-3), { id, title, description, type }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((item) => item.id !== id));
    }, 4500);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const navigate = useCallback(
    (route: string, params?: { subjectId?: string; chapterId?: string; topicId?: string; assessmentId?: string }) => {
      setActiveRoute(route);
      if (params) setRouteParams((prev) => ({ ...prev, ...params }));
      window.scrollTo({ top: 0, behavior: reducedMotion ? 'auto' : 'smooth' });
    },
    [reducedMotion]
  );

  const signIn = useCallback(
    (nextRole: UserRole, school?: string, board?: BoardId, classLevel?: ClassLevel, academicYear?: string) => {
      const def = ROLES[nextRole].defaultUser;
      setRole(nextRole);
      setUser({
        ...def,
        school: school || def.school,
        board: board || def.board,
        classLevel: classLevel || def.classLevel,
        academicYear: academicYear || def.academicYear,
      });
      sessionStorage.setItem('lms-session', JSON.stringify({ role: nextRole }));
      setIsAuthenticated(true);
      setActiveRoute('dashboard');
      pushToast(`Signed in as ${ROLES[nextRole].label}`, 'success', `${board || def.board} · Class ${classLevel || def.classLevel}`);
    },
    [pushToast]
  );

  const signOut = useCallback(() => {
    sessionStorage.removeItem('lms-session');
    setIsAuthenticated(false);
    setGradedExamActive(false);
    pushToast('Signed out safely', 'info');
  }, [pushToast]);

  const switchRole = useCallback(
    (nextRole: UserRole) => {
      setRole(nextRole);
      setUser(ROLES[nextRole].defaultUser);
      sessionStorage.setItem('lms-session', JSON.stringify({ role: nextRole }));
      setActiveRoute('dashboard');
      setGradedExamActive(false);
      pushToast(`Switched to ${ROLES[nextRole].label} Portal`, 'info', 'Navigation updated to authorized modules only.');
    },
    [pushToast]
  );

  const updateAcademicContext = useCallback((board: BoardId, classLevel: ClassLevel, academicYear: string, school?: string) => {
    setUser((prev) => ({
      ...prev,
      board,
      classLevel,
      academicYear,
      school: school || prev.school,
    }));
    pushToast('Academic context updated', 'success', `${board} · Class ${classLevel} · ${academicYear}`);
  }, [pushToast]);

  const toggleBookmark = useCallback((subjectId: string, chapterId: string, topicId: string) => {
    setSubjects((prev) =>
      prev.map((s) =>
        s.id !== subjectId
          ? s
          : {
              ...s,
              chapters: s.chapters.map((c) =>
                c.id !== chapterId
                  ? c
                  : {
                      ...c,
                      topics: c.topics.map((t) =>
                        t.id !== topicId ? t : { ...t, bookmarked: !t.bookmarked }
                      ),
                    }
              ),
            }
      )
    );
    pushToast('Bookmark updated', 'info');
  }, [pushToast]);

  const toggleRevision = useCallback((subjectId: string, chapterId: string, topicId: string) => {
    setSubjects((prev) =>
      prev.map((s) =>
        s.id !== subjectId
          ? s
          : {
              ...s,
              chapters: s.chapters.map((c) =>
                c.id !== chapterId
                  ? c
                  : {
                      ...c,
                      topics: c.topics.map((t) =>
                        t.id !== topicId ? t : { ...t, inRevision: !t.inRevision }
                      ),
                    }
              ),
            }
      )
    );
    pushToast('Revision schedule updated', 'success');
  }, [pushToast]);

  const markTopicComplete = useCallback((subjectId: string, chapterId: string, topicId: string, completed: boolean) => {
    setSubjects((prev) =>
      prev.map((s) =>
        s.id !== subjectId
          ? s
          : {
              ...s,
              chapters: s.chapters.map((c) =>
                c.id !== chapterId
                  ? c
                  : {
                      ...c,
                      topics: c.topics.map((t) =>
                        t.id !== topicId ? t : { ...t, completed, videoProgressPct: completed ? 100 : t.videoProgressPct }
                      ),
                    }
              ),
            }
      )
    );
    pushToast(completed ? 'Topic marked completed' : 'Topic marked in progress', completed ? 'success' : 'info');
  }, [pushToast]);

  // MANDATORY RULE: Score strictly > 70% automatically unlocks the next chapter.
  // Score <= 70% (including EXACTLY 70%) keeps the next chapter LOCKED!
  const [pendingMarking, setPendingMarking] = useState<Record<string, PendingPaper>>({});
  const queueMarking = (id: string, paper: PendingPaper) => {
    if (role !== 'student') return;
    setPendingMarking(prev => ({...prev, [id]: paper}));
  };

  const recordAssessmentAttempt = useCallback(
    (assessmentId: string, earned: number, possible: number) => {
      const asm = assessments.find((a) => a.id === assessmentId);
      if (!asm) return { unlockedNext: false, message: 'Assessment not found.' };

      const scorePct = rawPercentage(earned, possible);
      const pending = pendingMarking[assessmentId];
      if (scorePct === null || (pending ? role !== 'teacher' : role !== 'student')) {
        return { unlockedNext: false, message: 'No progression decision was made.' };
      }
      if (pending) setPendingMarking(prev => {
        const next = {...prev};
        delete next[assessmentId];
        return next;
      });
      const passed = passesGate(asm, scorePct, true);
      const nowLabel = new Date().toISOString().slice(0, 16).replace('T', ' ');

      setAssessments((prev) =>
        prev.map((a) => (a.id === assessmentId ? { ...a, status: 'Completed', scorePct } : a))
      );

      if (asm.type !== 'Chapter Gate' || !asm.graded || possible !== asm.totalMarks ||
          asm.board !== user.board || asm.classLevel !== user.classLevel) {
        return { unlockedNext: false, message: 'Score recorded without a chapter progression decision.' };
      }

      setSubjects((prev) =>
        prev.map((sub) => {
          if (sub.id !== asm.subjectId) return sub;
          const idx = sub.chapters.findIndex((c) => c.id === asm.chapterId);
          if (idx === -1) return sub;
          const chapters = sub.chapters.map((ch, i) => {
            if (i === idx) {
              return {
                ...ch,
                assessmentScore: scorePct,
                masteryPct: Math.max(ch.masteryPct, scorePct),
                status: passed ? ('completed' as const) : ('in_progress' as const),
                attempts: [
                  ...ch.attempts,
                  { id: `att-${Date.now()}`, date: nowLabel.slice(0, 10), score: scorePct, durationMin: 18 },
                ],
                progressionHistory: [
                  ...ch.progressionHistory,
                  {
                    id: `ph-${Date.now()}`,
                    timestamp: nowLabel,
                    event: passed ? 'Assessment Passed (> 70%)' : 'Assessment Below Unlock Threshold (≤ 70%)',
                    score: scorePct,
                    actor: 'System Rule',
                    note: passed
                      ? `${scorePct}% > ${asm.thresholdPct}%. Next chapter unlocked automatically.`
                      : `${scorePct}% is not strictly greater than ${asm.thresholdPct}%. Next chapter remains locked.`,
                    status: passed ? ('unlocked' as const) : ('locked' as const),
                  },
                ],
              };
            }
            if (i === idx + 1) {
              if (passed && ch.status === 'locked') {
                return {
                  ...ch,
                  status: 'unlocked' as const,
                  lockReason: undefined,
                  progressionHistory: [
                    ...ch.progressionHistory,
                    {
                      id: `ph-next-${Date.now()}`,
                      timestamp: nowLabel,
                      event: 'Chapter Unlocked Automatically',
                      score: scorePct,
                      actor: 'System Rule',
                      note: `Prerequisite Chapter ${sub.chapters[idx].number} scored ${scorePct}% (> ${asm.thresholdPct}%).`,
                      status: 'unlocked' as const,
                    },
                  ],
                };
              }
              if (!passed && ch.status === 'locked') {
                return {
                  ...ch,
                  lockReason: `Requires score strictly greater than ${asm.thresholdPct}% in Chapter ${sub.chapters[idx].number}. Latest score: ${scorePct}%.`,
                };
              }
            }
            return ch;
          });
          return { ...sub, chapters };
        })
      );

      setNotifications((prev) => [
        {
          id: `ntf-${Date.now()}`,
          category: 'Chapter Unlocks',
          title: passed
            ? `Unlocked! Next chapter open (${scorePct}% > 70%)`
            : `Next Chapter Locked (${scorePct}% ≤ 70%)`,
          message: passed
            ? `You scored ${scorePct}% on ${asm.title}. The next chapter is now unlocked.`
            : `You scored ${scorePct}% on ${asm.title}. Strictly > 70% is required to unlock the next chapter.`,
          timestamp: 'Just now',
          read: false,
          severity: passed ? 'success' : 'warning',
          route: 'subjects',
        },
        ...prev,
      ]);

      const message = passed
        ? `Score ${scorePct}% exceeds 70%. Next chapter unlocked automatically!`
        : `Score ${scorePct}% does not exceed 70% (strict rule). Next chapter remains locked.`;
      pushToast(passed ? 'Chapter Unlocked' : 'Next Chapter Locked', passed ? 'success' : 'warning', message);
      return { unlockedNext: passed, message };
    },
    [assessments, pushToast, pendingMarking, role, user]
  );

  const submitOverrideRequest = useCallback(
    (payload: Omit<OverrideRequest, 'id' | 'requestedAt' | 'status' | 'auditHistory'>) => {
      const id = `ovr-${Date.now().toString().slice(-4)}`;
      const nowLabel = new Date().toISOString().slice(0, 16).replace('T', ' ');
      const newReq: OverrideRequest = {
        ...payload,
        id,
        requestedAt: nowLabel,
        status: 'pending',
        auditHistory: [
          {
            timestamp: nowLabel,
            actor: payload.requestedBy,
            action: 'Override Submitted',
            detail: `Requested unlock of ${payload.targetChapterTitle}. Original score (${payload.originalScore}%) preserved read-only.`,
          },
        ],
      };

      setOverrides((prev) => [newReq, ...prev]);

      // Update chapter override status to pending (without changing original score!)
      setSubjects((prev) =>
        prev.map((sub) =>
          sub.id !== payload.subjectId
            ? sub
            : {
                ...sub,
                chapters: sub.chapters.map((ch) => {
                  if (ch.id === payload.chapterId || ch.id === payload.targetChapterId) {
                    return {
                      ...ch,
                      overrideStatus: 'pending',
                      overrideId: id,
                      progressionHistory: [
                        ...ch.progressionHistory,
                        {
                          id: `ph-ovr-${Date.now()}`,
                          timestamp: nowLabel,
                          event: 'Faculty Override Pending',
                          score: payload.originalScore,
                          actor: payload.requestedBy,
                          note: `Review requested without modifying original score (${payload.originalScore}%).`,
                          status: 'pending',
                        },
                      ],
                    };
                  }
                  return ch;
                }),
              }
        )
      );

      setNotifications((prev) => [
        {
          id: `ntf-ovr-${Date.now()}`,
          category: 'Override Approvals',
          title: `Override Request Submitted (${payload.studentName})`,
          message: `${payload.targetChapterTitle} pending coordinator review. Original score remains ${payload.originalScore}%.`,
          timestamp: 'Just now',
          read: false,
          severity: 'info',
          route: 'overrides',
        },
        ...prev,
      ]);

      pushToast('Override Request Submitted', 'success', 'Status set to Pending Approval. Original marks remain unchanged.');
    },
    [pushToast]
  );

  // CRITICAL: Approving an override unlocks target chapter WITHOUT modifying originalScore!
  const decideOverrideRequest = useCallback(
    (overrideId: string, decision: 'approved' | 'rejected' | 'info_requested', reason: string, actorName: string) => {
      const target = overrides.find((o) => o.id === overrideId);
      if (!target) return;
      const nowLabel = new Date().toISOString().slice(0, 16).replace('T', ' ');

      setOverrides((prev) =>
        prev.map((o) =>
          o.id !== overrideId
            ? o
            : {
                ...o,
                status: decision,
                decisionBy: actorName,
                decisionAt: nowLabel,
                decisionReason: reason,
                auditHistory: [
                  ...o.auditHistory,
                  {
                    timestamp: nowLabel,
                    actor: actorName,
                    action:
                      decision === 'approved'
                        ? 'Override Approved'
                        : decision === 'rejected'
                        ? 'Override Rejected'
                        : 'More Info Requested',
                    detail: `${reason} (Original score ${o.originalScore}% unchanged.)`,
                  },
                ],
              }
        )
      );

      setSubjects((prev) =>
        prev.map((sub) =>
          sub.id !== target.subjectId
            ? sub
            : {
                ...sub,
                chapters: sub.chapters.map((ch) => {
                  if (ch.id === target.targetChapterId) {
                    return {
                      ...ch,
                      status: decision === 'approved' ? 'unlocked' : 'locked',
                      overrideStatus: decision,
                      unlockedViaOverride: decision === 'approved' ? true : false,
                      overrideExplanation: reason,
                      lockReason: decision === 'approved' ? undefined : `Override ${decision === 'rejected' ? 'rejected' : 'requires more info'}: ${reason}`,
                      progressionHistory: [
                        ...ch.progressionHistory,
                        {
                          id: `ph-dec-${Date.now()}`,
                          timestamp: nowLabel,
                          event:
                            decision === 'approved'
                              ? 'Override Approved — Chapter Unlocked'
                              : decision === 'rejected'
                              ? 'Override Rejected — Remains Locked'
                              : 'More Information Requested',
                          score: target.originalScore,
                          actor: actorName,
                          note: `${reason} Original score (${target.originalScore}%) NOT modified.`,
                          status: decision,
                        },
                      ],
                    };
                  }
                  if (ch.id === target.chapterId) {
                    return {
                      ...ch,
                      overrideStatus: decision,
                      overrideExplanation: reason,
                      unlockedViaOverride: decision === 'approved',
                    };
                  }
                  return ch;
                }),
              }
        )
      );

      pushToast(
        decision === 'approved'
          ? 'Override Approved'
          : decision === 'rejected'
          ? 'Override Rejected'
          : 'More Information Requested',
        decision === 'approved' ? 'success' : decision === 'rejected' ? 'error' : 'warning',
        `Original score (${target.originalScore}%) preserved unchanged.`
      );
    },
    [overrides, pushToast]
  );

  const updateAssignmentStatus = useCallback((id: string, status: AssignmentItem['status'], fileName?: string) => {
    setAssignments((prev) =>
      prev.map((a) => (a.id === id ? { ...a, status, submittedFile: fileName ?? a.submittedFile } : a))
    );
    pushToast(status === 'Draft' ? 'Draft saved' : 'Assignment submitted', 'success');
  }, [pushToast]);

  const gradeAssignment = useCallback((id: string, marks: number, feedback: string) => {
    setAssignments((prev) =>
      prev.map((a) => (a.id === id ? { ...a, obtainedMarks: marks, feedback, status: 'Graded' } : a))
    );
    pushToast('Marks and feedback published', 'success');
  }, [pushToast]);

  const updateMediaLifecycle = useCallback((id: string, lifecycle: ContentLifecycle) => {
    setMedia((prev) => prev.map((m) => (m.id === id ? { ...m, lifecycle, archived: lifecycle === 'Archived' } : m)));
    pushToast(`Content moved to ${lifecycle}`, 'success');
  }, [pushToast]);

  const toggleMediaArchive = useCallback((id: string, archived: boolean) => {
    setMedia((prev) =>
      prev.map((m) => (m.id === id ? { ...m, archived, lifecycle: archived ? 'Archived' : 'Draft' } : m))
    );
    pushToast(archived ? 'Asset archived' : 'Asset restored', 'info');
  }, [pushToast]);

  const deleteMedia = useCallback((id: string) => {
    setMedia((prev) => prev.filter((m) => m.id !== id));
    pushToast('Asset deleted permanently', 'warning');
  }, [pushToast]);

  const addMediaAsset = useCallback((asset: Omit<MediaAsset, 'id' | 'updatedAt'>) => {
    setMedia((prev) => [
      {
        ...asset,
        id: `med-${Date.now()}`,
        updatedAt: new Date().toISOString().slice(0, 10),
      },
      ...prev,
    ]);
    pushToast('Resource uploaded to library', 'success', asset.title);
  }, [pushToast]);

  const renameMedia = useCallback((id: string, title: string) => {
    setMedia((prev) => prev.map((m) => (m.id === id ? { ...m, title } : m)));
    pushToast('Asset renamed', 'info');
  }, [pushToast]);

  const markNotificationRead = useCallback((id: string) => {
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, read: true } : n)));
  }, []);

  const markAllNotificationsRead = useCallback(() => {
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
    pushToast('All notifications marked read', 'info');
  }, [pushToast]);

  const updateTicket = useCallback((id: string, patch: Partial<SupportTicket>) => {
    setTickets((prev) => prev.map((t) => (t.id === id ? { ...t, ...patch } : t)));
    pushToast(`Ticket ${id} updated`, 'success');
  }, [pushToast]);

  const saveNote = useCallback((title: string, body: string, source: string) => {
    setNotes((prev) => [
      { id: `n-${Date.now()}`, title, body, source, createdAt: new Date().toISOString().slice(0, 10) },
      ...prev,
    ]);
    pushToast('Saved to Notes', 'success', title);
  }, [pushToast]);

  return (
    <LMSContext.Provider
      value={{
        isAuthenticated,
        role,
        user,
        signIn,
        signOut,
        switchRole,
        updateAcademicContext,
        activeRoute,
        routeParams,
        navigate,
        language,
        setLanguage,
        lowBandwidth,
        setLowBandwidth,
        reducedMotion,
        setReducedMotion,
        offlineMode,
        setOfflineMode,
        gradedExamActive,
        setGradedExamActive,
        globalSearch,
        setGlobalSearch,
        subjects,
        assessments,
        assignments,
        overrides,
        media,
        notifications,
        tickets,
        notes,
        toggleBookmark,
        toggleRevision,
        markTopicComplete,
        pendingMarking, queueMarking, recordAssessmentAttempt,
        submitOverrideRequest,
        decideOverrideRequest,
        updateAssignmentStatus,
        gradeAssignment,
        updateMediaLifecycle,
        toggleMediaArchive,
        deleteMedia,
        addMediaAsset,
        renameMedia,
        markNotificationRead,
        markAllNotificationsRead,
        updateTicket,
        saveNote,
        toasts,
        pushToast,
        dismissToast,
      }}
    >
      {children}
    </LMSContext.Provider>
  );
};

export function useLMS(): LMSContextValue {
  const ctx = useContext(LMSContext);
  if (!ctx) throw new Error('useLMS must be used inside LMSProvider');
  return ctx;
}
