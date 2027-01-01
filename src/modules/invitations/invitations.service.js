const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const prisma = require('../../config/prisma');
const env = require('../../config/env');
const { AppError } = require('../../utils/errors');
const { encryptField, decryptField } = require('../../utils/crypto');
const { parsePagination, paginatedResponse } = require('../../utils/pagination');
const { logAudit } = require('../../utils/audit');
const { isActiveRole } = require('../../constants/roles');
const { hashResetToken, sanitizeUser } = require('../auth/auth.service');
const { getEmailProvider, getEmailProviderStatus } = require('../notifications/providers');

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getDeliveryMessage(deliveryStatus) {
  if (deliveryStatus === 'sent') return null;
  if (deliveryStatus === 'failed') {
    return 'Email delivery failed. Verify email provider configuration and try resending.';
  }
  return 'Email delivery is unavailable because no email provider is configured on the server.';
}

function getEmailStatus() {
  return getEmailProviderStatus();
}

function generateInviteToken() {
  const rawToken = crypto.randomBytes(32).toString('hex');
  return { rawToken, tokenHash: hashResetToken(rawToken) };
}

function sanitizeInvitation(inv) {
  const now = new Date();
  const effectiveStatus =
    inv.status === 'pending' && inv.expiresAt < now ? 'expired' : inv.status;
  return {
    id: inv.id,
    schoolId: inv.schoolId,
    school: inv.school || null,
    email: inv.email,
    fullName: inv.fullName,
    role: inv.role,
    phone: inv.phone ? decryptField(inv.phone) : null,
    sectionId: inv.sectionId,
    academicYearId: inv.academicYearId,
    admissionNo: inv.admissionNo,
    rollNumber: inv.rollNumber,
    employeeCode: inv.employeeCode,
    qualification: inv.qualification,
    facultyAssignments: inv.facultyAssignments || [],
    linkedStudentIds: inv.linkedStudentIds || [],
    status: effectiveStatus,
    deliveryStatus: inv.deliveryStatus,
    deliveryMessage: getDeliveryMessage(inv.deliveryStatus),
    resendCount: inv.resendCount,
    expiresAt: inv.expiresAt,
    lastSentAt: inv.lastSentAt,
    acceptedAt: inv.acceptedAt,
    cancelledAt: inv.cancelledAt,
    invitedBy: inv.invitedBy || null,
    createdUserId: inv.createdUserId,
    createdAt: inv.createdAt,
  };
}

async function sendInvitationEmail({ email, fullName, role, expiresAt, schoolName, rawToken, isResend = false }) {
  try {
    const provider = getEmailProvider();
    const activationUrl = rawToken
      ? `${env.appUrl}/activate?token=${encodeURIComponent(rawToken)}`
      : null;
    const roleLabel =
      role === 'super_admin'
        ? 'Admin'
        : role === 'teacher'
          ? 'Faculty'
          : role === 'student'
            ? 'Student'
            : 'Parent';
    const expiryText = expiresAt.toUTCString();
    const schoolSuffix = schoolName ? ` for ${schoolName}` : '';
    const textLines = [
      `Hello ${fullName},`,
      '',
      `You have been invited to join Multi-Board LMS as ${roleLabel}${schoolSuffix}.`,
      ...(activationUrl ? ['', `Activate your account using this link:`, activationUrl] : []),
      '',
      `This invitation expires on ${expiryText}.`,
      'If you did not expect this invitation, you can safely ignore this email.',
    ];
    const html = [
      `<p>Hello ${escapeHtml(fullName)},</p>`,
      `<p>You have been invited to join <strong>Multi-Board LMS</strong> as <strong>${escapeHtml(roleLabel)}</strong>${schoolName ? ` for <strong>${escapeHtml(schoolName)}</strong>` : ''}.</p>`,
      ...(activationUrl
        ? [
            `<p><a href="${escapeHtml(activationUrl)}">Activate your account</a></p>`,
            `<p style="word-break:break-all;color:#475569;font-size:12px;">${escapeHtml(activationUrl)}</p>`,
          ]
        : []),
      `<p>This invitation expires on ${escapeHtml(expiryText)}.</p>`,
      '<p>If you did not expect this invitation, you can safely ignore this email.</p>',
    ].join('\n');

    const result = await provider.send({
      to: email,
      subject: isResend
        ? 'Reminder: Complete your LMS account setup'
        : 'You are invited to join Multi-Board LMS',
      body: textLines.join('\n'),
      html,
      metadata: { purpose: 'invitation', role, isResend, expiresAt: expiresAt.toISOString() },
    });
    if (result?.status === 'failed' && result?.errorMessage) {
      console.warn(`[invitations] Email delivery failed (provider=${result.provider || 'unknown'}): ${result.errorMessage}`);
    }
    return result?.status || 'skipped';
  } catch (err) {
    console.warn(`[invitations] Email delivery error: ${String(err?.message || 'unexpected error').slice(0, 200)}`);
    return 'failed';
  }
}

