const prisma = require('../../config/prisma');
const { AppError } = require('../../utils/errors');
const { assertParentOwnsStudent } = require('../../middleware/auth');
const {
  assertSchoolRecord,
  assertSectionInSchool,
  assertTeacherAssignedToSectionSubject,
  assertTeacherCanGrade,
  getTeacherAssignedScopes,
} = require('../../utils/ownership');
const { parsePagination, paginatedResponse } = require('../../utils/pagination');
const { logAudit } = require('../../utils/audit');
const { notifyAssignmentCreated, notifyAssignmentGraded } = require('../notifications/triggers');

async function validateAndDedupeTargets(schoolId, subjectId, targets, actor) {
  if (!Array.isArray(targets) || targets.length === 0) return [];
  const seenSections = new Set();
  const seenStudents = new Set();
  const normalized = [];

  for (const t of targets) {
    if (t.targetType === 'section') {
      if (seenSections.has(t.sectionId)) continue;
      seenSections.add(t.sectionId);
      await assertSectionInSchool(t.sectionId, schoolId);
      await assertTeacherAssignedToSectionSubject(
        actor,
        schoolId,
        { sectionId: t.sectionId, subjectId },
        'You are not assigned to target this section for this subject'
      );
      normalized.push({ schoolId, targetType: 'section', sectionId: t.sectionId, studentId: null });
    } else if (t.targetType === 'student') {
      if (seenStudents.has(t.studentId)) continue;
      seenStudents.add(t.studentId);
      const student = await prisma.studentProfile.findFirst({
        where: { id: t.studentId, schoolId },
        select: { id: true, sectionId: true },
      });
      if (!student) throw new AppError(404, 'Target student not found in this school');
      if (actor.role === 'teacher') {
        if (!student.sectionId) {
          throw new AppError(403, 'Target student is not enrolled in an assigned section');
        }
        await assertTeacherAssignedToSectionSubject(
          actor,
          schoolId,
          { sectionId: student.sectionId, subjectId },
          'You are not assigned to target this student for this subject'
        );
      }
      normalized.push({ schoolId, targetType: 'student', sectionId: null, studentId: student.id });
    }
  }
  return normalized;
}

