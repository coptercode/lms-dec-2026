const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const { z } = require('zod');
const prisma = require('../../config/prisma');
const { AppError } = require('../../utils/errors');
const { encryptField } = require('../../utils/crypto');
const { parsePagination, paginatedResponse } = require('../../utils/pagination');
const { logAudit } = require('../../utils/audit');
const {
  parseCsv,
  decodeBase64File,
  parseXlsxBuffer,
  serializeCsv,
  buildXlsxBuffer,
  MAX_IMPORT_ROWS,
} = require('../../utils/csv');
const { issuePasswordResetToken } = require('../auth/auth.service');

const VALID_TYPES = ['curriculum', 'students', 'teachers', 'parents'];

const TEMPLATES = {
  curriculum: [
    'boardCode',
    'gradeNumber',
    'subjectCode',
    'subjectName',
    'subjectDescription',
    'curriculumVersion',
    'chapterOrderIndex',
    'chapterTitle',
    'chapterDescription',
    'topicOrderIndex',
    'topicTitle',
    'topicSummary',
    'learningObjectives',
  ],
  students: [
    'fullName',
    'email',
    'admissionNo',
    'rollNumber',
    'classRoomName',
    'sectionName',
    'academicYearName',
    'phone',
    'guardianContact',
    'initialPassword',
  ],
  teachers: [
    'fullName',
    'email',
    'employeeCode',
    'qualification',
    'phone',
    'initialPassword',
  ],
  parents: [
    'fullName',
    'email',
    'phone',
    'studentAdmissionNo',
    'relationship',
    'initialPassword',
  ],
};

const emailValidator = z.string().email();

function normalizeRowsFromPayload(payload) {
  if (payload.format === 'json') {
    if (payload.rows.length > MAX_IMPORT_ROWS) {
      throw new AppError(400, `Import exceeds maximum row limit (${MAX_IMPORT_ROWS})`);
    }
    return payload.rows.map((raw, idx) => {
      const data = {};
      for (const [k, v] of Object.entries(raw || {})) {
        data[String(k).trim()] = v === null || v === undefined ? '' : String(v).trim();
      }
      return { rowNumber: idx + 1, data };
    });
  }
  const buffer = decodeBase64File(payload.contentBase64);
  if (payload.format === 'csv') {
    return parseCsv(buffer.toString('utf8')).rows;
  }
  return parseXlsxBuffer(buffer).then((parsed) => parsed.rows);
}

function resolveImportTargetScope(importType, payload, actor) {
  if (!VALID_TYPES.includes(importType)) {
    throw new AppError(404, `Unsupported import type "${importType}"`);
  }

  if (importType === 'curriculum') {
    if (payload.isGlobal) {
      if (actor.role !== 'super_admin') {
        throw new AppError(403, 'Only super_admin can import global board curriculum');
      }
      return { schoolId: null, isGlobal: true };
    }
    const targetSchoolId = actor.role === 'super_admin' ? payload.schoolId || null : actor.schoolId;
    if (!targetSchoolId && actor.role !== 'super_admin') {
      throw new AppError(403, 'User is not assigned to a school');
    }
    return { schoolId: targetSchoolId, isGlobal: targetSchoolId === null };
  }

  // students / teachers / parents always require a schoolId
  const targetSchoolId = actor.role === 'super_admin' ? payload.schoolId : actor.schoolId;
  if (!targetSchoolId) {
    throw new AppError(400, 'schoolId is required for user imports');
  }
  return { schoolId: targetSchoolId, isGlobal: false };
}

function parseObjectives(raw) {
  if (!raw) return [];
  return String(raw)
    .split('|')
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 30);
}

function generateSecureRandomPassword() {
  return `Tmp!${crypto.randomBytes(24).toString('base64url')}9a`;
}

function pushError(errors, rowNumber, field, code, message) {
  errors.push({ rowNumber, field, code, message });
}

async function getActiveSeatLimits(tx, schoolId) {
  const now = new Date();
  const activeSub = await tx.schoolSubscription.findFirst({
    where: {
      schoolId,
      status: 'active',
      startDate: { lte: now },
      endDate: { gte: now },
    },
    orderBy: { startDate: 'desc' },
    include: { plan: { select: { maxStudents: true, maxTeachers: true } } },
  });
  return activeSub?.plan || null;
}

// ---------- Validation / Analysis per Import Type ----------

