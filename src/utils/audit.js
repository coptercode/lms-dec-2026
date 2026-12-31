const prisma = require('../config/prisma');

async function logAudit({
  schoolId = null,
  userId = null,
  actorRole = null,
  action,
  entityType,
  entityId = null,
  reason = null,
  metadata = null,
  requestId = null,
  ipAddress = null,
  userAgent = null,
}) {
  try {
    await prisma.auditLog.create({
      data: {
        schoolId,
        userId,
        actorRole,
        action,
        entityType,
        entityId,
        reason,
        metadata: metadata || undefined,
        requestId,
        ipAddress,
        userAgent,
      },
    });
  } catch (err) {
    // Do not fail primary request if audit insert fails, but log to stderr
    console.error('Audit log error:', err.message);
  }
}

module.exports = { logAudit };
