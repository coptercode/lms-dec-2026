const { asyncHandler } = require('../../utils/errors');
const { resolveSchoolId } = require('../../middleware/auth');
const academicsService = require('./academics.service');

const listAcademicYears = asyncHandler(async (req, res) => {
  const schoolId = resolveSchoolId(req);
  const data = await academicsService.listAcademicYears(schoolId);
  res.json({ success: true, data });
});

const createAcademicYear = asyncHandler(async (req, res) => {
  const schoolId = resolveSchoolId(req);
  const data = await academicsService.createAcademicYear(schoolId, req.body, req.user, req.ip);
  res.status(201).json({ success: true, data });
});

const updateAcademicYear = asyncHandler(async (req, res) => {
  const schoolId = resolveSchoolId(req);
  const data = await academicsService.updateAcademicYear(req.params.id, schoolId, req.body, req.user, req.ip);
  res.json({ success: true, data });
});

const listClassRooms = asyncHandler(async (req, res) => {
  const schoolId = resolveSchoolId(req);
  const data = await academicsService.listClassRooms(schoolId, req.query);
  res.json({ success: true, data });
});

const createClassRoom = asyncHandler(async (req, res) => {
  const schoolId = resolveSchoolId(req);
  const data = await academicsService.createClassRoom(schoolId, req.body, req.user, req.ip);
  res.status(201).json({ success: true, data });
});

const updateClassRoom = asyncHandler(async (req, res) => {
  const schoolId = resolveSchoolId(req);
  const data = await academicsService.updateClassRoom(req.params.id, schoolId, req.body, req.user, req.ip);
  res.json({ success: true, data });
});

const listSections = asyncHandler(async (req, res) => {
  const schoolId = resolveSchoolId(req);
  const data = await academicsService.listSections(schoolId, req.query);
  res.json({ success: true, data });
});

const createSection = asyncHandler(async (req, res) => {
  const schoolId = resolveSchoolId(req);
  const data = await academicsService.createSection(schoolId, req.body, req.user, req.ip);
  res.status(201).json({ success: true, data });
});

const updateSection = asyncHandler(async (req, res) => {
  const schoolId = resolveSchoolId(req);
  const data = await academicsService.updateSection(req.params.id, schoolId, req.body, req.user, req.ip);
  res.json({ success: true, data });
});

const previewRollover = asyncHandler(async (req, res) => {
  const schoolId = resolveSchoolId(req);
  const data = await academicsService.previewRollover(schoolId, req.body);
  res.json({ success: true, data });
});

const executeRollover = asyncHandler(async (req, res) => {
  const schoolId = resolveSchoolId(req);
  const data = await academicsService.executeRollover(schoolId, req.body, req.user, req.ip);
  res.json({ success: true, data });
});

const listEnrollmentHistory = asyncHandler(async (req, res) => {
  const schoolId = resolveSchoolId(req);
  const data = await academicsService.listEnrollmentHistory(schoolId, req.query, req.user);
  res.json({ success: true, data });
});

const listSubjectSelections = asyncHandler(async (req, res) => {
  const schoolId = resolveSchoolId(req);
  const data = await academicsService.listSubjectSelections(schoolId, req.query, req.user);
  res.json({ success: true, data });
});

const createSubjectSelection = asyncHandler(async (req, res) => {
  const schoolId = resolveSchoolId(req);
  const data = await academicsService.createSubjectSelection(schoolId, req.body, req.user, req.ip);
  res.status(201).json({ success: true, data });
});

const updateSubjectSelection = asyncHandler(async (req, res) => {
  const schoolId = resolveSchoolId(req);
  const data = await academicsService.updateSubjectSelection(req.params.id, schoolId, req.body, req.user, req.ip);
  res.json({ success: true, data });
});

module.exports = {
  listAcademicYears,
  createAcademicYear,
  updateAcademicYear,
  listClassRooms,
  createClassRoom,
  updateClassRoom,
  listSections,
  createSection,
  updateSection,
  previewRollover,
  executeRollover,
  listEnrollmentHistory,
  listSubjectSelections,
  createSubjectSelection,
  updateSubjectSelection,
};