async function analyzeCurriculumImport(rows, { schoolId, isGlobal, curriculumVersion }, actor) {
  const errors = [];
  const normalizedRows = [];

  const school = schoolId
    ? await prisma.school.findUnique({ where: { id: schoolId }, select: { id: true, boardId: true } })
    : null;
  if (schoolId && !school) throw new AppError(404, 'School not found');

  const boards = await prisma.board.findMany({
    include: { grades: true },
  });
  const boardByCode = new Map(boards.map((b) => [b.code.toUpperCase(), b]));

  const existingSubjects = await prisma.subject.findMany({
    where: { schoolId: isGlobal ? null : schoolId },
    include: {
      chapters: {
        include: { topics: { select: { id: true, orderIndex: true, title: true } } },
      },
    },
  });

  const existingSubMap = new Map();
  for (const s of existingSubjects) {
    existingSubMap.set(`${s.gradeLevelId}:${s.code.toLowerCase()}`, s);
  }

  const seenSubjectsInFile = new Set();
  const seenChaptersInFile = new Set();
  const seenTopicsInFile = new Set();

  let wouldCreateSubjects = 0;
  let wouldSkipSubjects = 0;
  let wouldCreateChapters = 0;
  let wouldSkipChapters = 0;
  let wouldCreateTopics = 0;
  let wouldSkipTopics = 0;

  const countedExistingSubs = new Set();
  const countedExistingChs = new Set();
  const countedNewSubs = new Set();
  const countedNewChs = new Set();

  for (const { rowNumber, data } of rows) {
    const rowErrStart = errors.length;
    const boardCode = String(data.boardCode || '').toUpperCase();
    const gradeNum = Number(data.gradeNumber);
    const subjectCode = String(data.subjectCode || '').trim();
    const subjectName = String(data.subjectName || '').trim();
    const version = String(data.curriculumVersion || curriculumVersion || '1.0').trim();
    const chapterOrderRaw = data.chapterOrderIndex;
    const chapterTitle = String(data.chapterTitle || '').trim();
    const topicOrderRaw = data.topicOrderIndex;
    const topicTitle = String(data.topicTitle || '').trim();

    const board = boardByCode.get(boardCode);
    if (!board) {
      pushError(errors, rowNumber, 'boardCode', 'NOT_FOUND', `Board "${boardCode}" not found`);
      continue;
    }
    if (!board.isActive) {
      pushError(errors, rowNumber, 'boardCode', 'BOARD_INACTIVE', `Board "${boardCode}" is inactive`);
      continue;
    }
    if (school && board.id !== school.boardId) {
      pushError(errors, rowNumber, 'boardCode', 'BOARD_MISMATCH', 'Cannot import school-scoped curriculum for a different board');
      continue;
    }

    if (!Number.isInteger(gradeNum) || gradeNum < 9 || gradeNum > 12) {
      pushError(errors, rowNumber, 'gradeNumber', 'INVALID', 'gradeNumber must be an integer between 9 and 12');
    }
    const grade = board.grades.find((g) => g.gradeNumber === gradeNum);
    if (!grade) {
      pushError(errors, rowNumber, 'gradeNumber', 'NOT_FOUND', `Class ${gradeNum} not found for board "${boardCode}"`);
    }

    if (subjectCode.length < 2 || subjectCode.length > 40) {
      pushError(errors, rowNumber, 'subjectCode', 'INVALID', 'subjectCode must be 2-40 characters');
    }
    if (subjectName.length < 2 || subjectName.length > 120) {
      pushError(errors, rowNumber, 'subjectName', 'INVALID', 'subjectName must be 2-120 characters');
    }

    let chapterOrderIndex = null;
    if (chapterOrderRaw !== undefined && chapterOrderRaw !== '') {
      chapterOrderIndex = Number(chapterOrderRaw);
      if (!Number.isInteger(chapterOrderIndex) || chapterOrderIndex < 1) {
        pushError(errors, rowNumber, 'chapterOrderIndex', 'INVALID', 'chapterOrderIndex must be a positive integer');
      }
      if (chapterTitle.length < 2 || chapterTitle.length > 180) {
        pushError(errors, rowNumber, 'chapterTitle', 'INVALID', 'chapterTitle is required (2-180 chars) when chapterOrderIndex is provided');
      }
    } else if (chapterTitle) {
      pushError(errors, rowNumber, 'chapterOrderIndex', 'REQUIRED', 'chapterOrderIndex is required when chapterTitle is provided');
    }

    let topicOrderIndex = null;
    if (topicOrderRaw !== undefined && topicOrderRaw !== '') {
      topicOrderIndex = Number(topicOrderRaw);
      if (!Number.isInteger(topicOrderIndex) || topicOrderIndex < 1) {
        pushError(errors, rowNumber, 'topicOrderIndex', 'INVALID', 'topicOrderIndex must be a positive integer');
      }
      if (!chapterOrderIndex) {
        pushError(errors, rowNumber, 'chapterOrderIndex', 'REQUIRED', 'chapterOrderIndex is required when importing topics');
      }
      if (topicTitle.length < 2 || topicTitle.length > 180) {
        pushError(errors, rowNumber, 'topicTitle', 'INVALID', 'topicTitle is required (2-180 chars) when topicOrderIndex is provided');
      }
    } else if (topicTitle) {
      pushError(errors, rowNumber, 'topicOrderIndex', 'REQUIRED', 'topicOrderIndex is required when topicTitle is provided');
    }

    if (errors.length > rowErrStart || !grade) continue;

    const subKey = `${grade.id}:${subjectCode.toLowerCase()}`;
    const chKey = chapterOrderIndex ? `${subKey}:ch:${chapterOrderIndex}` : null;
    const topicKey = topicOrderIndex ? `${chKey}:tp:${topicOrderIndex}` : null;

    if (!chapterOrderIndex && seenSubjectsInFile.has(subKey)) {
      pushError(errors, rowNumber, 'subjectCode', 'DUPLICATE_IN_FILE', `Duplicate subject "${subjectCode}" in import file`);
      continue;
    }
    if (chKey && !topicOrderIndex && seenChaptersInFile.has(chKey)) {
      pushError(errors, rowNumber, 'chapterOrderIndex', 'DUPLICATE_IN_FILE', `Duplicate chapter ${chapterOrderIndex} for subject "${subjectCode}"`);
      continue;
    }
    if (topicKey && seenTopicsInFile.has(topicKey)) {
      pushError(errors, rowNumber, 'topicOrderIndex', 'DUPLICATE_IN_FILE', `Duplicate topic ${topicOrderIndex} in chapter ${chapterOrderIndex} of "${subjectCode}"`);
      continue;
    }

    seenSubjectsInFile.add(subKey);
    if (chKey) seenChaptersInFile.add(chKey);
    if (topicKey) seenTopicsInFile.add(topicKey);

    const existingSub = existingSubMap.get(subKey);
    let action = 'create';
    if (existingSub) {
      if (!countedExistingSubs.has(subKey)) {
        wouldSkipSubjects++;
        countedExistingSubs.add(subKey);
      }
    } else if (!countedNewSubs.has(subKey)) {
      wouldCreateSubjects++;
      countedNewSubs.add(subKey);
    }

    if (chapterOrderIndex) {
      const existingCh = existingSub?.chapters.find((c) => c.orderIndex === chapterOrderIndex);
      if (existingCh) {
        if (!countedExistingChs.has(chKey)) {
          wouldSkipChapters++;
          countedExistingChs.add(chKey);
        }
        if (topicOrderIndex) {
          const existingTopic = existingCh.topics.find((t) => t.orderIndex === topicOrderIndex);
          if (existingTopic) {
            wouldSkipTopics++;
            action = 'skip_existing';
          } else {
            wouldCreateTopics++;
          }
        } else {
          action = 'skip_existing';
        }
      } else {
        if (!countedNewChs.has(chKey)) {
          wouldCreateChapters++;
          countedNewChs.add(chKey);
        }
        if (topicOrderIndex) wouldCreateTopics++;
      }
    } else if (existingSub) {
      action = 'skip_existing';
    }

    normalizedRows.push({
      rowNumber,
      action,
      boardId: board.id,
      boardCode,
      gradeLevelId: grade.id,
      gradeNumber: gradeNum,
      subjectCode,
      subjectName,
      subjectDescription: data.subjectDescription || null,
      curriculumVersion: version,
      chapterOrderIndex,
      chapterTitle: chapterTitle || null,
      chapterDescription: data.chapterDescription || null,
      topicOrderIndex,
      topicTitle: topicTitle || null,
      topicSummary: data.topicSummary || null,
      learningObjectives: parseObjectives(data.learningObjectives),
    });
  }

  return {
    normalizedRows,
    errors,
    summary: {
      totalRows: rows.length,
      validRows: normalizedRows.length,
      wouldCreate: wouldCreateSubjects + wouldCreateChapters + wouldCreateTopics,
      wouldCreateSubjects,
      wouldSkipSubjects,
      wouldCreateChapters,
      wouldSkipChapters,
      wouldCreateTopics,
      wouldSkipTopics,
    },
  };
}