async function listAssignments(schoolId, query, actor) {
  const { page, limit, skip } = parsePagination(query);
  const now = new Date();
  const andClauses = [{ schoolId }];
  const search = typeof query.search === 'string' ? query.search.trim() : '';

  if (query.subjectId) andClauses.push({ subjectId: query.subjectId });
  if (query.assignmentType) andClauses.push({ assignmentType: query.assignmentType });
  if (query.status) andClauses.push({ status: query.status });
  if (search) {
    andClauses.push({
      OR: [
        { title: { contains: search, mode: 'insensitive' } },
        { description: { contains: search, mode: 'insensitive' } },
      ],
    });
  }

  if (actor.role === 'student') {
    if (!actor.studentProfile?.id) return paginatedResponse([], 0, { page, limit });
    andClauses.push({ status: { in: ['published', 'closed'] } });
    andClauses.push({
      OR: [
        // Legacy/default single-section assignments without explicit targets
        ...(actor.studentProfile.sectionId
          ? [{ AND: [{ sectionId: actor.studentProfile.sectionId }, { targets: { none: {} } }] }]
          : []),
        // Explicitly targeted section assignments
        ...(actor.studentProfile.sectionId
          ? [{ targets: { some: { targetType: 'section', sectionId: actor.studentProfile.sectionId } } }]
          : []),
        // Explicitly targeted individual student assignments
        { targets: { some: { targetType: 'student', studentId: actor.studentProfile.id } } },
      ],
    });
    if (query.dueStatus === 'completed') {
      andClauses.push({ submissions: { some: { studentId: actor.studentProfile.id } } });
    } else if (query.dueStatus === 'overdue') {
      andClauses.push({ dueDate: { lt: now } });
      andClauses.push({ submissions: { none: { studentId: actor.studentProfile.id } } });
    } else if (query.dueStatus === 'pending') {
      andClauses.push({ dueDate: { gte: now } });
      andClauses.push({ submissions: { none: { studentId: actor.studentProfile.id } } });
    }
  } else if (actor.role === 'parent') {
    if (!query.studentId) throw new AppError(400, 'studentId query parameter is required for parents');
    await assertParentOwnsStudent(actor.id, query.studentId);
    const student = await prisma.studentProfile.findFirst({
      where: { id: query.studentId, schoolId },
      select: { id: true, sectionId: true },
    });
    if (!student?.sectionId) return paginatedResponse([], 0, { page, limit });
    andClauses.push({ status: { in: ['published', 'closed'] } });
    andClauses.push({
      OR: [
        { AND: [{ sectionId: student.sectionId }, { targets: { none: {} } }] },
        { targets: { some: { targetType: 'section', sectionId: student.sectionId } } },
        { targets: { some: { targetType: 'student', studentId: student.id } } },
      ],
    });
  } else if (actor.role === 'teacher') {
    const { pairs } = await getTeacherAssignedScopes(actor.teacherProfile?.id, schoolId);
    if (pairs.length === 0) return paginatedResponse([], 0, { page, limit });
    if (query.sectionId) andClauses.push({ sectionId: query.sectionId });
    andClauses.push({
      OR: pairs.map((p) => ({ sectionId: p.sectionId, subjectId: p.subjectId })),
    });
    if (query.dueStatus === 'overdue') {
      andClauses.push({ dueDate: { lt: now }, status: 'published' });
    } else if (query.dueStatus === 'pending') {
      andClauses.push({ dueDate: { gte: now }, status: 'published' });
    } else if (query.dueStatus === 'completed') {
      andClauses.push({ status: 'closed' });
    }
  } else {
    if (query.sectionId) andClauses.push({ sectionId: query.sectionId });
    if (query.dueStatus === 'overdue') {
      andClauses.push({ dueDate: { lt: now }, status: 'published' });
    } else if (query.dueStatus === 'pending') {
      andClauses.push({ dueDate: { gte: now }, status: 'published' });
    } else if (query.dueStatus === 'completed') {
      andClauses.push({ status: 'closed' });
    }
  }

  const where = { AND: andClauses };

  const [items, total] = await Promise.all([
    prisma.assignment.findMany({
      where,
      skip,
      take: limit,
      orderBy: { dueDate: 'asc' },
      include: {
        subject: { select: { id: true, name: true, code: true } },
        section: { include: { classRoom: { select: { id: true, name: true } } } },
        teacher: { select: { id: true, fullName: true } },
        storedFile: { select: { id: true, originalName: true, mimeType: true, sizeBytes: true } },
        targets: {
          include: {
            section: { select: { id: true, name: true, classRoom: { select: { name: true } } } },
            student: { select: { id: true, admissionNo: true, user: { select: { fullName: true } } } },
          },
        },
        ...(actor.role === 'student' && actor.studentProfile?.id
          ? {
              submissions: {
                where: { studentId: actor.studentProfile.id },
                take: 1,
              },
            }
          : {}),
        _count: { select: { submissions: true, milestones: true, targets: true } },
      },
    }),
    prisma.assignment.count({ where }),
  ]);

  const formatted = items.map((item) => {
    const isOverdue = item.dueDate < now && item.status === 'published';
    if (actor.role === 'student') {
      const { submissions, ...rest } = item;
      const mySubmission = submissions?.[0] || null;
      return {
        ...rest,
        mySubmission,
        isOverdue: !mySubmission && item.dueDate < now,
      };
    }
    return { ...item, isOverdue };
  });

  return paginatedResponse(formatted, total, { page, limit });
}

