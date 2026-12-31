const jwt = require('jsonwebtoken');
const env = require('../config/env');
const prisma = require('../config/prisma');
const { AppError } = require('../utils/errors');
const { isActiveRole } = require('../constants/roles');

async function authenticate(req, res, next) {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    return next(new AppError(401, 'Missing or invalid authorization token'));
  }

  const token = header.slice(7);
  let payload;
  try {
    payload = jwt.verify(token, env.jwtSecret, { algorithms: ['HS256'] });
  } catch (err) {
    return next(new AppError(401, 'Invalid or expired token'));
  }

  if (!payload || !payload.userId) {
    return next(new AppError(401, 'Invalid or expired token'));
  }

  try {
    const user = await prisma.user.findUnique({
      where: { id: payload.userId },
      include: {
        school: { select: { id: true, isActive: true } },
        studentProfile: { select: { id: true, sectionId: true, academicYearId: true, admissionNo: true } },
        teacherProfile: { select: { id: true, employeeCode: true } },
      },
    });

    if (!user || !user.isActive) {
      return next(new AppError(401, 'Account is inactive or does not exist'));
    }

    if (!isActiveRole(user.role)) {
      return next(new AppError(403, 'This role has been retired and can no longer access the platform'));
    }

    if (user.schoolId && (!user.school || !user.school.isActive)) {
      return next(new AppError(403, 'School account is inactive'));
    }

    if (typeof payload.tokenVersion !== 'number' || payload.tokenVersion !== user.tokenVersion) {
      return next(new AppError(401, 'Token has been revoked or expired'));
    }

    if (payload.sessionId) {
      const session = await prisma.session.findUnique({
        where: { id: payload.sessionId },
        select: { id: true, userId: true, revokedAt: true, expiresAt: true },
      });
      if (
        !session ||
        session.userId !== user.id ||
        session.revokedAt !== null ||
        session.expiresAt <= new Date()
      ) {
        return next(new AppError(401, 'Session has been revoked or expired'));
      }
      req.sessionId = session.id;
    }

    req.user = user;
    return next();
  } catch (err) {
    return next(err);
  }
}

function authorize(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user) {
      return next(new AppError(401, 'Authentication required'));
    }
    if (!isActiveRole(req.user.role) || !allowedRoles.includes(req.user.role)) {
      return next(new AppError(403, 'Insufficient permissions for this action'));
    }
    return next();
  };
}

/**
 * Ensures non-super_admin users only access resources belonging to their own schoolId.
 */
function resolveSchoolId(req) {
  if (req.user.role === 'super_admin') {
    return (
      req.body?.schoolId ||
      req.scopedSchoolId ||
      req.query?.schoolId ||
      req.params?.schoolId ||
      req.user.schoolId
    );
  }
  if (!req.user.schoolId) {
    throw new AppError(403, 'User is not assigned to a school');
  }
  return req.user.schoolId;
}

/**
 * Ensures a parent can only access their own linked children.
 */
async function assertParentOwnsStudent(parentUserId, studentProfileId) {
  const link = await prisma.parentStudent.findUnique({
    where: {
      parentId_studentId: {
        parentId: parentUserId,
        studentId: studentProfileId,
      },
    },
  });
  if (!link || link.status !== 'approved') {
    throw new AppError(403, 'Access denied: student is not linked to this parent account');
  }
  return link;
}

module.exports = {
  authenticate,
  authorize,
  resolveSchoolId,
  assertParentOwnsStudent,
};