async function assertSchoolSeatAvailability(tx, schoolId, role, extraCount = 1) {
  if (!schoolId || (role !== 'student' && role !== 'teacher')) return;
  const activeSub = await tx.schoolSubscription.findFirst({
    where: {
      schoolId,
      status: 'active',
      startDate: { lte: new Date() },
      endDate: { gte: new Date() },
    },
    include: { plan: true },
    orderBy: { createdAt: 'desc' },
  });
  if (!activeSub?.plan) return;
  if (role === 'student') {
    const current = await tx.studentProfile.count({ where: { schoolId } });
    if (current + extraCount > activeSub.plan.maxStudents) {
      throw new AppError(409, `Student seat limit exceeded (${current}/${activeSub.plan.maxStudents})`);
    }
  } else {
    const current = await tx.teacherProfile.count({ where: { schoolId } });
    if (current + extraCount > activeSub.plan.maxTeachers) {
      throw new AppError(409, `Faculty seat limit exceeded (${current}/${activeSub.plan.maxTeachers})`);
    }
  }
}

async function validateInvitationData(data, targetSchoolId) {
  if (!isActiveRole(data.role)) {
    throw new AppError(400, 'This role has been retired and cannot be invited');
  }

  const email = data.email.trim().toLowerCase();
  if (data.role !== 'super_admin' && !targetSchoolId) {
    throw new AppError(400, 'schoolId is required for non-Admin invitations');
  }

  let school = null;
  if (targetSchoolId) {
    school = await prisma.school.findUnique({
      where: { id: targetSchoolId },
      select: { id: true, name: true, code: true, boardId: true, isActive: true },
    });
    if (!school) {
      throw new AppError(404, 'School not found');
    }
  }

  const [existingUser, existingPending] = await Promise.all([
    prisma.user.findUnique({ where: { email }, select: { id: true } }),
    prisma.userInvitation.findFirst({
      where: { email, status: 'pending', expiresAt: { gt: new Date() } },
      select: { id: true },
    }),
  ]);
  if (existingUser) {
    throw new AppError(409, `A user account already exists for ${email}`);
  }
  if (existingPending) {
    throw new AppError(409, `An active pending invitation already exists for ${email}`);
  }

  if (data.role === 'student') {
    if (!data.admissionNo || data.admissionNo.trim().length < 2) {
      throw new AppError(400, 'admissionNo is required when inviting a student');
    }
    const dupAdm = await prisma.studentProfile.findFirst({
      where: { schoolId: targetSchoolId, admissionNo: data.admissionNo.trim() },
      select: { id: true },
    });
    if (dupAdm) {
      throw new AppError(409, `Admission number "${data.admissionNo}" already exists in this school`);
    }
    if (data.sectionId) {
      const section = await prisma.section.findUnique({
        where: { id: data.sectionId },
        include: { classRoom: { select: { schoolId: true, academicYearId: true } } },
      });
      if (!section || section.classRoom.schoolId !== targetSchoolId) {
        throw new AppError(400, 'Invalid sectionId for the selected school');
      }
      if (data.academicYearId && section.classRoom.academicYearId !== data.academicYearId) {
        throw new AppError(400, 'sectionId does not belong to the selected academicYearId');
      }
    }
    if (data.academicYearId) {
      const yr = await prisma.academicYear.findFirst({
        where: { id: data.academicYearId, schoolId: targetSchoolId },
        select: { id: true },
      });
      if (!yr) {
        throw new AppError(400, 'Invalid academicYearId for the selected school');
      }
    }
  }

  let validatedAssignments = [];
  if (data.role === 'teacher') {
    if (!data.employeeCode || data.employeeCode.trim().length < 2) {
      throw new AppError(400, 'employeeCode is required when inviting faculty');
    }
    const dupEmp = await prisma.teacherProfile.findFirst({
      where: { schoolId: targetSchoolId, employeeCode: data.employeeCode.trim() },
      select: { id: true },
    });
    if (dupEmp) {
      throw new AppError(409, `Employee code "${data.employeeCode}" already exists in this school`);
    }
    if (Array.isArray(data.facultyAssignments) && data.facultyAssignments.length > 0) {
      const seen = new Set();
      for (const a of data.facultyAssignments) {
        const key = `${a.sectionId}|${a.subjectId}|${a.academicYearId}`;
        if (seen.has(key)) continue;
        seen.add(key);
        const [section, subject, year] = await Promise.all([
          prisma.section.findUnique({
            where: { id: a.sectionId },
            include: { classRoom: { select: { schoolId: true, gradeLevelId: true, academicYearId: true } } },
          }),
          prisma.subject.findUnique({
            where: { id: a.subjectId },
            include: { gradeLevel: { select: { boardId: true } } },
          }),
          prisma.academicYear.findFirst({
            where: { id: a.academicYearId, schoolId: targetSchoolId },
            select: { id: true },
          }),
        ]);
        if (!section || section.classRoom.schoolId !== targetSchoolId) {
          throw new AppError(400, 'Faculty assignment section does not belong to this school');
        }
        if (!year || section.classRoom.academicYearId !== year.id) {
          throw new AppError(400, 'Faculty assignment academic year does not match section');
        }
        if (!subject || (subject.schoolId && subject.schoolId !== targetSchoolId)) {
          throw new AppError(400, 'Faculty assignment subject is invalid for this school');
        }
        if (subject.gradeLevel.boardId !== school.boardId) {
          throw new AppError(400, 'Faculty assignment subject belongs to another board');
        }
        if (subject.gradeLevelId !== section.classRoom.gradeLevelId) {
          throw new AppError(400, 'Faculty assignment subject grade does not match section grade');
        }
        validatedAssignments.push(a);
      }
    }
  }

  let validatedStudentIds = [];
  if (data.role === 'parent' && Array.isArray(data.linkedStudentIds) && data.linkedStudentIds.length > 0) {
    const uniqueIds = [...new Set(data.linkedStudentIds)];
    const students = await prisma.studentProfile.findMany({
      where: { id: { in: uniqueIds }, schoolId: targetSchoolId },
      select: { id: true },
    });
    if (students.length !== uniqueIds.length) {
      throw new AppError(400, 'All linkedStudentIds must belong to the selected school');
    }
    validatedStudentIds = uniqueIds;
  }

  return {
    email,
    school,
    validatedAssignments,
    validatedStudentIds,
  };
}