async function analyzeStudentsImport(rows, schoolId) {
  const errors = [];
  const normalizedRows = [];

  const [school, existingUsers, existingStudents, academicYears, classRooms] = await Promise.all([
    prisma.school.findUnique({ where: { id: schoolId }, select: { id: true } }),
    prisma.user.findMany({ select: { email: true } }),
    prisma.studentProfile.findMany({ where: { schoolId }, select: { admissionNo: true } }),
    prisma.academicYear.findMany({ where: { schoolId } }),
    prisma.classRoom.findMany({ where: { schoolId }, include: { sections: true } }),
  ]);
  if (!school) throw new AppError(404, 'School not found');

  const existingEmails = new Set(existingUsers.map((u) => u.email.toLowerCase()));
  const existingAdmissionNos = new Set(existingStudents.map((s) => s.admissionNo.toLowerCase()));
  const yearByName = new Map(academicYears.map((y) => [y.name.toLowerCase(), y]));

  const seenEmails = new Set();
  const seenAdmissions = new Set();
  let wouldCreate = 0;
  let wouldSkipExisting = 0;

  for (const { rowNumber, data } of rows) {
    const rowErrStart = errors.length;
    const fullName = String(data.fullName || '').trim();
    const email = String(data.email || '').trim().toLowerCase();
    const admissionNo = String(data.admissionNo || '').trim();
    const rollNumber = String(data.rollNumber || '').trim() || null;
    const classRoomName = String(data.classRoomName || '').trim();
    const sectionName = String(data.sectionName || '').trim();
    const academicYearName = String(data.academicYearName || '').trim();
    const phone = String(data.phone || '').trim() || null;
    const guardianContact = String(data.guardianContact || '').trim() || null;
    const initialPassword = String(data.initialPassword || '').trim() || null;

    if (fullName.length < 2 || fullName.length > 120) {
      pushError(errors, rowNumber, 'fullName', 'INVALID', 'fullName must be 2-120 characters');
    }
    if (!emailValidator.safeParse(email).success) {
      pushError(errors, rowNumber, 'email', 'INVALID', 'Valid email is required');
    }
    if (admissionNo.length < 2 || admissionNo.length > 50) {
      pushError(errors, rowNumber, 'admissionNo', 'INVALID', 'admissionNo must be 2-50 characters');
    }
    if (initialPassword && initialPassword.length < 8) {
      pushError(errors, rowNumber, 'initialPassword', 'INVALID', 'initialPassword must be at least 8 characters');
    }

    if (seenEmails.has(email)) {
      pushError(errors, rowNumber, 'email', 'DUPLICATE_IN_FILE', `Duplicate email "${email}" in import file`);
    }
    if (seenAdmissions.has(admissionNo.toLowerCase())) {
      pushError(errors, rowNumber, 'admissionNo', 'DUPLICATE_IN_FILE', `Duplicate admissionNo "${admissionNo}" in import file`);
    }

    let academicYear = null;
    if (academicYearName) {
      academicYear = yearByName.get(academicYearName.toLowerCase());
      if (!academicYear) {
        pushError(errors, rowNumber, 'academicYearName', 'NOT_FOUND', `Academic year "${academicYearName}" not found`);
      }
    }

    let sectionId = null;
    if (classRoomName || sectionName) {
      if (!classRoomName || !sectionName) {
        pushError(errors, rowNumber, 'sectionName', 'INVALID', 'Both classRoomName and sectionName are required to assign a section');
      } else {
        const matchedRoom = classRooms.find(
          (cr) =>
            cr.name.toLowerCase() === classRoomName.toLowerCase() &&
            (!academicYear || cr.academicYearId === academicYear.id)
        );
        const matchedSec = matchedRoom?.sections.find((s) => s.name.toLowerCase() === sectionName.toLowerCase());
        if (!matchedSec) {
          pushError(errors, rowNumber, 'sectionName', 'NOT_FOUND', `Section "${classRoomName} - ${sectionName}" not found in this school`);
        } else {
          sectionId = matchedSec.id;
          if (!academicYear) academicYear = academicYears.find((y) => y.id === matchedRoom.academicYearId) || null;
        }
      }
    }

    if (errors.length > rowErrStart) continue;

    seenEmails.add(email);
    seenAdmissions.add(admissionNo.toLowerCase());

    const alreadyExists = existingEmails.has(email) || existingAdmissionNos.has(admissionNo.toLowerCase());
    if (alreadyExists) {
      wouldSkipExisting++;
    } else {
      wouldCreate++;
    }

    normalizedRows.push({
      rowNumber,
      action: alreadyExists ? 'skip_existing' : 'create',
      fullName,
      email,
      admissionNo,
      rollNumber,
      sectionId,
      academicYearId: academicYear?.id || null,
      phone,
      guardianContact,
      hasInitialPassword: Boolean(initialPassword),
      _initialPassword: initialPassword, // never returned in preview/logs
    });
  }

  // Check subscription seat limit proactively
  const activePlan = await getActiveSeatLimits(prisma, schoolId);
  if (activePlan) {
    const currentCount = existingStudents.length;
    if (currentCount + wouldCreate > activePlan.maxStudents) {
      pushError(
        errors,
        0,
        'seatLimit',
        'SEAT_LIMIT_EXCEEDED',
        `Import would exceed student seat limit (${currentCount} existing + ${wouldCreate} new > ${activePlan.maxStudents} allowed)`
      );
    }
  }

  return {
    normalizedRows,
    errors,
    summary: {
      totalRows: rows.length,
      validRows: normalizedRows.length,
      wouldCreate,
      wouldSkipExisting,
    },
  };
}

