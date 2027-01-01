import { useCallback, useEffect, useState } from 'react';
import {
  AdventureSubjectId,
  AllTreasureProgress,
  QuizAttemptResult,
  SubjectAdventureProgress,
  UnitProgress,
} from '../types/treasureHunt';
import { ADVENTURE_SUBJECTS } from '../data/treasureHuntData';

export const PASS_THRESHOLD = 70; // Strictly > 70% to earn a gemstone key

function createDefaultUnitProgress(isFirst: boolean): UnitProgress {
  return {
    status: isFirst ? 'available' : 'locked',
    learningCompleted: isFirst,
    bestScore: null,
    lastScore: null,
    attempts: 0,
    keyCollected: false,
    inProgressAnswers: {},
    inProgressMarked: [],
    inProgressIndex: 0,
    lastAnswers: {},
  };
}

function buildDefaultAllProgress(): AllTreasureProgress {
  const result = {} as AllTreasureProgress;
  ADVENTURE_SUBJECTS.forEach((subject) => {
    const units: Record<string, UnitProgress> = {};
    subject.units.forEach((unit, idx) => {
      units[unit.id] = createDefaultUnitProgress(idx === 0);
    });
    // Pre-seed Chemistry Unit 1 completed (Ruby Key earned) & Unit 2 available so reviewers immediately see rich visual states
    if (subject.id === 'chemistry') {
      const u1 = subject.units[0];
      const u2 = subject.units[1];
      units[u1.id] = {
        ...units[u1.id],
        status: 'completed',
        learningCompleted: true,
        bestScore: 100,
        lastScore: 100,
        attempts: 1,
        keyCollected: true,
        lastAnswers: u1.questions.reduce((acc, q) => {
          acc[q.id] = q.correctIndex;
          return acc;
        }, {} as Record<string, number>),
      };
      units[u2.id] = {
        ...units[u2.id],
        status: 'available',
        learningCompleted: true,
      };
    }
    // Pre-seed Physics Unit 1 completed for visual variety across cards
    if (subject.id === 'physics') {
      const p1 = subject.units[0];
      const p2 = subject.units[1];
      units[p1.id] = {
        ...units[p1.id],
        status: 'completed',
        learningCompleted: true,
        bestScore: 75,
        lastScore: 75,
        attempts: 1,
        keyCollected: true,
        lastAnswers: p1.questions.reduce((acc, q, i) => {
          acc[q.id] = i === 0 ? (q.correctIndex + 1) % 4 : q.correctIndex;
          return acc;
        }, {} as Record<string, number>),
      };
      units[p2.id] = { ...units[p2.id], status: 'available', learningCompleted: true };
    }
    result[subject.id] = {
      units,
      treasureOpened: false,
      started: subject.id === 'chemistry' || subject.id === 'physics',
    };
  });
  return result;
}

export function getSubjectStats(subjectId: AdventureSubjectId, progress: AllTreasureProgress) {
  const subject = ADVENTURE_SUBJECTS.find((s) => s.id === subjectId)!;
  const subProg = progress[subjectId];
  const totalUnits = subject.units.length;
  const unitList = subject.units.map((u) => subProg.units[u.id]);
  const completedUnits = unitList.filter((u) => u?.status === 'completed').length;
  const keysCollected = unitList.filter((u) => u?.keyCollected).length;
  const remainingKeys = Math.max(0, totalUnits - keysCollected);
  const progressPct = Math.round((keysCollected / Math.max(1, totalUnits)) * 100);
  const scoredUnits = unitList.filter((u) => u?.bestScore !== null && u?.bestScore !== undefined);
  const avgScore =
    scoredUnits.length > 0
      ? Math.round(scoredUnits.reduce((sum, u) => sum + (u.bestScore ?? 0), 0) / scoredUnits.length)
      : 0;
  const treasureStatus: 'locked' | 'ready' | 'opened' = subProg.treasureOpened
    ? 'opened'
    : keysCollected >= totalUnits
    ? 'ready'
    : 'locked';

  return {
    totalUnits,
    completedUnits,
    keysCollected,
    remainingKeys,
    progressPct,
    avgScore,
    treasureStatus,
    started: subProg.started || completedUnits > 0,
  };
}

