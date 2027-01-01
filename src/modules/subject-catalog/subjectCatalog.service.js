const prisma = require('../../config/prisma');
const { AppError } = require('../../utils/errors');
const { logAudit } = require('../../utils/audit');
const { isAdminRole } = require('../../constants/roles');
const {
  parseCsv,
  decodeBase64File,
  parseXlsxBuffer,
  serializeCsv,
  buildXlsxBuffer,
  MAX_IMPORT_ROWS,
} = require('../../utils/csv');

const BULK_TEMPLATE_HEADERS = [
  'catalogCode',
  'catalogName',
  'catalogDescription',
  'isShared',
  'boardCode',
  'gradeNumber',
  'offeringCode',
  'offeringName',
  'curriculumVersion',
  'isActive',
];

const CANONICAL_PRESET_CATALOG = [
  { code: 'MATHEMATICS', name: 'Mathematics', grades: [9, 10, 11, 12] },
  { code: 'SCIENCE', name: 'Science', grades: [9, 10, 11, 12] },
  { code: 'SOCIAL_SCIENCE', name: 'Social Science', grades: [9, 10, 11, 12] },
  { code: 'BIOLOGY', name: 'Biology', grades: [9, 10, 11, 12] },
  { code: 'PHYSICS', name: 'Physics', grades: [9, 10, 11, 12] },
  { code: 'CHEMISTRY', name: 'Chemistry', grades: [9, 10, 11, 12] },
  { code: 'COMPUTER_SCIENCE', name: 'Computer Science', grades: [11, 12] },
];

function computeEffectiveActive(subject, configMap) {
  if (subject.isArchived) return false;
  if (subject.catalog && subject.catalog.isActive === false) return false;
  if (configMap && configMap.has(subject.id)) {
    return Boolean(configMap.get(subject.id));
  }
  return Boolean(subject.isActive);
}

async function listCatalog(query) {
  const where = {
    ...(query.isActive === 'true' ? { isActive: true } : query.isActive === 'false' ? { isActive: false } : {}),
    ...(query.search
      ? {
          OR: [
            { code: { contains: String(query.search).trim(), mode: 'insensitive' } },
            { name: { contains: String(query.search).trim(), mode: 'insensitive' } },
          ],
        }
      : {}),
  };

  return prisma.subjectCatalog.findMany({
    where,
    orderBy: [{ name: 'asc' }],
    include: {
      _count: { select: { subjects: true } },
    },
  });
}

async function getCatalogById(id, schoolId, actor) {
  let schoolBoardId = null;
  if (actor.role !== 'super_admin') {
    const school = schoolId
      ? await prisma.school.findUnique({ where: { id: schoolId }, select: { boardId: true } })
      : null;
    schoolBoardId = school?.boardId || null;
  }

  const catalog = await prisma.subjectCatalog.findUnique({
    where: { id },
    include: {
      subjects: {
        where: {
          ...(actor.role !== 'super_admin'
            ? {
                gradeLevel: { boardId: schoolBoardId || '__none__' },
                OR: [{ schoolId }, { schoolId: null }],
              }
            : {}),
        },
        include: {
          gradeLevel: {
            select: {
              id: true,
              gradeNumber: true,
              name: true,
              board: { select: { id: true, code: true, name: true, isActive: true } },
            },
          },
          ...(schoolId
            ? { schoolConfigs: { where: { schoolId }, select: { isActive: true, assignedAt: true } } }
            : {}),
        },
        orderBy: [{ gradeLevel: { gradeNumber: 'asc' } }, { code: 'asc' }],
      },
    },
  });

  if (!catalog) throw new AppError(404, 'SubjectCatalog entry not found');
  return catalog;
}