async function analyzeTeachersImport(rows, schoolId) {
  const errors = [];
  const normalizedRows = [];

  const [school, existingUsers, existingTeachers] = await Promise.all([
    prisma.school.findUnique({ where: { id: schoolId }, select: { id: true } }),
    prisma.user.findMany({ select: { email: true } }),
    prisma.teacherProfile.findMany({ where: { schoolId }, select: { employeeCode: true } }),
  ]);
  if (!school) throw new AppError(404, 'School not found');

  const existingEmails = new Set(existingUsers.map((u) => u.email.toLowerCase()));
  const existingCodes = new Set(existingTeachers.map((t) => t.employeeCode.toLowerCase()));

  const seenEmails = new Set();
  const seenCodes = new Set();
  let wouldCreate = 0;
  let wouldSkipExisting = 0;

  for (const { rowNumber, data } of rows) {
    const rowErrStart = errors.length;
    const fullName = String(data.fullName || '').trim();
    const email = String(data.email || '').trim().toLowerCase();
    const employeeCode = String(data.employeeCode || '').trim();
    const qualification = String(data.qualification || '').trim() || null;
    const phone = String(data.phone || '').trim() || null;
    const initialPassword = String(data.initialPassword || '').trim() || null;

    if (fullName.length < 2 || fullName.length > 120) {
      pushError(errors, rowNumber, 'fullName', 'INVALID', 'fullName must be 2-120 characters');
    }
    if (!emailValidator.safeParse(email).success) {
      pushError(errors, rowNumber, 'email', 'INVALID', 'Valid email is required');
    }
    if (employeeCode.length < 2 || employeeCode.length > 50) {
      pushError(errors, rowNumber, 'employeeCode', 'INVALID', 'employeeCode must be 2-50 characters');
    }
    if (initialPassword && initialPassword.length < 8) {
      pushError(errors, rowNumber, 'initialPassword', 'INVALID', 'initialPassword must be at least 8 characters');
    }
    if (seenEmails.has(email)) {
      pushError(errors, rowNumber, 'email', 'DUPLICATE_IN_FILE', `Duplicate email "${email}" in import file`);
    }
    if (seenCodes.has(employeeCode.toLowerCase())) {
      pushError(errors, rowNumber, 'employeeCode', 'DUPLICATE_IN_FILE', `Duplicate employeeCode "${employeeCode}" in import file`);
    }
    if (errors.length > rowErrStart) continue;

    seenEmails.add(email);
    seenCodes.add(employeeCode.toLowerCase());

    const alreadyExists = existingEmails.has(email) || existingCodes.has(employeeCode.toLowerCase());
    if (alreadyExists) wouldSkipExisting++;
    else wouldCreate++;

    normalizedRows.push({
      rowNumber,
      action: alreadyExists ? 'skip_existing' : 'create',
      fullName,
      email,
      employeeCode,
      qualification,
      phone,
      hasInitialPassword: Boolean(initialPassword),
      _initialPassword: initialPassword,
    });
  }

  const activePlan = await getActiveSeatLimits(prisma, schoolId);
  if (activePlan) {
    const currentCount = existingTeachers.length;
    if (currentCount + wouldCreate > activePlan.maxTeachers) {
      pushError(
        errors,
        0,
        'seatLimit',
        'SEAT_LIMIT_EXCEEDED',
        `Import would exceed teacher seat limit (${currentCount} existing + ${wouldCreate} new > ${activePlan.maxTeachers} allowed)`
      );
    }
  }

  return {
    normalizedRows,
    errors,
    summary: {
      totalRows: rows.length,
      validRows: normalizedRows.length,
      wouldCreate,
      wouldSkipExisting,
    },
  };
}

