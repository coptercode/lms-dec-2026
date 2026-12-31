const { asyncHandler } = require('../../utils/errors');
const { resolveSchoolId } = require('../../middleware/auth');
const service = require('./attempts.service');

const listAttempts = asyncHandler(async (req, res) => {
  const schoolId = resolveSchoolId(req);
  const data = await service.listAttempts(schoolId, req.query, req.user);
  res.json({ success: true, data });
});

const startAttempt = asyncHandler(async (req, res) => {
  const schoolId = resolveSchoolId(req);
  const data = await service.startAttempt(schoolId, req.body.assessmentId, req.user);
  res.status(201).json({ success: true, data });
});

const getAttempt = asyncHandler(async (req, res) => {
  const schoolId = resolveSchoolId(req);
  const data = await service.getAttempt(req.params.id, schoolId, req.user);
  res.json({ success: true, data });
});

const autosaveAttempt = asyncHandler(async (req, res) => {
  const schoolId = resolveSchoolId(req);
  const data = await service.autosaveAttempt(req.params.id, schoolId, req.body.responses, req.user);
  res.json({ success: true, data });
});

const autoSubmitAttempt = asyncHandler(async (req, res) => {
  const schoolId = resolveSchoolId(req);
  const data = await service.autoSubmitAttempt(req.params.id, schoolId, req.user, req.ip);
  res.json({ success: true, data });
});

const submitAttempt = asyncHandler(async (req, res) => {
  const schoolId = resolveSchoolId(req);
  const data = await service.submitAttempt(
    req.params.id,
    schoolId,
    req.body.responses,
    req.user,
    req.ip,
    req.body.submitIdempotencyKey || null
  );
  res.json({ success: true, data });
});

const listAttemptScores = asyncHandler(async (req, res) => {
  const schoolId = resolveSchoolId(req);
  const data = await service.listAttemptScores(req.params.id, schoolId, req.user);
  res.json({ success: true, data });
});

const gradeAttempt = asyncHandler(async (req, res) => {
  const schoolId = resolveSchoolId(req);
  const data = await service.gradeAttempt(req.params.id, schoolId, req.body.grades, req.user, req.ip);
  res.json({ success: true, data });
});

module.exports = {
  listAttempts,
  startAttempt,
  getAttempt,
  listAttemptScores,
  autosaveAttempt,
  autoSubmitAttempt,
  submitAttempt,
  gradeAttempt,
};