async function listInvitations(schoolId, query = {}) {
  const { page, limit, skip } = parsePagination(query);
  const now = new Date();
  const search = typeof query.search === 'string' ? query.search.trim() : '';

  const statusFilter = query.status;
  let statusWhere = {};
  if (statusFilter === 'pending') {
    statusWhere = { status: 'pending', expiresAt: { gt: now } };
  } else if (statusFilter === 'expired') {
    statusWhere = {
      OR: [{ status: 'expired' }, { status: 'pending', expiresAt: { lte: now } }],
    };
  } else if (statusFilter === 'accepted' || statusFilter === 'cancelled') {
    statusWhere = { status: statusFilter };
  }

  const where = {
    ...(schoolId ? { schoolId } : {}),
    ...(query.role ? { role: query.role } : {}),
    ...statusWhere,
    ...(search
      ? {
          OR: [
            { email: { contains: search, mode: 'insensitive' } },
            { fullName: { contains: search, mode: 'insensitive' } },
          ],
        }
      : {}),
  };

  const [items, total] = await Promise.all([
    prisma.userInvitation.findMany({
      where,
      skip,
      take: limit,
      orderBy: { createdAt: 'desc' },
      include: {
        school: { select: { id: true, name: true, code: true } },
        invitedBy: { select: { id: true, fullName: true, email: true } },
      },
    }),
    prisma.userInvitation.count({ where }),
  ]);

  return paginatedResponse(items.map(sanitizeInvitation), total, { page, limit });
}