async function createCatalog(data, actor, ipAddress) {
  const existingCode = await prisma.subjectCatalog.findFirst({
    where: { code: { equals: data.code, mode: 'insensitive' } },
    select: { id: true },
  });
  if (existingCode) {
    throw new AppError(409, `Canonical subject code "${data.code}" already exists`);
  }

  const existingName = await prisma.subjectCatalog.findFirst({
    where: { name: { equals: data.name, mode: 'insensitive' } },
    select: { id: true },
  });
  if (existingName) {
    throw new AppError(409, `Canonical subject name "${data.name}" already exists`);
  }

  const created = await prisma.subjectCatalog.create({
    data: {
      code: data.code.toUpperCase(),
      name: data.name,
      description: data.description ?? null,
      isActive: data.isActive ?? true,
      isShared: data.isShared ?? true,
    },
  });

  await logAudit({
    schoolId: null,
    userId: actor.id,
    action: 'SUBJECT_CATALOG_CREATED',
    entityType: 'SubjectCatalog',
    entityId: created.id,
    metadata: { code: created.code, name: created.name },
    ipAddress,
  });

  return created;
}

async function updateCatalog(id, data, actor, ipAddress) {
  const existing = await prisma.subjectCatalog.findUnique({ where: { id } });
  if (!existing) throw new AppError(404, 'SubjectCatalog entry not found');

  if (data.name && data.name.toLowerCase() !== existing.name.toLowerCase()) {
    const dupName = await prisma.subjectCatalog.findFirst({
      where: { id: { not: id }, name: { equals: data.name, mode: 'insensitive' } },
      select: { id: true },
    });
    if (dupName) {
      throw new AppError(409, `Canonical subject name "${data.name}" already exists`);
    }
  }

  const updated = await prisma.subjectCatalog.update({ where: { id }, data });

  await logAudit({
    schoolId: null,
    userId: actor.id,
    action: 'SUBJECT_CATALOG_UPDATED',
    entityType: 'SubjectCatalog',
    entityId: id,
    metadata: { code: updated.code, isActive: updated.isActive, isShared: updated.isShared },
    ipAddress,
  });

  return updated;
}

async function mapOfferings(catalogId, mappings, actor, ipAddress) {
  const catalog = await prisma.subjectCatalog.findUnique({ where: { id: catalogId } });
  if (!catalog) throw new AppError(404, 'SubjectCatalog entry not found');

  const boards = await prisma.board.findMany({ include: { grades: true } });
  const boardByCode = new Map(boards.map((b) => [b.code.toUpperCase(), b]));
  const gradeById = new Map();
  for (const b of boards) {
    for (const g of b.grades) {
      gradeById.set(g.id, { ...g, board: b });
    }
  }

  const resolvedMappings = [];
  const schoolIdsToVerify = new Set();

  for (let i = 0; i < mappings.length; i++) {
    const m = mappings[i];
    let grade = null;
    if (m.gradeLevelId) {
      grade = gradeById.get(m.gradeLevelId) || null;
      if (!grade) throw new AppError(404, `Mapping ${i + 1}: gradeLevelId not found`);
    } else {
      const board = boardByCode.get(String(m.boardCode || '').toUpperCase());
      if (!board) throw new AppError(404, `Mapping ${i + 1}: boardCode "${m.boardCode}" not found`);
      const foundGrade = board.grades.find((g) => g.gradeNumber === m.gradeNumber);
      if (!foundGrade) throw new AppError(404, `Mapping ${i + 1}: Class ${m.gradeNumber} not found for ${board.code}`);
      grade = { ...foundGrade, board };
    }
    if (!grade.board.isActive) {
      throw new AppError(400, `Mapping ${i + 1}: board "${grade.board.code}" is inactive`);
    }
    const targetSchoolId = m.schoolId || null;
    if (targetSchoolId) schoolIdsToVerify.add(targetSchoolId);

    const offeringCode = (m.codeOverride || `${catalog.code}-${grade.gradeNumber}`).toUpperCase();
    const offeringName = m.nameOverride || catalog.name;
    resolvedMappings.push({
      grade,
      targetSchoolId,
      offeringCode,
      offeringName,
      description: m.description ?? catalog.description ?? null,
      curriculumVersion: m.curriculumVersion || '1.0',
      isActive: m.isActive ?? true,
    });
  }

  if (schoolIdsToVerify.size > 0) {
    const schools = await prisma.school.findMany({
      where: { id: { in: [...schoolIdsToVerify] } },
      select: { id: true, boardId: true },
    });
    const schoolById = new Map(schools.map((s) => [s.id, s]));
    for (const r of resolvedMappings) {
      if (!r.targetSchoolId) continue;
      const sch = schoolById.get(r.targetSchoolId);
      if (!sch) throw new AppError(404, `School ${r.targetSchoolId} not found`);
      if (sch.boardId !== r.grade.board.id) {
        throw new AppError(400, `School does not belong to board "${r.grade.board.code}"`);
      }
    }
  }

  let createdCount = 0;
  let skippedCount = 0;
  const createdSubjects = [];

  await prisma.$transaction(async (tx) => {
    for (const r of resolvedMappings) {
      const existing = await tx.subject.findFirst({
        where: {
          gradeLevelId: r.grade.id,
          schoolId: r.targetSchoolId,
          OR: [
            { catalogId: catalog.id },
            { code: { equals: r.offeringCode, mode: 'insensitive' } },
          ],
        },
        select: { id: true },
      });
      if (existing) {
        skippedCount++;
        continue;
      }
      const sub = await tx.subject.create({
        data: {
          gradeLevelId: r.grade.id,
          schoolId: r.targetSchoolId,
          catalogId: catalog.id,
          code: r.offeringCode,
          name: r.offeringName,
          description: r.description,
          curriculumVersion: r.curriculumVersion,
          isActive: r.isActive,
        },
      });
      createdSubjects.push(sub);
      createdCount++;
    }
  });

  await logAudit({
    schoolId: null,
    userId: actor.id,
    action: 'SUBJECT_CATALOG_MAPPED',
    entityType: 'SubjectCatalog',
    entityId: catalog.id,
    metadata: { createdCount, skippedCount },
    ipAddress,
  });

  return { catalogId: catalog.id, createdCount, skippedCount, createdSubjects };
}