async function assertAssignmentHierarchy(schoolId, { subjectId, chapterId, topicId, storedFileId }) {
  if (chapterId) {
    const chapter = await prisma.chapter.findUnique({
      where: { id: chapterId },
      select: { id: true, subjectId: true },
    });
    if (!chapter) throw new AppError(404, 'Chapter not found');
    if (chapter.subjectId !== subjectId) {
      throw new AppError(400, 'chapterId does not belong to the selected subject');
    }
  }
  if (topicId) {
    const topic = await prisma.topic.findUnique({
      where: { id: topicId },
      select: { id: true, chapterId: true, chapter: { select: { subjectId: true } } },
    });
    if (!topic) throw new AppError(404, 'Topic not found');
    if (topic.chapter.subjectId !== subjectId) {
      throw new AppError(400, 'topicId does not belong to the selected subject');
    }
    if (chapterId && topic.chapterId !== chapterId) {
      throw new AppError(400, 'topicId does not belong to the selected chapter');
    }
  }
  if (storedFileId) {
    await assertSchoolRecord('storedFile', storedFileId, schoolId, 'StoredFile');
  }
}

async function isStudentTargeted(assignment, studentProfile) {
  if (!studentProfile?.id) return false;
  const targets = await prisma.assignmentTarget.findMany({
    where: { assignmentId: assignment.id },
    select: { targetType: true, sectionId: true, studentId: true },
  });
  if (targets.length === 0) {
    return Boolean(studentProfile.sectionId && studentProfile.sectionId === assignment.sectionId);
  }
  return targets.some(
    (t) =>
      (t.targetType === 'student' && t.studentId === studentProfile.id) ||
      (t.targetType === 'section' && studentProfile.sectionId && t.sectionId === studentProfile.sectionId)
  );
}

async function assertCanReadAssignment(actor, schoolId, assignment) {
  if (actor.role === 'student') {
    if (assignment.status === 'draft') {
      throw new AppError(403, 'Draft assignment is not available to students');
    }
    const allowed = await isStudentTargeted(assignment, actor.studentProfile);
    if (!allowed) {
      throw new AppError(403, 'Assignment is not assigned to you');
    }
  } else if (actor.role === 'parent') {
    if (assignment.status === 'draft') {
      throw new AppError(403, 'Draft assignment is not available to parents');
    }
    const targets = await prisma.assignmentTarget.findMany({
      where: { assignmentId: assignment.id },
      select: { targetType: true, sectionId: true, studentId: true },
    });
    let links;
    if (targets.length === 0) {
      links = await prisma.parentStudent.findMany({
        where: { parentId: actor.id, student: { schoolId, sectionId: assignment.sectionId } },
        select: { id: true },
      });
    } else {
      const targetSections = targets.filter((t) => t.targetType === 'section').map((t) => t.sectionId);
      const targetStudents = targets.filter((t) => t.targetType === 'student').map((t) => t.studentId);
      links = await prisma.parentStudent.findMany({
        where: {
          parentId: actor.id,
          student: {
            schoolId,
            OR: [
              ...(targetSections.length > 0 ? [{ sectionId: { in: targetSections } }] : []),
              ...(targetStudents.length > 0 ? [{ id: { in: targetStudents } }] : []),
            ],
          },
        },
        select: { id: true },
      });
    }
    if (links.length === 0) {
      throw new AppError(403, 'Access denied: assignment does not belong to your linked children');
    }
  } else if (actor.role === 'teacher') {
    await assertTeacherAssignedToSectionSubject(
      actor,
      schoolId,
      { sectionId: assignment.sectionId, subjectId: assignment.subjectId },
      'You are not assigned to access this assignment'
    );
  }
}

async function getAssignment(id, schoolId, actor) {
  const assignment = await prisma.assignment.findFirst({
    where: { id, schoolId },
    include: {
      subject: { select: { id: true, name: true, code: true } },
      section: { include: { classRoom: { select: { id: true, name: true } } } },
      teacher: { select: { id: true, fullName: true } },
      storedFile: { select: { id: true, originalName: true, mimeType: true, sizeBytes: true } },
      targets: {
        include: {
          section: { select: { id: true, name: true, classRoom: { select: { name: true } } } },
          student: { select: { id: true, admissionNo: true, user: { select: { fullName: true } } } },
        },
      },
      milestones: { orderBy: { orderIndex: 'asc' } },
      ...(actor.role === 'student' && actor.studentProfile?.id
        ? {
            submissions: {
              where: { studentId: actor.studentProfile.id },
              take: 1,
            },
          }
        : {}),
      _count: { select: { submissions: true, milestones: true, targets: true } },
    },
  });
  if (!assignment) throw new AppError(404, 'Assignment not found');
  await assertCanReadAssignment(actor, schoolId, assignment);
  return assignment;
}