async function analyzeParentsImport(rows, schoolId) {
  const errors = [];
  const normalizedRows = [];

  const [school, existingUsers, students, existingLinks] = await Promise.all([
    prisma.school.findUnique({ where: { id: schoolId }, select: { id: true } }),
    prisma.user.findMany({ select: { id: true, email: true, role: true, schoolId: true } }),
    prisma.studentProfile.findMany({ where: { schoolId }, select: { id: true, admissionNo: true } }),
    prisma.parentStudent.findMany({ where: { student: { schoolId } }, select: { parentId: true, studentId: true } }),
  ]);
  if (!school) throw new AppError(404, 'School not found');

  const userByEmail = new Map(existingUsers.map((u) => [u.email.toLowerCase(), u]));
  const studentByAdm = new Map(students.map((s) => [s.admissionNo.toLowerCase(), s]));
  const linkSet = new Set(existingLinks.map((l) => `${l.parentId}:${l.studentId}`));
  const seenPairs = new Set();

  let wouldCreate = 0;
  let wouldSkipExisting = 0;

  for (const { rowNumber, data } of rows) {
    const rowErrStart = errors.length;
    const fullName = String(data.fullName || '').trim();
    const email = String(data.email || '').trim().toLowerCase();
    const phone = String(data.phone || '').trim() || null;
    const studentAdmissionNo = String(data.studentAdmissionNo || '').trim();
    const relationship = String(data.relationship || 'parent').trim().toLowerCase();
    const initialPassword = String(data.initialPassword || '').trim() || null;

    if (fullName.length < 2 || fullName.length > 120) {
      pushError(errors, rowNumber, 'fullName', 'INVALID', 'fullName must be 2-120 characters');
    }
    if (!emailValidator.safeParse(email).success) {
      pushError(errors, rowNumber, 'email', 'INVALID', 'Valid email is required');
    }
    if (initialPassword && initialPassword.length < 8) {
      pushError(errors, rowNumber, 'initialPassword', 'INVALID', 'initialPassword must be at least 8 characters');
    }

    const student = studentByAdm.get(studentAdmissionNo.toLowerCase());
    if (!student) {
      pushError(errors, rowNumber, 'studentAdmissionNo', 'NOT_FOUND', `Student "${studentAdmissionNo}" not found in this school`);
    }

    const existingUser = userByEmail.get(email);
    if (existingUser) {
      if (existingUser.role !== 'parent' || existingUser.schoolId !== schoolId) {
        pushError(errors, rowNumber, 'email', 'ROLE_OR_SCHOOL_CONFLICT', `Email "${email}" belongs to a non-parent or another school`);
      }
    }

    const pairKey = `${email}:${studentAdmissionNo.toLowerCase()}`;
    if (seenPairs.has(pairKey)) {
      pushError(errors, rowNumber, 'studentAdmissionNo', 'DUPLICATE_IN_FILE', `Duplicate parent-student pair "${pairKey}" in import file`);
    }
    if (errors.length > rowErrStart) continue;

    seenPairs.add(pairKey);
    const linkExists = existingUser && student && linkSet.has(`${existingUser.id}:${student.id}`);
    if (linkExists) wouldSkipExisting++;
    else wouldCreate++;

    normalizedRows.push({
      rowNumber,
      action: linkExists ? 'skip_existing' : 'create',
      fullName,
      email,
      phone,
      studentId: student.id,
      studentAdmissionNo,
      relationship: relationship || 'parent',
      existingParentId: existingUser?.id || null,
      hasInitialPassword: Boolean(initialPassword),
      _initialPassword: initialPassword,
    });
  }

  return {
    normalizedRows,
    errors,
    summary: {
      totalRows: rows.length,
      validRows: normalizedRows.length,
      wouldCreate,
      wouldSkipExisting,
    },
  };
}