async function createInvitation(data, schoolId, actor, ipAddress) {
  if (actor.role !== 'super_admin') {
    throw new AppError(403, 'Only Admin can create user invitations');
  }
  const targetSchoolId = data.role === 'super_admin' ? null : data.schoolId || schoolId || null;
  const { email, school, validatedAssignments, validatedStudentIds } = await validateInvitationData(
    data,
    targetSchoolId
  );
  await assertSchoolSeatAvailability(prisma, targetSchoolId, data.role, 1);

  const { rawToken, tokenHash } = generateInviteToken();
  const ttlHours = data.ttlHours || 72;
  const expiresAt = new Date(Date.now() + ttlHours * 60 * 60 * 1000);

  const created = await prisma.userInvitation.create({
    data: {
      schoolId: targetSchoolId,
      email,
      fullName: data.fullName.trim(),
      role: data.role,
      phone: data.phone ? encryptField(data.phone.trim()) : null,
      sectionId: data.role === 'student' ? data.sectionId || null : null,
      academicYearId: data.role === 'student' ? data.academicYearId || null : null,
      admissionNo: data.role === 'student' ? data.admissionNo.trim() : null,
      rollNumber: data.role === 'student' ? data.rollNumber?.trim() || null : null,
      guardianContact:
        data.role === 'student' && data.guardianContact
          ? encryptField(data.guardianContact.trim())
          : null,
      employeeCode: data.role === 'teacher' ? data.employeeCode.trim() : null,
      qualification: data.role === 'teacher' ? data.qualification?.trim() || null : null,
      facultyAssignments: data.role === 'teacher' ? validatedAssignments : null,
      linkedStudentIds: data.role === 'parent' ? validatedStudentIds : null,
      tokenHash,
      status: 'pending',
      deliveryStatus: 'skipped',
      expiresAt,
      lastSentAt: new Date(),
      invitedById: actor.id,
    },
    include: {
      school: { select: { id: true, name: true, code: true } },
      invitedBy: { select: { id: true, fullName: true, email: true } },
    },
  });

  const deliveryStatus = await sendInvitationEmail({
    email,
    fullName: data.fullName.trim(),
    role: data.role,
    expiresAt,
    schoolName: school?.name || null,
    rawToken,
  });

  const finalRecord =
    deliveryStatus !== 'skipped'
      ? await prisma.userInvitation.update({
          where: { id: created.id },
          data: { deliveryStatus },
          include: {
            school: { select: { id: true, name: true, code: true } },
            invitedBy: { select: { id: true, fullName: true, email: true } },
          },
        })
      : created;

  await logAudit({
    schoolId: targetSchoolId,
    userId: actor.id,
    action: 'INVITATION_CREATED',
    entityType: 'UserInvitation',
    entityId: finalRecord.id,
    metadata: { email, role: data.role, deliveryStatus, expiresAt: expiresAt.toISOString() },
    ipAddress,
  });

  return sanitizeInvitation(finalRecord);
}

