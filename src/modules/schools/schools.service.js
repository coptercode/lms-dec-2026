const prisma = require('../../config/prisma');
const { AppError } = require('../../utils/errors');
const { encryptField, decryptField } = require('../../utils/crypto');
const { parsePagination, paginatedResponse } = require('../../utils/pagination');
const { logAudit } = require('../../utils/audit');

function formatSchool(school) {
  return {
    ...school,
    address: decryptField(school.address),
    phone: decryptField(school.phone),
  };
}

async function listSchools(query) {
  const { page, limit, skip } = parsePagination(query);
  const where = {
    ...(query.boardId ? { boardId: query.boardId } : {}),
    ...(query.isActive !== undefined ? { isActive: query.isActive === 'true' } : {}),
    ...(query.search
      ? {
          OR: [
            { name: { contains: query.search, mode: 'insensitive' } },
            { code: { contains: query.search, mode: 'insensitive' } },
          ],
        }
      : {}),
  };

  const [items, total] = await Promise.all([
    prisma.school.findMany({
      where,
      skip,
      take: limit,
      orderBy: { createdAt: 'desc' },
      include: { board: { select: { id: true, name: true, code: true } } },
    }),
    prisma.school.count({ where }),
  ]);

  return paginatedResponse(items.map(formatSchool), total, { page, limit });
}

async function createSchool(data, actor, ipAddress) {
  const board = await prisma.board.findUnique({ where: { id: data.boardId }, select: { id: true, isActive: true } });
  if (!board) throw new AppError(404, 'Board not found');
  if (!board.isActive) throw new AppError(400, 'Cannot create a school under an inactive board');

  const school = await prisma.school.create({
    data: {
      name: data.name,
      code: data.code,
      boardId: data.boardId,
      address: encryptField(data.address),
      phone: encryptField(data.phone),
      storageLimitMb: data.storageLimitMb,
      aiTokenLimit: data.aiTokenLimit,
    },
    include: { board: { select: { id: true, name: true, code: true } } },
  });

  await logAudit({
    schoolId: school.id,
    userId: actor.id,
    action: 'SCHOOL_CREATED',
    entityType: 'School',
    entityId: school.id,
    metadata: { code: school.code },
    ipAddress,
  });

  return formatSchool(school);
}

async function getSchool(id, actor) {
  if (actor.role !== 'super_admin' && actor.schoolId !== id) {
    throw new AppError(403, 'Access denied to this school');
  }
  const school = await prisma.school.findUnique({
    where: { id },
    include: {
      board: { select: { id: true, name: true, code: true } },
      _count: { select: { users: true, studentProfiles: true, teacherProfiles: true } },
    },
  });
  if (!school) throw new AppError(404, 'School not found');
  return formatSchool(school);
}

async function updateSchool(id, data, actor, ipAddress) {
  if (actor.role !== 'super_admin' && actor.schoolId !== id) {
    throw new AppError(403, 'Access denied to this school');
  }

  const updateData = {
    ...(data.name !== undefined ? { name: data.name } : {}),
    ...(data.address !== undefined ? { address: encryptField(data.address) } : {}),
    ...(data.phone !== undefined ? { phone: encryptField(data.phone) } : {}),
  };

  if (actor.role === 'super_admin') {
    if (data.boardId !== undefined) updateData.boardId = data.boardId;
    if (data.storageLimitMb !== undefined) updateData.storageLimitMb = data.storageLimitMb;
    if (data.aiTokenLimit !== undefined) updateData.aiTokenLimit = data.aiTokenLimit;
  }

  const school = await prisma.school.update({
    where: { id },
    data: updateData,
    include: { board: { select: { id: true, name: true, code: true } } },
  });

  await logAudit({
    schoolId: school.id,
    userId: actor.id,
    action: 'SCHOOL_UPDATED',
    entityType: 'School',
    entityId: school.id,
    ipAddress,
  });

  return formatSchool(school);
}

async function updateSchoolStatus(id, isActive, actor, ipAddress) {
  const school = await prisma.school.update({
    where: { id },
    data: { isActive },
  });

  await logAudit({
    schoolId: school.id,
    userId: actor.id,
    action: isActive ? 'SCHOOL_ACTIVATED' : 'SCHOOL_DEACTIVATED',
    entityType: 'School',
    entityId: school.id,
    ipAddress,
  });

  return formatSchool(school);
}

async function listPlatformSettings() {
  return prisma.platformSetting.findMany({ orderBy: { key: 'asc' } });
}

async function upsertPlatformSetting(key, value, actor, ipAddress) {
  const setting = await prisma.platformSetting.upsert({
    where: { key },
    update: { value, updatedBy: actor.id },
    create: { key, value, updatedBy: actor.id },
  });

  await logAudit({
    userId: actor.id,
    action: 'PLATFORM_SETTING_UPDATED',
    entityType: 'PlatformSetting',
    entityId: setting.id,
    metadata: { key },
    ipAddress,
  });

  return setting;
}

module.exports = {
  listSchools,
  createSchool,
  getSchool,
  updateSchool,
  updateSchoolStatus,
  listPlatformSettings,
  upsertPlatformSetting,
};
