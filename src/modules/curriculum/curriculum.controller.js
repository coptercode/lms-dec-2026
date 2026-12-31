const { asyncHandler } = require('../../utils/errors');
const { resolveSchoolId } = require('../../middleware/auth');
const curriculumService = require('./curriculum.service');

const listSubjects = asyncHandler(async (req, res) => {
  const schoolId = req.user.role === 'super_admin' ? req.query.schoolId || null : resolveSchoolId(req);
  const data = await curriculumService.listSubjects(schoolId, req.query, req.user);
  res.json({ success: true, data });
});

const createSubject = asyncHandler(async (req, res) => {
  const schoolId = req.user.role === 'super_admin' && req.body.isGlobal ? null : resolveSchoolId(req);
  const data = await curriculumService.createSubject(schoolId, req.body, req.user, req.ip);
  res.status(201).json({ success: true, data });
});

const importCurriculum = asyncHandler(async (req, res) => {
  const data = await curriculumService.importCurriculum(req.body, req.user, req.ip);
  res.status(201).json({ success: true, data });
});

const updateSubject = asyncHandler(async (req, res) => {
  const schoolId = req.user.role === 'super_admin' ? req.query.schoolId || null : resolveSchoolId(req);
  const data = await curriculumService.updateSubject(req.params.id, schoolId, req.body, req.user, req.ip);
  res.json({ success: true, data });
});

const listChapters = asyncHandler(async (req, res) => {
  const schoolId = req.user.role === 'super_admin' ? null : resolveSchoolId(req);
  const data = await curriculumService.listChapters(req.params.subjectId, schoolId, req.user);
  res.json({ success: true, data });
});

const createChapter = asyncHandler(async (req, res) => {
  const schoolId = req.user.role === 'super_admin' ? null : resolveSchoolId(req);
  const data = await curriculumService.createChapter(schoolId, req.body, req.user, req.ip);
  res.status(201).json({ success: true, data });
});

const updateChapter = asyncHandler(async (req, res) => {
  const schoolId = req.user.role === 'super_admin' ? null : resolveSchoolId(req);
  const data = await curriculumService.updateChapter(req.params.id, schoolId, req.body, req.user, req.ip);
  res.json({ success: true, data });
});

const listTopics = asyncHandler(async (req, res) => {
  const schoolId = req.user.role === 'super_admin' ? null : resolveSchoolId(req);
  const data = await curriculumService.listTopics(req.params.chapterId, schoolId, req.user);
  res.json({ success: true, data });
});

const createTopic = asyncHandler(async (req, res) => {
  const schoolId = req.user.role === 'super_admin' ? null : resolveSchoolId(req);
  const data = await curriculumService.createTopic(schoolId, req.body, req.user, req.ip);
  res.status(201).json({ success: true, data });
});

const updateTopic = asyncHandler(async (req, res) => {
  const schoolId = req.user.role === 'super_admin' ? null : resolveSchoolId(req);
  const data = await curriculumService.updateTopic(req.params.id, schoolId, req.body, req.user, req.ip);
  res.json({ success: true, data });
});

const archiveSubject = asyncHandler(async (req, res) => {
  const schoolId = req.user.role === 'super_admin' ? req.query.schoolId || null : resolveSchoolId(req);
  const data = await curriculumService.setSubjectArchived(req.params.id, schoolId, true, req.user, req.ip);
  res.json({ success: true, data });
});

const restoreSubject = asyncHandler(async (req, res) => {
  const schoolId = req.user.role === 'super_admin' ? req.query.schoolId || null : resolveSchoolId(req);
  const data = await curriculumService.setSubjectArchived(req.params.id, schoolId, false, req.user, req.ip);
  res.json({ success: true, data });
});

const archiveChapter = asyncHandler(async (req, res) => {
  const schoolId = req.user.role === 'super_admin' ? null : resolveSchoolId(req);
  const data = await curriculumService.setChapterArchived(req.params.id, schoolId, true, req.user, req.ip);
  res.json({ success: true, data });
});

const restoreChapter = asyncHandler(async (req, res) => {
  const schoolId = req.user.role === 'super_admin' ? null : resolveSchoolId(req);
  const data = await curriculumService.setChapterArchived(req.params.id, schoolId, false, req.user, req.ip);
  res.json({ success: true, data });
});

const archiveTopic = asyncHandler(async (req, res) => {
  const schoolId = req.user.role === 'super_admin' ? null : resolveSchoolId(req);
  const data = await curriculumService.setTopicArchived(req.params.id, schoolId, true, req.user, req.ip);
  res.json({ success: true, data });
});

const restoreTopic = asyncHandler(async (req, res) => {
  const schoolId = req.user.role === 'super_admin' ? null : resolveSchoolId(req);
  const data = await curriculumService.setTopicArchived(req.params.id, schoolId, false, req.user, req.ip);
  res.json({ success: true, data });
});

const listCurriculumVersions = asyncHandler(async (req, res) => {
  const schoolId = req.user.role === 'super_admin' ? req.query.schoolId || null : resolveSchoolId(req);
  const data = await curriculumService.listCurriculumVersions(schoolId, req.query, req.user);
  res.json({ success: true, data });
});

const createCurriculumVersion = asyncHandler(async (req, res) => {
  const schoolId = req.user.role === 'super_admin' && req.body.isGlobal ? null : resolveSchoolId(req);
  const data = await curriculumService.createCurriculumVersion(schoolId, req.body, req.user, req.ip);
  res.status(201).json({ success: true, data });
});

const listTeacherAssignments = asyncHandler(async (req, res) => {
  const schoolId = resolveSchoolId(req);
  const data = await curriculumService.listTeacherAssignments(schoolId, req.query, req.user);
  res.json({ success: true, data });
});

const createTeacherAssignment = asyncHandler(async (req, res) => {
  const schoolId = resolveSchoolId(req);
  const data = await curriculumService.createTeacherAssignment(schoolId, req.body, req.user, req.ip);
  res.status(201).json({ success: true, data });
});

const deleteTeacherAssignment = asyncHandler(async (req, res) => {
  const schoolId = resolveSchoolId(req);
  await curriculumService.deleteTeacherAssignment(req.params.id, schoolId, req.user, req.ip);
  res.json({ success: true, message: 'Teacher assignment removed' });
});

module.exports = {
  listSubjects,
  createSubject,
  importCurriculum,
  updateSubject,
  archiveSubject,
  restoreSubject,
  listChapters,
  createChapter,
  updateChapter,
  archiveChapter,
  restoreChapter,
  listTopics,
  createTopic,
  updateTopic,
  archiveTopic,
  restoreTopic,
  listCurriculumVersions,
  createCurriculumVersion,
  listTeacherAssignments,
  createTeacherAssignment,
  deleteTeacherAssignment,
};