async function createAssignment(schoolId, data, actor, ipAddress) {
  await assertSectionInSchool(data.sectionId, schoolId);
  const subject = await prisma.subject.findUnique({ where: { id: data.subjectId } });
  if (!subject || (subject.schoolId && subject.schoolId !== schoolId)) {
    throw new AppError(404, 'Subject not found for this school');
  }
  await assertAssignmentHierarchy(schoolId, {
    subjectId: data.subjectId,
    chapterId: data.chapterId,
    topicId: data.topicId,
    storedFileId: data.storedFileId,
  });
  await assertTeacherAssignedToSectionSubject(
    actor,
    schoolId,
    { sectionId: data.sectionId, subjectId: data.subjectId },
    'You are not assigned to create assignments for this section and subject'
  );

  const { targets, ...assignmentFields } = data;
  const validatedTargets = await validateAndDedupeTargets(schoolId, data.subjectId, targets, actor);

  const assignment = await prisma.$transaction(async (tx) => {
    const created = await tx.assignment.create({
      data: {
        schoolId,
        teacherId: actor.id,
        ...assignmentFields,
      },
    });
    if (validatedTargets.length > 0) {
      await tx.assignmentTarget.createMany({
        data: validatedTargets.map((t) => ({ ...t, assignmentId: created.id })),
      });
    }
    return tx.assignment.findUnique({
      where: { id: created.id },
      include: {
        targets: true,
      },
    });
  });

  await logAudit({
    schoolId,
    userId: actor.id,
    actorRole: actor.role,
    action: 'ASSIGNMENT_CREATED',
    entityType: 'Assignment',
    entityId: assignment.id,
    metadata: { status: assignment.status, targetCount: validatedTargets.length },
    ipAddress,
  });

  if (assignment.status === 'published') {
    await notifyAssignmentCreated(schoolId, assignment, actor.id);
  }
  return assignment;
}

async function updateAssignment(id, schoolId, data, actor, ipAddress) {
  const existing = await assertSchoolRecord('assignment', id, schoolId, 'Assignment');
  if (actor.role === 'teacher' && existing.teacherId !== actor.id) {
    throw new AppError(403, 'Teachers can only update their own assignments');
  }
  await assertTeacherAssignedToSectionSubject(
    actor,
    schoolId,
    { sectionId: existing.sectionId, subjectId: existing.subjectId },
    'You are not assigned to update assignments for this section and subject'
  );

  if (data.sectionId !== undefined) {
    await assertSectionInSchool(data.sectionId, schoolId);
  }
  if (data.subjectId !== undefined) {
    const subject = await prisma.subject.findUnique({ where: { id: data.subjectId } });
    if (!subject || (subject.schoolId && subject.schoolId !== schoolId)) {
      throw new AppError(404, 'Subject not found for this school');
    }
  }
  if (data.sectionId !== undefined || data.subjectId !== undefined) {
    await assertTeacherAssignedToSectionSubject(
      actor,
      schoolId,
      {
        sectionId: data.sectionId ?? existing.sectionId,
        subjectId: data.subjectId ?? existing.subjectId,
      },
      'You are not assigned to move this assignment to the target section and subject'
    );
  }

  if (data.chapterId !== undefined || data.topicId !== undefined || data.storedFileId !== undefined) {
    await assertAssignmentHierarchy(schoolId, {
      subjectId: data.subjectId ?? existing.subjectId,
      chapterId: data.chapterId !== undefined ? data.chapterId : existing.chapterId,
      topicId: data.topicId !== undefined ? data.topicId : existing.topicId,
      storedFileId: data.storedFileId !== undefined ? data.storedFileId : existing.storedFileId,
    });
  }

  const { targets, ...updateFields } = data;
  let validatedTargets = null;
  if (targets !== undefined) {
    validatedTargets = await validateAndDedupeTargets(
      schoolId,
      updateFields.subjectId ?? existing.subjectId,
      targets,
      actor
    );
  }

  const updated = await prisma.$transaction(async (tx) => {
    await tx.assignment.update({ where: { id }, data: updateFields });
    if (validatedTargets !== null) {
      await tx.assignmentTarget.deleteMany({ where: { assignmentId: id } });
      if (validatedTargets.length > 0) {
        await tx.assignmentTarget.createMany({
          data: validatedTargets.map((t) => ({ ...t, assignmentId: id })),
        });
      }
    }
    return tx.assignment.findUnique({
      where: { id },
      include: { targets: true },
    });
  });

  await logAudit({
    schoolId,
    userId: actor.id,
    actorRole: actor.role,
    action: 'ASSIGNMENT_UPDATED',
    entityType: 'Assignment',
    entityId: id,
    ipAddress,
  });

  if (existing.status === 'draft' && updated.status === 'published') {
    await notifyAssignmentCreated(schoolId, updated, actor.id);
  }
  return updated;
}