function sanitizePreviewRows(rows) {
  // Never expose _initialPassword or any secret
  return rows.slice(0, 100).map(({ _initialPassword, ...safe }) => safe);
}

// ---------- Public Service Functions ----------

async function previewImport(importType, payload, actor, ipAddress) {
  const scope = resolveImportTargetScope(importType, payload, actor);
  const rawRows = await normalizeRowsFromPayload(payload);

  let analysis;
  if (importType === 'curriculum') {
    analysis = await analyzeCurriculumImport(rawRows, { ...scope, curriculumVersion: payload.curriculumVersion }, actor);
  } else if (importType === 'students') {
    analysis = await analyzeStudentsImport(rawRows, scope.schoolId);
  } else if (importType === 'teachers') {
    analysis = await analyzeTeachersImport(rawRows, scope.schoolId);
  } else {
    analysis = await analyzeParentsImport(rawRows, scope.schoolId);
  }

  const job = await prisma.importJob.create({
    data: {
      schoolId: scope.schoolId,
      createdById: actor.id,
      importType,
      format: payload.format,
      fileName: payload.fileName || null,
      status: 'previewed',
      totalRows: analysis.summary.totalRows,
      validRows: analysis.summary.validRows,
      createdCount: 0,
      skippedCount: 0,
      errorCount: analysis.errors.length,
      summary: analysis.summary,
      errors: analysis.errors.length > 0 ? analysis.errors.slice(0, 500) : null,
    },
  });

  await logAudit({
    schoolId: scope.schoolId,
    userId: actor.id,
    action: 'IMPORT_PREVIEWED',
    entityType: 'ImportJob',
    entityId: job.id,
    metadata: { importType, format: payload.format, totalRows: analysis.summary.totalRows, errorCount: analysis.errors.length },
    ipAddress,
  });

  return {
    jobId: job.id,
    importType,
    valid: analysis.errors.length === 0,
    ...analysis.summary,
    errorCount: analysis.errors.length,
    errors: analysis.errors.slice(0, 500),
    previewRows: sanitizePreviewRows(analysis.normalizedRows),
  };
}

