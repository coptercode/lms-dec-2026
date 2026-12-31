const crypto = require('crypto');
const prisma = require('../../config/prisma');
const { AppError } = require('../../utils/errors');
const { assertTeacherCanAccessAssessment } = require('../../utils/ownership');
const { escapeCsvCell } = require('../../utils/csv');

function round2(val) {
  return Math.round((Number(val) || 0) * 100) / 100;
}

function deterministicShuffle(items, seed) {
  return items
    .map((item, idx) => ({
      item,
      key: crypto.createHash('sha256').update(`${seed}:${idx}`).digest('hex'),
    }))
    .sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0))
    .map((entry) => entry.item);
}

function computeMedian(sortedValues) {
  if (sortedValues.length === 0) return 0;
  const mid = Math.floor(sortedValues.length / 2);
  if (sortedValues.length % 2 === 1) {
    return round2(sortedValues[mid]);
  }
  return round2((sortedValues[mid - 1] + sortedValues[mid]) / 2);
}

function computeStdDev(values, mean) {
  if (values.length === 0) return 0;
  const variance = values.reduce((acc, v) => acc + (v - mean) ** 2, 0) / values.length;
  return round2(Math.sqrt(variance));
}

function buildScoreBuckets(percentages) {
  const buckets = [
    { label: '0-20', min: 0, max: 20, count: 0 },
    { label: '21-40', min: 20.0001, max: 40, count: 0 },
    { label: '41-60', min: 40.0001, max: 60, count: 0 },
    { label: '61-70', min: 60.0001, max: 70, count: 0 },
    { label: '71-85', min: 70.0001, max: 85, count: 0 },
    { label: '86-100', min: 85.0001, max: 100, count: 0 },
  ];
  for (const pct of percentages) {
    const clamped = Math.max(0, Math.min(100, Number(pct) || 0));
    const bucket = buckets.find((b) => clamped >= b.min && clamped <= b.max) || buckets[buckets.length - 1];
    bucket.count++;
  }
  return buckets.map(({ label, count }) => ({ label, count }));
}

async function getAssessmentAnalytics(assessmentId, schoolId, actor) {
  const assessment = await prisma.assessment.findFirst({
    where: { id: assessmentId, schoolId },
    include: {
      subject: { select: { id: true, name: true, code: true } },
      questions: { orderBy: { orderIndex: 'asc' } },
      attempts: {
        include: {
          student: {
            select: {
              id: true,
              sectionId: true,
              admissionNo: true,
              user: { select: { fullName: true } },
              section: { select: { id: true, name: true } },
            },
          },
          responses: true,
        },
      },
    },
  });

  if (!assessment) throw new AppError(404, 'Assessment not found');
  await assertTeacherCanAccessAssessment(
    actor,
    schoolId,
    { sectionId: assessment.sectionId, subjectId: assessment.subjectId },
    'Access denied: you are not assigned to view analytics for this assessment'
  );

  const attempts = assessment.attempts;
  const inProgressCount = attempts.filter((a) => a.status === 'in_progress').length;
  const submittedPendingCount = attempts.filter((a) => a.status === 'submitted').length;
  const gradedAttempts = attempts.filter((a) => a.status === 'graded');
  const autoSubmittedCount = attempts.filter((a) => a.isAutoSubmitted).length;
  const uniqueStudents = new Set(attempts.map((a) => a.studentId)).size;

  const percentages = gradedAttempts.map((a) => Number(a.percentage || 0)).sort((a, b) => a - b);
  const scores = gradedAttempts.map((a) => Number(a.totalScore || 0));
  const passCount = gradedAttempts.filter((a) => a.isPassed).length;
  const failCount = gradedAttempts.length - passCount;
  const avgPct =
    percentages.length > 0
      ? round2(percentages.reduce((acc, v) => acc + v, 0) / percentages.length)
      : 0;
  const avgScore =
    scores.length > 0
      ? round2(scores.reduce((acc, v) => acc + v, 0) / scores.length)
      : 0;

  const sectionBuckets = new Map();
  for (const att of gradedAttempts) {
    const secId = att.student.sectionId || 'unassigned';
    const secName = att.student.section?.name || 'Unassigned';
    if (!sectionBuckets.has(secId)) {
      sectionBuckets.set(secId, { sectionId: secId === 'unassigned' ? null : secId, sectionName: secName, percentages: [], passCount: 0 });
    }
    const entry = sectionBuckets.get(secId);
    entry.percentages.push(Number(att.percentage || 0));
    if (att.isPassed) entry.passCount++;
  }

  const sectionBreakdown = [...sectionBuckets.values()].map((s) => ({
    sectionId: s.sectionId,
    sectionName: s.sectionName,
    gradedCount: s.percentages.length,
    averagePercentage: round2(s.percentages.reduce((a, b) => a + b, 0) / s.percentages.length),
    passRatePercentage: round2((s.passCount / s.percentages.length) * 100),
  }));

  const responsesByQuestion = new Map();
  for (const q of assessment.questions) responsesByQuestion.set(q.id, []);
  for (const att of gradedAttempts) {
    for (const r of att.responses) {
      if (responsesByQuestion.has(r.questionId)) {
        responsesByQuestion.get(r.questionId).push(r);
      }
    }
  }

  const itemAnalysis = assessment.questions.map((q) => {
    const qResponses = responsesByQuestion.get(q.id) || [];
    let correctCount = 0;
    let incorrectCount = 0;
    let skippedCount = 0;
    let marksSum = 0;
    const distractorCounts =
      q.questionType === 'mcq' || q.questionType === 'multiple_select' ? {} : null;

    for (const r of qResponses) {
      marksSum += Number(r.marksAwarded || 0);
      const isEmpty =
        r.answer === null ||
        r.answer === undefined ||
        (typeof r.answer === 'string' && r.answer.trim() === '') ||
        (Array.isArray(r.answer) && r.answer.length === 0) ||
        (typeof r.answer === 'object' && !Array.isArray(r.answer) && Object.keys(r.answer).length === 0);

      if (isEmpty) {
        skippedCount++;
      } else if (r.isCorrect === true) {
        correctCount++;
      } else {
        incorrectCount++;
      }

      if (distractorCounts && !isEmpty) {
        if (q.questionType === 'mcq' && typeof r.answer === 'string') {
          const key = r.answer.trim();
          distractorCounts[key] = (distractorCounts[key] || 0) + 1;
        } else if (q.questionType === 'multiple_select' && Array.isArray(r.answer)) {
          for (const opt of r.answer) {
            if (typeof opt === 'string' && opt.trim()) {
              const key = opt.trim();
              distractorCounts[key] = (distractorCounts[key] || 0) + 1;
            }
          }
        }
      }
    }

    const totalGraded = qResponses.length;
    return {
      questionId: q.id,
      orderIndex: q.orderIndex,
      questionType: q.questionType,
      prompt: q.prompt,
      maxMarks: q.marks,
      responseCount: totalGraded,
      correctCount,
      incorrectCount,
      skippedCount,
      accuracyPercentage: totalGraded > 0 ? round2((correctCount / totalGraded) * 100) : 0,
      averageMarks: totalGraded > 0 ? round2(marksSum / totalGraded) : 0,
      ...(distractorCounts ? { distractorCounts } : {}),
    };
  });

  return {
    assessment: {
      id: assessment.id,
      title: assessment.title,
      type: assessment.type,
      subject: assessment.subject,
      totalMarks: assessment.totalMarks,
      passPercentage: assessment.passPercentage,
      isPublished: assessment.isPublished,
      isResultPublished: assessment.isResultPublished,
    },
    summary: {
      totalAttempts: attempts.length,
      inProgressCount,
      submittedPendingCount,
      gradedCount: gradedAttempts.length,
      autoSubmittedCount,
      uniqueStudents,
      passCount,
      failCount,
      passRatePercentage: gradedAttempts.length > 0 ? round2((passCount / gradedAttempts.length) * 100) : 0,
      averageScore: avgScore,
      averagePercentage: avgPct,
      minPercentage: percentages.length > 0 ? round2(percentages[0]) : 0,
      maxPercentage: percentages.length > 0 ? round2(percentages[percentages.length - 1]) : 0,
      medianPercentage: computeMedian(percentages),
      stdDevPercentage: computeStdDev(percentages, avgPct),
    },
    scoreDistribution: buildScoreBuckets(percentages),
    sectionBreakdown,
    itemAnalysis,
  };
}