async function deleteAssignment(id, schoolId, actor, ipAddress) {
  const existing = await assertSchoolRecord('assignment', id, schoolId, 'Assignment');
  if (actor.role === 'teacher' && existing.teacherId !== actor.id) {
    throw new AppError(403, 'Teachers can only delete their own assignments');
  }
  await assertTeacherAssignedToSectionSubject(
    actor,
    schoolId,
    { sectionId: existing.sectionId, subjectId: existing.subjectId },
    'You are not assigned to delete assignments for this section and subject'
  );

  await prisma.assignment.delete({ where: { id } });
  await logAudit({
    schoolId,
    userId: actor.id,
    action: 'ASSIGNMENT_DELETED',
    entityType: 'Assignment',
    entityId: id,
    ipAddress,
  });
}

async function submitAssignment(assignmentId, schoolId, data, actor) {
  if (!actor.studentProfile?.id) {
    throw new AppError(403, 'Only students can submit assignments');
  }
  const assignment = await assertSchoolRecord('assignment', assignmentId, schoolId, 'Assignment');
  const targeted = await isStudentTargeted(assignment, actor.studentProfile);
  if (!targeted) {
    throw new AppError(403, 'Assignment is not assigned to you');
  }
  if (assignment.status !== 'published') {
    throw new AppError(400, `Cannot submit to an assignment with status "${assignment.status}"`);
  }
  const now = new Date();
  if (data.storedFileId) {
    await assertSchoolRecord('storedFile', data.storedFileId, schoolId, 'StoredFile');
  }

  return prisma.$transaction(async (tx) => {
    const existing = await tx.assignmentSubmission.findUnique({
      where: {
        assignmentId_studentId: {
          assignmentId,
          studentId: actor.studentProfile.id,
        },
      },
      select: { id: true, attemptNumber: true, status: true, resubmissionDueDate: true },
    });

    const isResubmissionAllowedByReturn = existing?.status === 'returned';
    const effectiveDueDate =
      isResubmissionAllowedByReturn && existing?.resubmissionDueDate
        ? existing.resubmissionDueDate
        : assignment.dueDate;
    const isLate = now > effectiveDueDate;
    if (isLate && !isResubmissionAllowedByReturn && assignment.allowLate === false) {
      throw new AppError(400, 'Late submissions are not allowed for this assignment');
    }

    if (
      existing &&
      existing.status === 'graded' &&
      (assignment.maxResubmissions === null || assignment.maxResubmissions === undefined || assignment.maxResubmissions === 0)
    ) {
      throw new AppError(400, 'Submission has already been graded; resubmission has not been requested');
    }

    const nextAttempt = existing ? existing.attemptNumber + 1 : 1;
    if (
      !isResubmissionAllowedByReturn &&
      assignment.maxResubmissions !== null &&
      assignment.maxResubmissions !== undefined &&
      existing &&
      nextAttempt - 1 > assignment.maxResubmissions
    ) {
      throw new AppError(400, `Maximum resubmissions (${assignment.maxResubmissions}) reached`);
    }

    const saved = await tx.assignmentSubmission.upsert({
      where: {
        assignmentId_studentId: {
          assignmentId,
          studentId: actor.studentProfile.id,
        },
      },
      update: {
        submissionText: data.submissionText ?? null,
        submissionUrl: data.submissionUrl ?? null,
        storedFileId: data.storedFileId ?? null,
        status: isLate ? 'late' : 'submitted',
        isLate,
        attemptNumber: nextAttempt,
        submittedAt: now,
      },
      create: {
        assignmentId,
        studentId: actor.studentProfile.id,
        submissionText: data.submissionText ?? null,
        submissionUrl: data.submissionUrl ?? null,
        storedFileId: data.storedFileId ?? null,
        status: isLate ? 'late' : 'submitted',
        isLate,
        attemptNumber: 1,
        submittedAt: now,
      },
    });

    await tx.submissionRevision.create({
      data: {
        submissionId: saved.id,
        revisionNumber: nextAttempt,
        submissionText: data.submissionText ?? null,
        submissionUrl: data.submissionUrl ?? null,
        storedFileId: data.storedFileId ?? null,
        isLate,
        submittedAt: now,
      },
    });

    return saved;
  });
}