async function normalizeBulkRows(payload) {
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
  if (payload.format === 'csv') return parseCsv(buffer.toString('utf8')).rows;
  const parsed = await parseXlsxBuffer(buffer);
  return parsed.rows;
}

async function bulkImportCatalog(payload, actor, ipAddress) {
  const rawRows = await normalizeBulkRows(payload);
  const boards = await prisma.board.findMany({ include: { grades: true } });
  const boardByCode = new Map(boards.map((b) => [b.code.toUpperCase(), b]));
  const existingCatalogs = await prisma.subjectCatalog.findMany();
  const catalogByCode = new Map(existingCatalogs.map((c) => [c.code.toUpperCase(), c]));
  const catalogByName = new Map(existingCatalogs.map((c) => [c.name.toLowerCase(), c]));

  const errors = [];
  const planned = [];
  const seenMappings = new Set();
  const seenNewCatalogNames = new Map(); // nameLower -> codeUpper

  for (const { rowNumber, data } of rawRows) {
    const catalogCode = String(data.catalogCode || '').trim().toUpperCase();
    const catalogName = String(data.catalogName || '').trim();
    const catalogDescription = String(data.catalogDescription || '').trim() || null;
    const isShared = String(data.isShared || 'true').toLowerCase() !== 'false';
    const boardCode = String(data.boardCode || '').trim().toUpperCase();
    const gradeRaw = data.gradeNumber;
    const offeringCode = String(data.offeringCode || '').trim().toUpperCase() || null;
    const offeringName = String(data.offeringName || '').trim() || null;
    const curriculumVersion = String(data.curriculumVersion || '1.0').trim() || '1.0';
    const isActive = String(data.isActive || 'true').toLowerCase() !== 'false';

    if (!/^[A-Z0-9][A-Z0-9_-]{1,39}$/.test(catalogCode)) {
      errors.push({ rowNumber, field: 'catalogCode', message: 'Invalid catalogCode (2-40 uppercase alphanumeric/_/-)' });
      continue;
    }
    if (catalogName.length < 2 || catalogName.length > 120) {
      errors.push({ rowNumber, field: 'catalogName', message: 'catalogName must be 2-120 characters' });
      continue;
    }

    const existingByCode = catalogByCode.get(catalogCode);
    const existingByName = catalogByName.get(catalogName.toLowerCase());
    if (existingByName && (!existingByCode || existingByName.id !== existingByCode.id)) {
      errors.push({ rowNumber, field: 'catalogName', message: `Duplicate canonical name "${catalogName}" mapped to another code` });
      continue;
    }
    const prevFileCode = seenNewCatalogNames.get(catalogName.toLowerCase());
    if (prevFileCode && prevFileCode !== catalogCode) {
      errors.push({ rowNumber, field: 'catalogName', message: `Conflicting canonical name "${catalogName}" in import file` });
      continue;
    }
    seenNewCatalogNames.set(catalogName.toLowerCase(), catalogCode);

    let grade = null;
    if (boardCode || (gradeRaw !== undefined && gradeRaw !== '')) {
      const board = boardByCode.get(boardCode);
      if (!board) {
        errors.push({ rowNumber, field: 'boardCode', message: `Board "${boardCode}" not found` });
        continue;
      }
      if (!board.isActive) {
        errors.push({ rowNumber, field: 'boardCode', message: `Board "${boardCode}" is inactive` });
        continue;
      }
      const gradeNum = Number(gradeRaw);
      if (!Number.isInteger(gradeNum) || gradeNum < 9 || gradeNum > 12) {
        errors.push({ rowNumber, field: 'gradeNumber', message: 'gradeNumber must be an integer between 9 and 12' });
        continue;
      }
      grade = board.grades.find((g) => g.gradeNumber === gradeNum);
      if (!grade) {
        errors.push({ rowNumber, field: 'gradeNumber', message: `Class ${gradeNum} not found for board "${boardCode}"` });
        continue;
      }
      const mapKey = `${catalogCode}:${grade.id}`;
      if (seenMappings.has(mapKey)) {
        errors.push({ rowNumber, field: 'boardCode', message: `Duplicate mapping for "${catalogCode}" -> ${boardCode} Class ${gradeNum}` });
        continue;
      }
      seenMappings.add(mapKey);
    }

    planned.push({
      catalogCode,
      catalogName,
      catalogDescription,
      isShared,
      gradeLevelId: grade?.id || null,
      gradeNumber: grade?.gradeNumber || null,
      boardCode: boardCode || null,
      offeringCode: offeringCode || (grade ? `${catalogCode}-${grade.gradeNumber}` : null),
      offeringName: offeringName || catalogName,
      curriculumVersion,
      isActive,
    });
  }

  if (payload.previewOnly || errors.length > 0) {
    return {
      valid: errors.length === 0,
      previewOnly: Boolean(payload.previewOnly),
      totalRows: rawRows.length,
      validRows: planned.length,
      errorCount: errors.length,
      errors,
    };
  }

  let catalogCreated = 0;
  let catalogSkipped = 0;
  let offeringsCreated = 0;
  let offeringsSkipped = 0;
  const processedCatalogs = new Set();

  await prisma.$transaction(async (tx) => {
    for (const p of planned) {
      let cat = await tx.subjectCatalog.findFirst({
        where: { code: { equals: p.catalogCode, mode: 'insensitive' } },
      });
      if (!cat) {
        cat = await tx.subjectCatalog.create({
          data: {
            code: p.catalogCode,
            name: p.catalogName,
            description: p.catalogDescription,
            isShared: p.isShared,
            isActive: true,
          },
        });
        catalogCreated++;
        processedCatalogs.add(p.catalogCode);
      } else if (!processedCatalogs.has(p.catalogCode)) {
        catalogSkipped++;
        processedCatalogs.add(p.catalogCode);
      }

      if (p.gradeLevelId) {
        const existingSub = await tx.subject.findFirst({
          where: {
            gradeLevelId: p.gradeLevelId,
            schoolId: null,
            OR: [
              { catalogId: cat.id },
              { code: { equals: p.offeringCode, mode: 'insensitive' } },
            ],
          },
          select: { id: true },
        });
        if (!existingSub) {
          await tx.subject.create({
            data: {
              gradeLevelId: p.gradeLevelId,
              schoolId: null,
              catalogId: cat.id,
              code: p.offeringCode,
              name: p.offeringName,
              description: p.catalogDescription,
              curriculumVersion: p.curriculumVersion,
              isActive: p.isActive,
            },
          });
          offeringsCreated++;
        } else {
          offeringsSkipped++;
        }
      }
    }
  });

  await logAudit({
    schoolId: null,
    userId: actor.id,
    action: 'SUBJECT_CATALOG_BULK_IMPORTED',
    entityType: 'SubjectCatalog',
    metadata: { format: payload.format, catalogCreated, catalogSkipped, offeringsCreated, offeringsSkipped },
    ipAddress,
  });

  return {
    valid: true,
    totalRows: rawRows.length,
    catalogCreated,
    catalogSkipped,
    offeringsCreated,
    offeringsSkipped,
  };
}