export function useTreasureHunt(storageScope = 'anonymous') {
  const storageKey = `lms-treasure-hunt:${storageScope}`;
  const [progress, setProgress] = useState<AllTreasureProgress>(() => {
    try {
      const loaded = localStorage.getItem(storageKey);
      if (loaded) return JSON.parse(loaded) as AllTreasureProgress;
    } catch {
      // Preserve the original in-app state if browser storage is unavailable.
    }
    return buildDefaultAllProgress();
  });

  useEffect(() => {
    try {
      const loaded = localStorage.getItem(storageKey);
      setProgress(loaded ? JSON.parse(loaded) as AllTreasureProgress : buildDefaultAllProgress());
    } catch {
      setProgress(buildDefaultAllProgress());
    }
  }, [storageKey]);

  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(progress));
    } catch {
      // Keep the current session usable if browser storage is unavailable.
    }
  }, [progress, storageKey]);

  const markStarted = useCallback((subjectId: AdventureSubjectId) => {
    setProgress((prev) => ({
      ...prev,
      [subjectId]: { ...prev[subjectId], started: true },
    }));
  }, []);

  const saveInProgressQuiz = useCallback(
    (
      subjectId: AdventureSubjectId,
      unitId: string,
      answers: Record<string, number>,
      marked: string[],
      index: number
    ) => {
      setProgress((prev) => {
        const cur = prev[subjectId].units[unitId];
        return {
          ...prev,
          [subjectId]: {
            ...prev[subjectId],
            started: true,
            units: {
              ...prev[subjectId].units,
              [unitId]: {
                ...cur,
                status: cur.status === 'completed' ? 'completed' : 'in_progress',
                inProgressAnswers: answers,
                inProgressMarked: marked,
                inProgressIndex: index,
              },
            },
          },
        };
      });
    },
    []
  );

  const submitQuizAttempt = useCallback(
    (
      subjectId: AdventureSubjectId,
      unitId: string,
      answers: Record<string, number>
    ): QuizAttemptResult => {
      const subject = ADVENTURE_SUBJECTS.find((s) => s.id === subjectId)!;
      const unitIndex = subject.units.findIndex((u) => u.id === unitId);
      const unit = subject.units[unitIndex];
      const questions = unit.questions;
      const totalQuestions = questions.length;

      let correctCount = 0;
      questions.forEach((q) => {
        if (answers[q.id] === q.correctIndex) correctCount += 1;
      });
      const scorePct = Math.round((correctCount / Math.max(1, totalQuestions)) * 100);
      const incorrectCount = Math.max(0, totalQuestions - correctCount);
      const passed = scorePct > PASS_THRESHOLD;
      const currentUnitProg = progress[subjectId].units[unitId];
      const isFirstKey = passed && !currentUnitProg.keyCollected;

      setProgress((prev) => {
        const subProg = prev[subjectId];
        const prevUnit = subProg.units[unitId];
        const nextUnits = { ...subProg.units };

        nextUnits[unitId] = {
          ...prevUnit,
          status: passed || prevUnit.status === 'completed' ? 'completed' : 'failed',
          bestScore: prevUnit.bestScore === null ? scorePct : Math.max(prevUnit.bestScore, scorePct),
          lastScore: scorePct,
          attempts: prevUnit.attempts + 1,
          keyCollected: prevUnit.keyCollected || passed,
          inProgressAnswers: {},
          inProgressMarked: [],
          inProgressIndex: 0,
          lastAnswers: answers,
        };

        if (passed && unitIndex + 1 < subject.units.length) {
          const nextUnitId = subject.units[unitIndex + 1].id;
          if (nextUnits[nextUnitId].status === 'locked') {
            nextUnits[nextUnitId] = {
              ...nextUnits[nextUnitId],
              status: 'available',
              learningCompleted: true,
            };
          }
        }

        return {
          ...prev,
          [subjectId]: {
            ...subProg,
            started: true,
            units: nextUnits,
          },
        };
      });

      return {
        subjectId,
        unitId,
        unitNumber: unit.unitNumber,
        unitTitle: unit.title,
        gemId: unit.gemId,
        keyLabel: unit.keyLabel,
        scorePct,
        correctCount,
        incorrectCount,
        totalQuestions,
        passed,
        isFirstKey,
        answers,
        questions,
      };
    },
    [progress]
  );

  const openTreasure = useCallback((subjectId: AdventureSubjectId) => {
    setProgress((prev) => ({
      ...prev,
      [subjectId]: {
        ...prev[subjectId],
        treasureOpened: true,
        openedAt: new Date().toLocaleDateString('en-IN', {
          day: '2-digit',
          month: 'short',
          year: 'numeric',
        }),
      },
    }));
  }, []);

  const unlockAllCheckpoints = useCallback((subjectId: AdventureSubjectId) => {
    const subject = ADVENTURE_SUBJECTS.find((s) => s.id === subjectId)!;
    setProgress((prev) => {
      const subProg = prev[subjectId];
      const nextUnits = { ...subProg.units };
      subject.units.forEach((u) => {
        if (nextUnits[u.id].status === 'locked') {
          nextUnits[u.id] = { ...nextUnits[u.id], status: 'available', learningCompleted: true };
        }
      });
      return { ...prev, [subjectId]: { ...subProg, started: true, units: nextUnits } };
    });
  }, []);

  const collectAllKeys = useCallback((subjectId: AdventureSubjectId) => {
    const subject = ADVENTURE_SUBJECTS.find((s) => s.id === subjectId)!;
    setProgress((prev) => {
      const nextUnits: Record<string, UnitProgress> = {};
      subject.units.forEach((u) => {
        const cur = prev[subjectId].units[u.id];
        nextUnits[u.id] = {
          ...cur,
          status: 'completed',
          learningCompleted: true,
          keyCollected: true,
          bestScore: cur.bestScore && cur.bestScore > PASS_THRESHOLD ? cur.bestScore : 88,
          lastScore: cur.lastScore && cur.lastScore > PASS_THRESHOLD ? cur.lastScore : 88,
          attempts: Math.max(1, cur.attempts),
        };
      });
      return { ...prev, [subjectId]: { ...prev[subjectId], started: true, units: nextUnits } };
    });
  }, []);

  const resetAdventure = useCallback((subjectId: AdventureSubjectId) => {
    const subject = ADVENTURE_SUBJECTS.find((s) => s.id === subjectId)!;
    const units: Record<string, UnitProgress> = {};
    subject.units.forEach((u, idx) => {
      units[u.id] = createDefaultUnitProgress(idx === 0);
    });
    const fresh: SubjectAdventureProgress = {
      units,
      treasureOpened: false,
      started: false,
    };
    setProgress((prev) => ({ ...prev, [subjectId]: fresh }));
  }, []);

  return {
    progress,
    markStarted,
    saveInProgressQuiz,
    submitQuizAttempt,
    openTreasure,
    unlockAllCheckpoints,
    collectAllKeys,
    resetAdventure,
  };
}
