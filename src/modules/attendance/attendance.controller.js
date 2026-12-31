const { asyncHandler } = require('../../utils/errors');
const { resolveSchoolId } = require('../../middleware/auth');
const service = require('./attendance.service');

const listStudentAttendance = asyncHandler(async (req, res) => {
  const data = await service.listStudentAttendance(resolveSchoolId(req), req.query, req.user);
  res.json({ success: true, data });
});

const markStudentAttendance = asyncHandler(async (req, res) => {
  const data = await service.markStudentAttendance(resolveSchoolId(req), req.body, req.user, req.ip);
  res.status(201).json({ success: true, data });
});

const getStudentAttendanceSummary = asyncHandler(async (req, res) => {
  const data = await service.getStudentAttendanceSummary(resolveSchoolId(req), req.query, req.user);
  res.json({ success: true, data });
});

const listTeacherAttendance = asyncHandler(async (req, res) => {
  const data = await service.listTeacherAttendance(resolveSchoolId(req), req.query, req.user);
  res.json({ success: true, data });
});

const markTeacherAttendance = asyncHandler(async (req, res) => {
  const data = await service.markTeacherAttendance(resolveSchoolId(req), req.body, req.user, req.ip);
  res.status(201).json({ success: true, data });
});

module.exports = {
  listStudentAttendance,
  markStudentAttendance,
  getStudentAttendanceSummary,
  listTeacherAttendance,
  markTeacherAttendance,
};