async function commitImport(importType, payload, actor, ipAddress) {
  const scope = resolveImportTargetScope(importType, payload, actor);
  const rawRows = await normalizeRowsFromPayload(payload);

  // Re-validate fresh before committing
  let analysis;
  if (importType === 'curriculum') {
    analysis = await analyzeCurriculumImport(rawRows, { ...scope, curriculumVersion: payload.curriculumVersion }, actor);
  } else if (importType === 'students') {
    analysis = await analyzeStudentsImport(rawRows, scope.schoolId);
  } else if (importType === 'teachers') {
    analysis = await analyzeTeachersImport(rawRows, scope.schoolId);
  } else {
    analysis = await analyzeParentsImport(rawRows, scope.schoolId);
  }

  if (analysis.errors.length > 0) {
    const failedJob = await prisma.importJob.create({
      data: {
        schoolId: scope.schoolId,
        createdById: actor.id,
        importType,
        format: payload.format,
        fileName: payload.fileName || null,
        status: 'failed',
        totalRows: analysis.summary.totalRows,
        validRows: analysis.summary.validRows,
        createdCount: 0,
        skippedCount: 0,
        errorCount: analysis.errors.length,
        summary: analysis.summary,
        errors: analysis.errors.slice(0, 500),
      },
    });
    throw new AppError(400, `Import validation failed with ${analysis.errors.length} error(s). Job ID: ${failedJob.id}`);
  }

  let createdCount = 0;
  let skippedCount = 0;
  const usersNeedingActivation = [];
  const targetSchoolId = scope.isGlobal ? null : scope.schoolId;

  await prisma.$transaction(async (tx) => {
    if (importType === 'curriculum') {
      for (const r of analysis.normalizedRows) {
        let sub = await tx.subject.findFirst({
          where: {
            gradeLevelId: r.gradeLevelId,
            schoolId: targetSchoolId,
            code: { equals: r.subjectCode, mode: 'insensitive' },
          },
        });
        if (!sub) {
          sub = await tx.subject.create({
            data: {
              gradeLevelId: r.gradeLevelId,
              schoolId: targetSchoolId,
              code: r.subjectCode,
              name: r.subjectName,
              description: r.subjectDescription,
              curriculumVersion: r.curriculumVersion,
            },
          });
          createdCount++;
        } else {
          skippedCount++;
        }

        if (r.chapterOrderIndex) {
          let ch = await tx.chapter.findUnique({
            where: { subjectId_orderIndex: { subjectId: sub.id, orderIndex: r.chapterOrderIndex } },
          });
          if (!ch) {
            ch = await tx.chapter.create({
              data: {
                subjectId: sub.id,
                orderIndex: r.chapterOrderIndex,
                title: r.chapterTitle,
                description: r.chapterDescription,
              },
            });
            createdCount++;
          } else {
            skippedCount++;
          }

          if (r.topicOrderIndex) {
            const tp = await tx.topic.findUnique({
              where: { chapterId_orderIndex: { chapterId: ch.id, orderIndex: r.topicOrderIndex } },
            });
            if (!tp) {
              await tx.topic.create({
                data: {
                  chapterId: ch.id,
                  orderIndex: r.topicOrderIndex,
                  title: r.topicTitle,
                  contentSummary: r.topicSummary,
                  learningObjectives: r.learningObjectives,
                },
              });
              createdCount++;
            } else {
              skippedCount++;
            }
          }
        }
      }
    } else if (importType === 'students') {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`seat_limit:${scope.schoolId}`}, 0))`;
      const plan = await getActiveSeatLimits(tx, scope.schoolId);
      const toCreate = analysis.normalizedRows.filter((r) => r.action === 'create');
      if (plan) {
        const currentCount = await tx.studentProfile.count({ where: { schoolId: scope.schoolId } });
        if (currentCount + toCreate.length > plan.maxStudents) {
          throw new AppError(409, 'School has reached its active subscription student seat limit');
        }
      }

      for (const r of analysis.normalizedRows) {
        if (r.action === 'skip_existing') {
          skippedCount++;
          continue;
        }
        const rawPwd = r._initialPassword || generateSecureRandomPassword();
        const passwordHash = await bcrypt.hash(rawPwd, 10);
        const user = await tx.user.create({
          data: {
            email: r.email,
            passwordHash,
            fullName: r.fullName,
            role: 'student',
            schoolId: scope.schoolId,
            phone: encryptField(r.phone),
          },
        });
        await tx.studentProfile.create({
          data: {
            userId: user.id,
            schoolId: scope.schoolId,
            admissionNo: r.admissionNo,
            rollNumber: r.rollNumber,
            sectionId: r.sectionId,
            academicYearId: r.academicYearId,
            guardianContact: encryptField(r.guardianContact),
          },
        });
        if (!r._initialPassword) usersNeedingActivation.push(user);
        createdCount++;
      }
    } else if (importType === 'teachers') {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`seat_limit:${scope.schoolId}`}, 0))`;
      const plan = await getActiveSeatLimits(tx, scope.schoolId);
      const toCreate = analysis.normalizedRows.filter((r) => r.action === 'create');
      if (plan) {
        const currentCount = await tx.teacherProfile.count({ where: { schoolId: scope.schoolId } });
        if (currentCount + toCreate.length > plan.maxTeachers) {
          throw new AppError(409, 'School has reached its active subscription teacher seat limit');
        }
      }

      for (const r of analysis.normalizedRows) {
        if (r.action === 'skip_existing') {
          skippedCount++;
          continue;
        }
        const rawPwd = r._initialPassword || generateSecureRandomPassword();
        const passwordHash = await bcrypt.hash(rawPwd, 10);
        const user = await tx.user.create({
          data: {
            email: r.email,
            passwordHash,
            fullName: r.fullName,
            role: 'teacher',
            schoolId: scope.schoolId,
            phone: encryptField(r.phone),
          },
        });
        await tx.teacherProfile.create({
          data: {
            userId: user.id,
            schoolId: scope.schoolId,
            employeeCode: r.employeeCode,
            qualification: r.qualification,
          },
        });
        if (!r._initialPassword) usersNeedingActivation.push(user);
        createdCount++;
      }
    } else if (importType === 'parents') {
      const createdParentIdsByEmail = new Map();
      for (const r of analysis.normalizedRows) {
        if (r.action === 'skip_existing') {
          skippedCount++;
          continue;
        }
        let parentId = r.existingParentId || createdParentIdsByEmail.get(r.email);
        if (!parentId) {
          const rawPwd = r._initialPassword || generateSecureRandomPassword();
          const passwordHash = await bcrypt.hash(rawPwd, 10);
          const user = await tx.user.create({
            data: {
              email: r.email,
              passwordHash,
              fullName: r.fullName,
              role: 'parent',
              schoolId: scope.schoolId,
              phone: encryptField(r.phone),
            },
          });
          parentId = user.id;
          createdParentIdsByEmail.set(r.email, parentId);
          if (!r._initialPassword) usersNeedingActivation.push(user);
        }
        await tx.parentStudent.upsert({
          where: { parentId_studentId: { parentId, studentId: r.studentId } },
          update: {},
          create: { parentId, studentId: r.studentId, relationship: r.relationship },
        });
        createdCount++;
      }
    }
  });

  // Issue secure single-use activation tokens for accounts created without initialPassword (never logs tokens)
  for (const u of usersNeedingActivation) {
    await issuePasswordResetToken(u, { purpose: 'activation', createdById: actor.id, ttlHours: 24 }).catch(() => {});
  }

  const job = await prisma.importJob.create({
    data: {
      schoolId: scope.schoolId,
      createdById: actor.id,
      importType,
      format: payload.format,
      fileName: payload.fileName || null,
      status: 'completed',
      totalRows: analysis.summary.totalRows,
      validRows: analysis.summary.validRows,
      createdCount,
      skippedCount,
      errorCount: 0,
      summary: { ...analysis.summary, activationTokensQueued: usersNeedingActivation.length },
      errors: null,
    },
  });

  await logAudit({
    schoolId: scope.schoolId,
    userId: actor.id,
    action: 'IMPORT_COMMITTED',
    entityType: 'ImportJob',
    entityId: job.id,
    metadata: { importType, format: payload.format, createdCount, skippedCount, activationTokensQueued: usersNeedingActivation.length },
    ipAddress,
  });

  return {
    jobId: job.id,
    importType,
    status: 'completed',
    totalRows: analysis.summary.totalRows,
    createdCount,
    skippedCount,
    errorCount: 0,
    activationTokensQueued: usersNeedingActivation.length,
  };
}