async function applyPreset(payload, actor, ipAddress) {
  const boards = await prisma.board.findMany({
    where: {
      isActive: true,
      ...(payload.boardCodes?.length
        ? { code: { in: payload.boardCodes.map((c) => c.toUpperCase()) } }
        : {}),
    },
    include: { grades: true },
  });

  if (boards.length === 0) {
    throw new AppError(404, 'No matching active boards found');
  }

  const gradeFilter = payload.gradeNumbers?.length ? new Set(payload.gradeNumbers) : new Set([9, 10, 11, 12]);
  const rows = [];
  for (const board of boards) {
    for (const grade of board.grades) {
      if (!gradeFilter.has(grade.gradeNumber)) continue;
      for (const item of CANONICAL_PRESET_CATALOG) {
        if (!item.grades.includes(grade.gradeNumber)) continue;
        rows.push({
          catalogCode: item.code,
          catalogName: item.name,
          isShared: 'true',
          boardCode: board.code,
          gradeNumber: grade.gradeNumber,
          offeringCode: `${item.code}-${grade.gradeNumber}`,
          offeringName: item.name,
          curriculumVersion: '1.0',
          isActive: 'true',
        });
      }
    }
  }

  return bulkImportCatalog(
    { format: 'json', rows, previewOnly: Boolean(payload.previewOnly) },
    actor,
    ipAddress
  );
}