async function listSubmissions(assignmentId, schoolId, query, actor) {
  const assignment = await assertSchoolRecord('assignment', assignmentId, schoolId, 'Assignment');
  let studentIdFilter = query.studentId;

  if (actor.role === 'student') {
    studentIdFilter = actor.studentProfile?.id || '__none__';
  } else if (actor.role === 'parent') {
    if (!studentIdFilter) throw new AppError(400, 'studentId query parameter is required for parents');
    await assertParentOwnsStudent(actor.id, studentIdFilter);
  } else if (actor.role === 'teacher') {
    await assertTeacherAssignedToSectionSubject(
      actor,
      schoolId,
      { sectionId: assignment.sectionId, subjectId: assignment.subjectId },
      'You are not assigned to view submissions for this assignment'
    );
  }

  return prisma.assignmentSubmission.findMany({
    where: {
      assignmentId,
      ...(studentIdFilter ? { studentId: studentIdFilter } : {}),
    },
    include: {
      student: { include: { user: { select: { id: true, fullName: true } } } },
      gradedBy: { select: { id: true, fullName: true } },
      _count: { select: { revisions: true } },
    },
    orderBy: { submittedAt: 'desc' },
  });
}

async function listSubmissionRevisions(assignmentId, submissionId, schoolId, actor) {
  const assignment = await assertSchoolRecord('assignment', assignmentId, schoolId, 'Assignment');
  const submission = await prisma.assignmentSubmission.findFirst({
    where: { id: submissionId, assignmentId },
    select: { id: true, studentId: true },
  });
  if (!submission) throw new AppError(404, 'Submission not found');

  if (actor.role === 'student') {
    if (!actor.studentProfile?.id || submission.studentId !== actor.studentProfile.id) {
      throw new AppError(403, 'Students can only view their own submission revisions');
    }
  } else if (actor.role === 'parent') {
    await assertParentOwnsStudent(actor.id, submission.studentId);
  } else if (actor.role === 'teacher') {
    await assertTeacherAssignedToSectionSubject(
      actor,
      schoolId,
      { sectionId: assignment.sectionId, subjectId: assignment.subjectId },
      'You are not assigned to view submission revisions for this assignment'
    );
  }

  return prisma.submissionRevision.findMany({
    where: { submissionId },
    orderBy: { revisionNumber: 'asc' },
  });
}