async function generateTemplate(importType, format = 'csv') {
  if (!TEMPLATES[importType]) {
    throw new AppError(404, `Unsupported template type "${importType}"`);
  }
  const headers = TEMPLATES[importType];
  if (format === 'xlsx') {
    const buffer = await buildXlsxBuffer(`${importType}_template`, headers, []);
    return {
      filename: `${importType}_import_template.xlsx`,
      contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      buffer,
    };
  }
  return {
    filename: `${importType}_import_template.csv`,
    contentType: 'text/csv; charset=utf-8',
    buffer: Buffer.from(serializeCsv(headers, []), 'utf8'),
  };
}

async function listImportJobs(schoolId, query, actor) {
  const { page, limit, skip } = parsePagination(query);
  const where = {
    ...(actor.role === 'super_admin'
      ? { ...(schoolId ? { schoolId } : {}) }
      : { schoolId }),
    ...(query.importType ? { importType: query.importType } : {}),
    ...(query.status ? { status: query.status } : {}),
  };

  const [items, total] = await Promise.all([
    prisma.importJob.findMany({
      where,
      skip,
      take: limit,
      orderBy: { createdAt: 'desc' },
      include: { createdBy: { select: { id: true, fullName: true, role: true } } },
    }),
    prisma.importJob.count({ where }),
  ]);

  return paginatedResponse(items, total, { page, limit });
}

async function getImportJob(id, schoolId, actor) {
  const job = await prisma.importJob.findUnique({
    where: { id },
    include: { createdBy: { select: { id: true, fullName: true, role: true } } },
  });
  if (!job) throw new AppError(404, 'Import job not found');
  if (actor.role !== 'super_admin' && job.schoolId !== schoolId) {
    throw new AppError(404, 'Import job not found');
  }
  return job;
}

module.exports = {
  previewImport,
  commitImport,
  generateTemplate,
  listImportJobs,
  getImportJob,
};