async function bulkCreateInvitations(payload, schoolId, actor, ipAddress) {
  if (actor.role !== 'super_admin') {
    throw new AppError(403, 'Only Admin can bulk invite users');
  }
  const defaultSchoolId = payload.schoolId || schoolId || null;
  const ttlHours = payload.ttlHours || 72;
  const seenEmails = new Set();
  const seenAdmissions = new Set();
  const seenEmployees = new Set();
  const errors = [];
  const prepared = [];

  for (let i = 0; i < payload.invitations.length; i += 1) {
    const item = payload.invitations[i];
    const rowNumber = i + 1;
    const targetSchoolId =
      item.role === 'super_admin' ? null : item.schoolId || defaultSchoolId || null;
    const email = String(item.email || '').trim().toLowerCase();

    if (seenEmails.has(email)) {
      errors.push({ row: rowNumber, email, field: 'email', message: 'Duplicate email in batch' });
      continue;
    }
    seenEmails.add(email);

    if (item.role === 'student' && item.admissionNo) {
      const k = `${targetSchoolId}:${item.admissionNo.trim().toLowerCase()}`;
      if (seenAdmissions.has(k)) {
        errors.push({ row: rowNumber, email, field: 'admissionNo', message: 'Duplicate admissionNo in batch' });
        continue;
      }
      seenAdmissions.add(k);
    }
    if (item.role === 'teacher' && item.employeeCode) {
      const k = `${targetSchoolId}:${item.employeeCode.trim().toLowerCase()}`;
      if (seenEmployees.has(k)) {
        errors.push({ row: rowNumber, email, field: 'employeeCode', message: 'Duplicate employeeCode in batch' });
        continue;
      }
      seenEmployees.add(k);
    }

    try {
      const validated = await validateInvitationData(item, targetSchoolId);
      prepared.push({ item, targetSchoolId, ...validated });
    } catch (err) {
      errors.push({ row: rowNumber, email, field: 'row', message: err.message });
    }
  }

  // Group seat limit validation by school + role
  const counts = new Map();
  for (const p of prepared) {
    if (p.targetSchoolId && (p.item.role === 'student' || p.item.role === 'teacher')) {
      const key = `${p.targetSchoolId}:${p.item.role}`;
      counts.set(key, (counts.get(key) || 0) + 1);
    }
  }
  for (const [key, cnt] of counts.entries()) {
    const [sid, role] = key.split(':');
    try {
      await assertSchoolSeatAvailability(prisma, sid, role, cnt);
    } catch (err) {
      errors.push({ row: 0, email: '', field: role, message: err.message });
    }
  }

  if (payload.previewOnly) {
    return {
      valid: errors.length === 0,
      totalRows: payload.invitations.length,
      validRows: prepared.length,
      errorCount: errors.length,
      errors,
    };
  }

  if (errors.length > 0) {
    throw new AppError(400, 'Bulk invitation validation failed', { errors });
  }

  const expiresAt = new Date(Date.now() + ttlHours * 60 * 60 * 1000);
  const created = await prisma.$transaction(async (tx) => {
    const rows = [];
    for (const p of prepared) {
      const { rawToken, tokenHash } = generateInviteToken();
      const row = await tx.userInvitation.create({
        data: {
          schoolId: p.targetSchoolId,
          email: p.email,
          fullName: p.item.fullName.trim(),
          role: p.item.role,
          phone: p.item.phone ? encryptField(p.item.phone.trim()) : null,
          sectionId: p.item.role === 'student' ? p.item.sectionId || null : null,
          academicYearId: p.item.role === 'student' ? p.item.academicYearId || null : null,
          admissionNo: p.item.role === 'student' ? p.item.admissionNo.trim() : null,
          rollNumber: p.item.role === 'student' ? p.item.rollNumber?.trim() || null : null,
          guardianContact:
            p.item.role === 'student' && p.item.guardianContact
              ? encryptField(p.item.guardianContact.trim())
              : null,
          employeeCode: p.item.role === 'teacher' ? p.item.employeeCode.trim() : null,
          qualification: p.item.role === 'teacher' ? p.item.qualification?.trim() || null : null,
          facultyAssignments: p.item.role === 'teacher' ? p.validatedAssignments : null,
          linkedStudentIds: p.item.role === 'parent' ? p.validatedStudentIds : null,
          tokenHash,
          status: 'pending',
          deliveryStatus: 'skipped',
          expiresAt,
          lastSentAt: new Date(),
          invitedById: actor.id,
        },
        include: {
          school: { select: { id: true, name: true, code: true } },
          invitedBy: { select: { id: true, fullName: true, email: true } },
        },
      });
      rows.push({ row, rawToken, schoolName: p.school?.name || null });
    }
    return rows;
  });

  // Attempt honest email delivery outside DB transaction
  let sentCount = 0;
  let skippedCount = 0;
  let failedCount = 0;
  const results = [];
  for (const entry of created) {
    const status = await sendInvitationEmail({
      email: entry.row.email,
      fullName: entry.row.fullName,
      role: entry.row.role,
      expiresAt: entry.row.expiresAt,
      schoolName: entry.schoolName,
      rawToken: entry.rawToken,
    });
    if (status === 'sent') sentCount += 1;
    else if (status === 'failed') failedCount += 1;
    else skippedCount += 1;

    if (status !== 'skipped') {
      await prisma.userInvitation.update({
        where: { id: entry.row.id },
        data: { deliveryStatus: status },
      });
    }
    results.push(sanitizeInvitation({ ...entry.row, deliveryStatus: status }));
  }

  await logAudit({
    schoolId: defaultSchoolId,
    userId: actor.id,
    action: 'INVITATION_BULK_CREATED',
    entityType: 'UserInvitation',
    entityId: results[0]?.id || actor.id,
    metadata: { count: results.length, sentCount, skippedCount, failedCount },
    ipAddress,
  });

  return {
    createdCount: results.length,
    deliverySummary: { sent: sentCount, skipped: skippedCount, failed: failedCount },
    invitations: results,
  };
}

