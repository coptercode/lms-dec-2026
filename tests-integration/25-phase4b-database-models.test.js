require('./helpers/envSetup');

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');

const { assertTestDatabase } = require('./helpers/envSetup');
const {
  createTracker,
  cleanupTracked,
  loginAs,
  seedSchoolContext,
} = require('./helpers/dbFixture');

const prisma = require('../src/config/prisma');
const app = require('../src/app');

describe('Phase 4B Integration: New Schema Models, CHECK/Unique Constraints, Revisions & Correction Logs', () => {
  const tracker = createTracker();
  let ctxA;
  let tokensA;

  before(async () => {
    const activeDb = await assertTestDatabase(prisma);
    assert.equal(activeDb, 'lms_test');

    ctxA = await seedSchoolContext(prisma, tracker, 'ph4b');
    tokensA = {
      teacher: await loginAs(app, ctxA.users.teacher.email, ctxA.password),
      student: await loginAs(app, ctxA.users.student.email, ctxA.password),
    };
  });

  after(async () => {
    try {
      await cleanupTracked(prisma, tracker);
    } finally {
      await prisma.$disconnect();
    }
  });

  it('enforces ContentAssignment & ContentProgress CHECK constraints and partial unique indexes', async () => {
    const mat = await prisma.studyMaterial.create({
      data: {
        schoolId: ctxA.school.id,
        topicId: ctxA.topic1.id,
        createdById: ctxA.users.teacher.id,
        title: 'Nullable URL File Material',
        type: 'pdf',
        url: null,
        status: 'published',
      },
    });
    assert.equal(mat.url, null);

    // Valid section assignment
    const assign = await prisma.contentAssignment.create({
      data: {
        schoolId: ctxA.school.id,
        contentKind: 'study_material',
        studyMaterialId: mat.id,
        targetType: 'section',
        sectionId: ctxA.sectionA.id,
        assignedById: ctxA.users.teacher.id,
        isRequired: true,
      },
    });
    assert.ok(assign.id);

    // Invalid polymorphic row (missing studyMaterialId when contentKind='study_material') rejected by DB CHECK
    await assert.rejects(() =>
      prisma.contentAssignment.create({
        data: {
          schoolId: ctxA.school.id,
          contentKind: 'study_material',
          targetType: 'section',
          sectionId: ctxA.sectionA.id,
          assignedById: ctxA.users.teacher.id,
        },
      })
    );

    // Valid ContentProgress + out-of-range percentage CHECK + duplicate partial unique rejection
    const prog = await prisma.contentProgress.create({
      data: {
        schoolId: ctxA.school.id,
        studentId: ctxA.profiles.student.id,
        contentKind: 'study_material',
        studyMaterialId: mat.id,
        status: 'in_progress',
        watchedSeconds: 120,
        durationSeconds: 300,
        lastPositionSeconds: 120,
        completionPercentage: 40,
      },
    });
    assert.equal(prog.completionPercentage, 40);

    // Duplicate (studentId, studyMaterialId) rejected by partial unique index
    await assert.rejects(() =>
      prisma.contentProgress.create({
        data: {
          schoolId: ctxA.school.id,
          studentId: ctxA.profiles.student.id,
          contentKind: 'study_material',
          studyMaterialId: mat.id,
          status: 'completed',
          completionPercentage: 100,
        },
      })
    );

    // Invalid >100 completionPercentage rejected by DB CHECK
    await assert.rejects(() =>
      prisma.contentProgress.update({
        where: { id: prog.id },
        data: { completionPercentage: 150 },
      })
    );
  });

  it('supports LiveClass lifecycle & LiveClassAttendance unique constraint, Reminders, LeaveRequest CHECK, and StudentEnrollmentHistory', async () => {
    const lc = await prisma.liveClass.create({
      data: {
        schoolId: ctxA.school.id,
        sectionId: ctxA.sectionA.id,
        subjectId: ctxA.subject.id,
        teacherId: ctxA.profiles.teacher.id,
        title: 'Phase 4B Live Session',
        description: 'Revision session',
        meetingUrl: 'https://meet.example.com/ph4b',
        provider: 'custom',
        status: 'scheduled',
        scheduledStart: new Date('2026-11-01T09:00:00Z'),
        scheduledEnd: new Date('2026-11-01T10:00:00Z'),
      },
    });
    assert.equal(lc.status, 'scheduled');

    await prisma.liveClassAttendance.create({
      data: {
        schoolId: ctxA.school.id,
        liveClassId: lc.id,
        studentId: ctxA.profiles.student.id,
        status: 'present',
        durationMinutes: 55,
      },
    });

    // Duplicate (liveClassId, studentId) rejected
    await assert.rejects(() =>
      prisma.liveClassAttendance.create({
        data: {
          schoolId: ctxA.school.id,
          liveClassId: lc.id,
          studentId: ctxA.profiles.student.id,
          status: 'late',
        },
      })
    );

    // Reminder creation
    const rem = await prisma.reminder.create({
      data: {
        schoolId: ctxA.school.id,
        userId: ctxA.users.student.id,
        createdById: ctxA.users.teacher.id,
        title: 'Upcoming Live Session',
        entityType: 'live_class',
        entityId: lc.id,
        remindAt: new Date('2026-11-01T08:45:00Z'),
      },
    });
    assert.equal(rem.isSent, false);

    // LeaveRequest endDate < startDate rejected by CHECK
    await assert.rejects(() =>
      prisma.leaveRequest.create({
        data: {
          schoolId: ctxA.school.id,
          studentId: ctxA.profiles.student.id,
          requestedById: ctxA.users.parent.id,
          startDate: new Date('2026-10-10'),
          endDate: new Date('2026-10-08'),
          reason: 'Invalid range',
        },
      })
    );

    // Holiday DB unique constraint [academicYearId, date]
    await prisma.holiday.create({
      data: {
        schoolId: ctxA.school.id,
        academicYearId: ctxA.academicYear.id,
        title: 'Holiday Unique Check',
        date: new Date('2026-12-25'),
      },
    });
    await assert.rejects(() =>
      prisma.holiday.create({
        data: {
          schoolId: ctxA.school.id,
          academicYearId: ctxA.academicYear.id,
          title: 'Dup Date',
          date: new Date('2026-12-25'),
        },
      })
    );

    // StudentEnrollmentHistory unique [studentId, academicYearId]
    const hist = await prisma.studentEnrollmentHistory.create({
      data: {
        schoolId: ctxA.school.id,
        studentId: ctxA.profiles.student.id,
        academicYearId: ctxA.academicYear.id,
        sectionId: ctxA.sectionA.id,
        rollNumber: '10A-01',
      },
    });
    assert.ok(hist.id);
    await assert.rejects(() =>
      prisma.studentEnrollmentHistory.create({
        data: {
          schoolId: ctxA.school.id,
          studentId: ctxA.profiles.student.id,
          academicYearId: ctxA.academicYear.id,
          sectionId: ctxA.sectionB.id,
        },
      })
    );

    // AiUsageLog new observability fields
    const usage = await prisma.aiUsageLog.create({
      data: {
        schoolId: ctxA.school.id,
        userId: ctxA.users.student.id,
        feature: 'tutor',
        provider: 'gemini',
        model: 'gemini-2.0-flash',
        promptTokens: 100,
        completionTokens: 50,
        tokensUsed: 150,
        estimatedCostUsd: 0.0004,
      },
    });
    assert.equal(usage.tokensUsed, 150);
  });

  it('tracks AssignmentSubmission revisions, late flag, ProjectMilestones, and AttendanceCorrectionLog via API', async () => {
    // 1. Project assignment with past dueDate -> late submission + resubmission revisions
    const asgRes = await request(app)
      .post('/api/v1/assignments')
      .set('Authorization', `Bearer ${tokensA.teacher}`)
      .send({
        subjectId: ctxA.subject.id,
        sectionId: ctxA.sectionA.id,
        assignmentType: 'project',
        title: 'Solar Model Project',
        description: 'Build and document model',
        dueDate: '2026-01-01T00:00:00Z',
        maxMarks: 50,
        allowLate: true,
        maxResubmissions: 2,
      });
    assert.equal(asgRes.status, 201);
    assert.equal(asgRes.body.data.assignmentType, 'project');

    const ms = await prisma.projectMilestone.create({
      data: {
        assignmentId: asgRes.body.data.id,
        title: 'Proposal',
        orderIndex: 1,
        dueDate: new Date('2026-01-01T00:00:00Z'),
        maxMarks: 10,
      },
    });
    assert.ok(ms.id);

    const sub1 = await request(app)
      .post(`/api/v1/assignments/${asgRes.body.data.id}/submit`)
      .set('Authorization', `Bearer ${tokensA.student}`)
      .send({ submissionText: 'Draft 1' });
    assert.equal(sub1.status, 201);
    assert.equal(sub1.body.data.isLate, true);
    assert.equal(sub1.body.data.status, 'late');
    assert.equal(sub1.body.data.attemptNumber, 1);

    const sub2 = await request(app)
      .post(`/api/v1/assignments/${asgRes.body.data.id}/submit`)
      .set('Authorization', `Bearer ${tokensA.student}`)
      .send({ submissionText: 'Revision 2' });
    assert.equal(sub2.status, 201);
    assert.equal(sub2.body.data.attemptNumber, 2);

    const revs = await prisma.submissionRevision.findMany({
      where: { submissionId: sub1.body.data.id },
      orderBy: { revisionNumber: 'asc' },
    });
    assert.equal(revs.length, 2);
    assert.equal(revs[0].submissionText, 'Draft 1');
    assert.equal(revs[1].submissionText, 'Revision 2');

    // 2. Attendance status change automatically writes AttendanceCorrectionLog
    const m1 = await request(app)
      .post('/api/v1/attendance/students/bulk')
      .set('Authorization', `Bearer ${tokensA.teacher}`)
      .send({
        sectionId: ctxA.sectionA.id,
        date: '2026-07-15',
        records: [{ studentId: ctxA.profiles.student.id, status: 'absent' }],
      });
    assert.equal(m1.status, 201);

    const m2 = await request(app)
      .post('/api/v1/attendance/students/bulk')
      .set('Authorization', `Bearer ${tokensA.teacher}`)
      .send({
        sectionId: ctxA.sectionA.id,
        date: '2026-07-15',
        records: [{ studentId: ctxA.profiles.student.id, status: 'present', remarks: 'Medical note verified' }],
      });
    assert.equal(m2.status, 201);

    const logs = await prisma.attendanceCorrectionLog.findMany({
      where: { attendanceId: m1.body.data[0].id },
    });
    assert.equal(logs.length, 1);
    assert.equal(logs[0].previousStatus, 'absent');
    assert.equal(logs[0].newStatus, 'present');
    assert.equal(logs[0].reason, 'Medical note verified');
  });
});