async function generateBulkTemplate(format = 'csv') {
  if (format === 'xlsx') {
    const buffer = await buildXlsxBuffer('subject_catalog_template', BULK_TEMPLATE_HEADERS, []);
    return {
      filename: 'subject_catalog_template.xlsx',
      contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      buffer,
    };
  }
  return {
    filename: 'subject_catalog_template.csv',
    contentType: 'text/csv; charset=utf-8',
    buffer: Buffer.from(serializeCsv(BULK_TEMPLATE_HEADERS, []), 'utf8'),
  };
}

async function listSchoolSubjects(schoolId, query, actor) {
  if (!schoolId) throw new AppError(400, 'schoolId is required');
  const school = await prisma.school.findUnique({ where: { id: schoolId }, select: { id: true, boardId: true } });
  if (!school) throw new AppError(404, 'School not found');

  let gradeLevelIdFilter = query.gradeLevelId;
  if (actor.role === 'student' && actor.studentProfile?.sectionId) {
    const sec = await prisma.section.findUnique({
      where: { id: actor.studentProfile.sectionId },
      select: { classRoom: { select: { gradeLevelId: true } } },
    });
    gradeLevelIdFilter = sec?.classRoom?.gradeLevelId || '__none__';
  }

  const [subjects, configs] = await Promise.all([
    prisma.subject.findMany({
      where: {
        gradeLevel: { boardId: school.boardId },
        ...(gradeLevelIdFilter ? { gradeLevelId: gradeLevelIdFilter } : {}),
        isArchived: false,
        OR: [{ schoolId }, { schoolId: null }],
      },
      include: {
        gradeLevel: { select: { id: true, gradeNumber: true, name: true, boardId: true } },
        catalog: { select: { id: true, code: true, name: true, isActive: true, isShared: true } },
        _count: { select: { chapters: true } },
      },
      orderBy: [{ gradeLevel: { gradeNumber: 'asc' } }, { name: 'asc' }],
    }),
    prisma.schoolSubjectConfig.findMany({
      where: { schoolId },
      select: { subjectId: true, isActive: true, assignedAt: true },
    }),
  ]);

  const configMap = new Map(configs.map((c) => [c.subjectId, c.isActive]));
  const configDateMap = new Map(configs.map((c) => [c.subjectId, c.assignedAt]));
  const includeInactive =
    query.includeInactive === 'true' && isAdminRole(actor.role);

  const enriched = subjects.map((s) => {
    const effectiveIsActive = computeEffectiveActive(s, configMap);
    return {
      ...s,
      schoolConfig: configMap.has(s.id)
        ? { isActive: configMap.get(s.id), assignedAt: configDateMap.get(s.id) }
        : null,
      effectiveIsActive,
    };
  });

  return includeInactive ? enriched : enriched.filter((s) => s.effectiveIsActive);
}