async function resendInvitation(id, data, actor, ipAddress) {
  if (actor.role !== 'super_admin') {
    throw new AppError(403, 'Only Admin can resend invitations');
  }
  const existing = await prisma.userInvitation.findUnique({
    where: { id },
    include: { school: { select: { id: true, name: true, code: true } } },
  });
  if (!existing) throw new AppError(404, 'Invitation not found');
  if (existing.status === 'accepted') {
    throw new AppError(400, 'Cannot resend an already accepted invitation');
  }
  if (existing.status === 'cancelled') {
    throw new AppError(400, 'Cannot resend a cancelled invitation');
  }

  const { rawToken, tokenHash } = generateInviteToken();
  const ttlHours = data.ttlHours || 72;
  const expiresAt = new Date(Date.now() + ttlHours * 60 * 60 * 1000);

  // Rotate token hash first so the old token is immediately invalidated
  await prisma.userInvitation.update({
    where: { id },
    data: {
      tokenHash,
      status: 'pending',
      expiresAt,
      deliveryStatus: 'skipped',
      lastSentAt: new Date(),
      resendCount: { increment: 1 },
    },
  });

  const deliveryStatus = await sendInvitationEmail({
    email: existing.email,
    fullName: existing.fullName,
    role: existing.role,
    expiresAt,
    schoolName: existing.school?.name || null,
    rawToken,
    isResend: true,
  });

  const updated = await prisma.userInvitation.update({
    where: { id },
    data: { deliveryStatus },
    include: {
      school: { select: { id: true, name: true, code: true } },
      invitedBy: { select: { id: true, fullName: true, email: true } },
    },
  });

  await logAudit({
    schoolId: existing.schoolId,
    userId: actor.id,
    action: 'INVITATION_RESENT',
    entityType: 'UserInvitation',
    entityId: id,
    metadata: { email: existing.email, deliveryStatus, resendCount: updated.resendCount },
    ipAddress,
  });

  return sanitizeInvitation(updated);
}

async function cancelInvitation(id, actor, ipAddress) {
  if (actor.role !== 'super_admin') {
    throw new AppError(403, 'Only Admin can cancel invitations');
  }
  const existing = await prisma.userInvitation.findUnique({ where: { id } });
  if (!existing) throw new AppError(404, 'Invitation not found');
  if (existing.status === 'accepted') {
    throw new AppError(400, 'Cannot cancel an already accepted invitation');
  }
  if (existing.status === 'cancelled') {
    throw new AppError(400, 'Invitation is already cancelled');
  }

  const { tokenHash: rotatedInvalidHash } = generateInviteToken();
  const updated = await prisma.userInvitation.update({
    where: { id },
    data: {
      status: 'cancelled',
      cancelledAt: new Date(),
      tokenHash: rotatedInvalidHash,
    },
    include: {
      school: { select: { id: true, name: true, code: true } },
      invitedBy: { select: { id: true, fullName: true, email: true } },
    },
  });

  await logAudit({
    schoolId: existing.schoolId,
    userId: actor.id,
    action: 'INVITATION_CANCELLED',
    entityType: 'UserInvitation',
    entityId: id,
    metadata: { email: existing.email },
    ipAddress,
  });

  return sanitizeInvitation(updated);
}

async function verifyInvitationToken(rawToken) {
  if (!rawToken || typeof rawToken !== 'string' || rawToken.length < 16) {
    throw new AppError(400, 'Invalid invitation token');
  }
  const tokenHash = hashResetToken(rawToken.trim());
  const inv = await prisma.userInvitation.findUnique({
    where: { tokenHash },
    include: { school: { select: { name: true, code: true } } },
  });
  if (!inv || inv.status !== 'pending' || inv.expiresAt < new Date()) {
    throw new AppError(400, 'Invitation token is invalid, expired, or already used');
  }
  return {
    email: inv.email,
    fullName: inv.fullName,
    role: inv.role,
    schoolName: inv.school?.name || null,
    expiresAt: inv.expiresAt,
  };
}