async function exportAssessmentAnalyticsCsv(assessmentId, schoolId, actor) {
  const assessment = await prisma.assessment.findFirst({
    where: { id: assessmentId, schoolId },
    include: {
      attempts: {
        orderBy: [{ startedAt: 'asc' }],
        include: {
          student: {
            select: {
              admissionNo: true,
              rollNumber: true,
              user: { select: { fullName: true } },
              section: { select: { name: true } },
            },
          },
        },
      },
    },
  });

  if (!assessment) throw new AppError(404, 'Assessment not found');
  await assertTeacherCanAccessAssessment(
    actor,
    schoolId,
    { sectionId: assessment.sectionId, subjectId: assessment.subjectId },
    'Access denied: you are not assigned to export analytics for this assessment'
  );

  const headers = [
    'AttemptNumber',
    'StudentName',
    'AdmissionNo',
    'Section',
    'Status',
    'AutoSubmitted',
    'AutoScore',
    'ManualScore',
    'TotalScore',
    'TotalMarks',
    'Percentage',
    'Passed',
    'StartedAt',
    'SubmittedAt',
    'GradedAt',
  ];

  const rows = assessment.attempts.map((a) => [
    a.attemptNumber,
    a.student.user.fullName,
    a.student.admissionNo,
    a.student.section?.name || '',
    a.status,
    a.isAutoSubmitted ? 'yes' : 'no',
    a.autoScore,
    a.manualScore,
    a.totalScore,
    assessment.totalMarks,
    a.percentage,
    a.status === 'graded' ? (a.isPassed ? 'yes' : 'no') : '',
    a.startedAt ? a.startedAt.toISOString() : '',
    a.submittedAt ? a.submittedAt.toISOString() : '',
    a.gradedAt ? a.gradedAt.toISOString() : '',
  ]);

  const csvLines = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((r) => r.map(escapeCsvCell).join(',')),
  ];

  const safeTitle = assessment.title.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 60) || 'assessment';
  return {
    filename: `${safeTitle}_analytics.csv`,
    csv: csvLines.join('\r\n'),
  };
}

module.exports = {
  deterministicShuffle,
  computeMedian,
  computeStdDev,
  buildScoreBuckets,
  escapeCsvCell,
  getAssessmentAnalytics,
  exportAssessmentAnalyticsCsv,
};