async function configureSchoolSubject(schoolId, subjectId, isActive, actor, ipAddress) {
  if (!schoolId) throw new AppError(400, 'schoolId is required');
  const school = await prisma.school.findUnique({ where: { id: schoolId }, select: { id: true, boardId: true } });
  if (!school) throw new AppError(404, 'School not found');

  const subject = await prisma.subject.findUnique({
    where: { id: subjectId },
    include: { gradeLevel: { select: { boardId: true } } },
  });
  if (!subject) throw new AppError(404, 'Subject not found');
  if (subject.schoolId && subject.schoolId !== schoolId) {
    throw new AppError(404, 'Subject not found');
  }
  if (subject.gradeLevel.boardId !== school.boardId) {
    throw new AppError(403, 'Cannot configure a subject from another education board');
  }

  const config = await prisma.schoolSubjectConfig.upsert({
    where: { schoolId_subjectId: { schoolId, subjectId } },
    update: { isActive },
    create: { schoolId, subjectId, isActive },
  });

  await logAudit({
    schoolId,
    userId: actor.id,
    action: 'SCHOOL_SUBJECT_CONFIGURED',
    entityType: 'SchoolSubjectConfig',
    entityId: config.id,
    metadata: { subjectId, isActive },
    ipAddress,
  });

  return config;
}

async function bulkConfigureSchoolSubjects(schoolId, configs, actor, ipAddress) {
  if (!schoolId) throw new AppError(400, 'schoolId is required');
  const school = await prisma.school.findUnique({ where: { id: schoolId }, select: { id: true, boardId: true } });
  if (!school) throw new AppError(404, 'School not found');

  const subjectIds = configs.map((c) => c.subjectId);
  const subjects = await prisma.subject.findMany({
    where: { id: { in: subjectIds } },
    include: { gradeLevel: { select: { boardId: true } } },
  });
  if (subjects.length !== subjectIds.length) {
    throw new AppError(404, 'One or more subjects were not found');
  }
  for (const s of subjects) {
    if (s.schoolId && s.schoolId !== schoolId) {
      throw new AppError(404, 'One or more subjects belong to another school');
    }
    if (s.gradeLevel.boardId !== school.boardId) {
      throw new AppError(403, 'Cannot configure subjects from another education board');
    }
  }

  const results = await prisma.$transaction(
    configs.map((c) =>
      prisma.schoolSubjectConfig.upsert({
        where: { schoolId_subjectId: { schoolId, subjectId: c.subjectId } },
        update: { isActive: c.isActive },
        create: { schoolId, subjectId: c.subjectId, isActive: c.isActive },
      })
    )
  );

  await logAudit({
    schoolId,
    userId: actor.id,
    action: 'SCHOOL_SUBJECTS_BULK_CONFIGURED',
    entityType: 'SchoolSubjectConfig',
    metadata: { count: results.length },
    ipAddress,
  });

  return results;
}

module.exports = {
  CANONICAL_PRESET_CATALOG,
  computeEffectiveActive,
  listCatalog,
  getCatalogById,
  createCatalog,
  updateCatalog,
  mapOfferings,
  bulkImportCatalog,
  applyPreset,
  generateBulkTemplate,
  listSchoolSubjects,
  configureSchoolSubject,
  bulkConfigureSchoolSubjects,
};