async function acceptInvitation(data, ipAddress) {
  const tokenHash = hashResetToken(data.token.trim());
  const inv = await prisma.userInvitation.findUnique({ where: { tokenHash } });
  if (!inv || inv.status !== 'pending' || inv.expiresAt < new Date()) {
    throw new AppError(400, 'Invitation token is invalid, expired, or already used');
  }
  if (!isActiveRole(inv.role)) {
    throw new AppError(403, 'This role has been retired and cannot be activated');
  }

  const passwordHash = await bcrypt.hash(data.password, 10);

  const createdUser = await prisma.$transaction(async (tx) => {
    const existingEmail = await tx.user.findUnique({ where: { email: inv.email }, select: { id: true } });
    if (existingEmail) {
      throw new AppError(409, 'An account already exists for this email address');
    }

    await assertSchoolSeatAvailability(tx, inv.schoolId, inv.role, 1);

    const user = await tx.user.create({
      data: {
        schoolId: inv.schoolId,
        email: inv.email,
        passwordHash,
        fullName: data.fullName?.trim() || inv.fullName,
        role: inv.role,
        phone: data.phone ? encryptField(data.phone.trim()) : inv.phone,
        isActive: true,
        passwordChangedAt: new Date(),
      },
    });

    if (inv.role === 'student') {
      await tx.studentProfile.create({
        data: {
          userId: user.id,
          schoolId: inv.schoolId,
          sectionId: inv.sectionId,
          academicYearId: inv.academicYearId,
          admissionNo: inv.admissionNo,
          rollNumber: inv.rollNumber,
          guardianContact: inv.guardianContact,
        },
      });
    } else if (inv.role === 'teacher') {
      const profile = await tx.teacherProfile.create({
        data: {
          userId: user.id,
          schoolId: inv.schoolId,
          employeeCode: inv.employeeCode,
          qualification: inv.qualification,
        },
      });
      const assignments = Array.isArray(inv.facultyAssignments) ? inv.facultyAssignments : [];
      for (const a of assignments) {
        await tx.teacherSubjectAssignment.upsert({
          where: {
            teacherId_sectionId_subjectId_academicYearId: {
              teacherId: profile.id,
              sectionId: a.sectionId,
              subjectId: a.subjectId,
              academicYearId: a.academicYearId,
            },
          },
          update: {},
          create: {
            teacherId: profile.id,
            sectionId: a.sectionId,
            subjectId: a.subjectId,
            academicYearId: a.academicYearId,
          },
        });
      }
    } else if (inv.role === 'parent') {
      const studentIds = Array.isArray(inv.linkedStudentIds) ? inv.linkedStudentIds : [];
      for (const studentId of studentIds) {
        await tx.parentStudent.upsert({
          where: { parentId_studentId: { parentId: user.id, studentId } },
          update: {},
          create: { parentId: user.id, studentId, relationship: 'parent' },
        });
      }
    }

    const fresh = await tx.userInvitation.updateMany({
      where: { id: inv.id, status: 'pending' },
      data: {
        status: 'accepted',
        acceptedAt: new Date(),
        createdUserId: user.id,
      },
    });
    if (fresh.count !== 1) {
      throw new AppError(409, 'Invitation has already been accepted');
    }

    return tx.user.findUnique({
      where: { id: user.id },
      include: {
        studentProfile: { select: { id: true, sectionId: true, academicYearId: true, admissionNo: true } },
        teacherProfile: { select: { id: true, employeeCode: true, qualification: true } },
      },
    });
  });

  await logAudit({
    schoolId: inv.schoolId,
    userId: createdUser.id,
    action: 'INVITATION_ACCEPTED',
    entityType: 'UserInvitation',
    entityId: inv.id,
    metadata: { email: inv.email, role: inv.role },
    ipAddress,
  });

  return sanitizeUser(createdUser);
}

module.exports = {
  getEmailStatus,
  listInvitations,
  createInvitation,
  bulkCreateInvitations,
  resendInvitation,
  cancelInvitation,
  verifyInvitationToken,
  acceptInvitation,
};