async function listMilestones(assignmentId, schoolId, actor) {
  const assignment = await assertSchoolRecord('assignment', assignmentId, schoolId, 'Assignment');
  await assertCanReadAssignment(actor, schoolId, assignment);
  return prisma.projectMilestone.findMany({
    where: { assignmentId },
    orderBy: { orderIndex: 'asc' },
  });
}

async function createMilestone(assignmentId, schoolId, data, actor, ipAddress) {
  const assignment = await assertSchoolRecord('assignment', assignmentId, schoolId, 'Assignment');
  if (assignment.assignmentType !== 'project') {
    throw new AppError(400, 'Milestones can only be added to project assignments');
  }
  if (actor.role === 'teacher' && assignment.teacherId !== actor.id) {
    throw new AppError(403, 'Teachers can only manage milestones for their own projects');
  }
  await assertTeacherAssignedToSectionSubject(
    actor,
    schoolId,
    { sectionId: assignment.sectionId, subjectId: assignment.subjectId },
    'You are not assigned to manage milestones for this project'
  );
  if (data.dueDate > assignment.dueDate) {
    throw new AppError(400, 'Milestone dueDate cannot be after the project dueDate');
  }

  const dupOrder = await prisma.projectMilestone.findUnique({
    where: { assignmentId_orderIndex: { assignmentId, orderIndex: data.orderIndex } },
    select: { id: true },
  });
  if (dupOrder) {
    throw new AppError(409, `A milestone with orderIndex ${data.orderIndex} already exists for this project`);
  }

  if (data.maxMarks !== undefined && data.maxMarks !== null) {
    const agg = await prisma.projectMilestone.aggregate({
      where: { assignmentId },
      _sum: { maxMarks: true },
    });
    const currentSum = agg._sum.maxMarks || 0;
    if (currentSum + data.maxMarks > assignment.maxMarks) {
      throw new AppError(
        400,
        `Total milestone marks (${currentSum + data.maxMarks}) cannot exceed project maxMarks (${assignment.maxMarks})`
      );
    }
  }

  const milestone = await prisma.projectMilestone.create({
    data: {
      assignmentId,
      title: data.title,
      description: data.description ?? null,
      orderIndex: data.orderIndex,
      dueDate: data.dueDate,
      maxMarks: data.maxMarks ?? null,
    },
  });

  await logAudit({
    schoolId,
    userId: actor.id,
    action: 'PROJECT_MILESTONE_CREATED',
    entityType: 'ProjectMilestone',
    entityId: milestone.id,
    metadata: { assignmentId, orderIndex: milestone.orderIndex },
    ipAddress,
  });

  return milestone;
}

async function updateMilestone(assignmentId, milestoneId, schoolId, data, actor, ipAddress) {
  const assignment = await assertSchoolRecord('assignment', assignmentId, schoolId, 'Assignment');
  if (actor.role === 'teacher' && assignment.teacherId !== actor.id) {
    throw new AppError(403, 'Teachers can only manage milestones for their own projects');
  }
  await assertTeacherAssignedToSectionSubject(
    actor,
    schoolId,
    { sectionId: assignment.sectionId, subjectId: assignment.subjectId },
    'You are not assigned to manage milestones for this project'
  );

  const existing = await prisma.projectMilestone.findFirst({
    where: { id: milestoneId, assignmentId },
  });
  if (!existing) throw new AppError(404, 'Project milestone not found');

  const nextDue = data.dueDate ?? existing.dueDate;
  if (nextDue > assignment.dueDate) {
    throw new AppError(400, 'Milestone dueDate cannot be after the project dueDate');
  }

  if (data.orderIndex !== undefined && data.orderIndex !== existing.orderIndex) {
    const dupOrder = await prisma.projectMilestone.findUnique({
      where: { assignmentId_orderIndex: { assignmentId, orderIndex: data.orderIndex } },
      select: { id: true },
    });
    if (dupOrder) {
      throw new AppError(409, `A milestone with orderIndex ${data.orderIndex} already exists for this project`);
    }
  }

  if (data.maxMarks !== undefined && data.maxMarks !== null) {
    const agg = await prisma.projectMilestone.aggregate({
      where: { assignmentId, id: { not: milestoneId } },
      _sum: { maxMarks: true },
    });
    const otherSum = agg._sum.maxMarks || 0;
    if (otherSum + data.maxMarks > assignment.maxMarks) {
      throw new AppError(
        400,
        `Total milestone marks (${otherSum + data.maxMarks}) cannot exceed project maxMarks (${assignment.maxMarks})`
      );
    }
  }

  const updated = await prisma.projectMilestone.update({
    where: { id: milestoneId },
    data,
  });

  await logAudit({
    schoolId,
    userId: actor.id,
    action: 'PROJECT_MILESTONE_UPDATED',
    entityType: 'ProjectMilestone',
    entityId: milestoneId,
    metadata: { assignmentId },
    ipAddress,
  });

  return updated;
}

