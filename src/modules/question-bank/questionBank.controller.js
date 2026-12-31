const { asyncHandler } = require('../../utils/errors');
const { resolveSchoolId } = require('../../middleware/auth');
const service = require('./questionBank.service');

const listBankItems = asyncHandler(async (req, res) => {
  const data = await service.listBankItems(resolveSchoolId(req), req.query, req.user);
  res.json({ success: true, data });
});

const getBankItem = asyncHandler(async (req, res) => {
  const data = await service.getBankItem(req.params.id, resolveSchoolId(req), req.user);
  res.json({ success: true, data });
});

const createBankItem = asyncHandler(async (req, res) => {
  const data = await service.createBankItem(resolveSchoolId(req), req.body, req.user, req.ip);
  res.status(201).json({ success: true, data });
});

const updateBankItem = asyncHandler(async (req, res) => {
  const data = await service.updateBankItem(req.params.id, resolveSchoolId(req), req.body, req.user, req.ip);
  res.json({ success: true, data });
});

const archiveBankItem = asyncHandler(async (req, res) => {
  const data = await service.setBankItemArchived(req.params.id, resolveSchoolId(req), true, req.user, req.ip);
  res.json({ success: true, data });
});

const restoreBankItem = asyncHandler(async (req, res) => {
  const data = await service.setBankItemArchived(req.params.id, resolveSchoolId(req), false, req.user, req.ip);
  res.json({ success: true, data });
});

const deleteBankItem = asyncHandler(async (req, res) => {
  await service.deleteBankItem(req.params.id, resolveSchoolId(req), req.user, req.ip);
  res.json({ success: true, message: 'Question bank item deleted' });
});

module.exports = {
  listBankItems,
  getBankItem,
  createBankItem,
  updateBankItem,
  archiveBankItem,
  restoreBankItem,
  deleteBankItem,
};
