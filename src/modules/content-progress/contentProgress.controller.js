const { asyncHandler } = require('../../utils/errors');
const { resolveSchoolId } = require('../../middleware/auth');
const service = require('./contentProgress.service');

const upsertContentProgress = asyncHandler(async (req, res) => {
  const data = await service.upsertContentProgress(resolveSchoolId(req), req.body, req.user);
  res.json({ success: true, data });
});

const listContentProgress = asyncHandler(async (req, res) => {
  const data = await service.listContentProgress(resolveSchoolId(req), req.query, req.user);
  res.json({ success: true, data });
});

const getContentProgressSummary = asyncHandler(async (req, res) => {
  const data = await service.getContentProgressSummary(resolveSchoolId(req), req.query, req.user);
  res.json({ success: true, data });
});

module.exports = {
  upsertContentProgress,
  listContentProgress,
  getContentProgressSummary,
};