async function deleteMilestone(assignmentId, milestoneId, schoolId, actor, ipAddress) {
  const assignment = await assertSchoolRecord('assignment', assignmentId, schoolId, 'Assignment');
  if (actor.role === 'teacher' && assignment.teacherId !== actor.id) {
    throw new AppError(403, 'Teachers can only manage milestones for their own projects');
  }
  await assertTeacherAssignedToSectionSubject(
    actor,
    schoolId,
    { sectionId: assignment.sectionId, subjectId: assignment.subjectId },
    'You are not assigned to manage milestones for this project'
  );

  const existing = await prisma.projectMilestone.findFirst({
    where: { id: milestoneId, assignmentId },
    select: { id: true },
  });
  if (!existing) throw new AppError(404, 'Project milestone not found');

  await prisma.projectMilestone.delete({ where: { id: milestoneId } });

  await logAudit({
    schoolId,
    userId: actor.id,
    action: 'PROJECT_MILESTONE_DELETED',
    entityType: 'ProjectMilestone',
    entityId: milestoneId,
    metadata: { assignmentId },
    ipAddress,
  });
}

async function gradeSubmission(assignmentId, submissionId, schoolId, data, actor, ipAddress) {
  const assignment = await assertSchoolRecord('assignment', assignmentId, schoolId, 'Assignment');
  await assertTeacherCanGrade(actor, schoolId, {
    sectionId: assignment.sectionId,
    subjectId: assignment.subjectId,
  });
  if (data.marks > assignment.maxMarks) {
    throw new AppError(400, `marks cannot exceed maxMarks (${assignment.maxMarks})`);
  }

  const submission = await prisma.assignmentSubmission.findFirst({
    where: { id: submissionId, assignmentId },
  });
  if (!submission) throw new AppError(404, 'Submission not found');

  const nextStatus = data.status || 'graded';
  const now = new Date();
  const graded = await prisma.assignmentSubmission.update({
    where: { id: submissionId },
    data: {
      marks: data.marks,
      feedback: data.feedback ?? null,
      status: nextStatus,
      resubmissionRequestedAt: nextStatus === 'returned' ? now : null,
      resubmissionDueDate: nextStatus === 'returned' ? (data.resubmissionDueDate ?? null) : null,
      gradedById: actor.id,
      gradedAt: now,
    },
  });

  await logAudit({
    schoolId,
    userId: actor.id,
    actorRole: actor.role,
    action: nextStatus === 'returned' ? 'ASSIGNMENT_RESUBMISSION_REQUESTED' : 'ASSIGNMENT_SUBMISSION_GRADED',
    entityType: 'AssignmentSubmission',
    entityId: submissionId,
    metadata: { assignmentId, marks: data.marks, status: nextStatus },
    ipAddress,
  });

  await notifyAssignmentGraded(schoolId, assignment, graded, actor.id);

  return graded;
}

module.exports = {
  listAssignments,
  getAssignment,
  createAssignment,
  updateAssignment,
  deleteAssignment,
  submitAssignment,
  listSubmissions,
  listSubmissionRevisions,
  gradeSubmission,
  listMilestones,
  createMilestone,
  updateMilestone,
  deleteMilestone,
};
