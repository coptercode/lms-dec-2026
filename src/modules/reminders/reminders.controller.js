const { asyncHandler } = require('../../utils/errors');
const { resolveSchoolId } = require('../../middleware/auth');
const service = require('./reminders.service');

const listReminders = asyncHandler(async (req, res) => {
  const data = await service.listReminders(resolveSchoolId(req), req.query, req.user);
  res.json({ success: true, data });
});

const listDueReminders = asyncHandler(async (req, res) => {
  const data = await service.listDueReminders(resolveSchoolId(req));
  res.json({ success: true, data });
});

const getReminder = asyncHandler(async (req, res) => {
  const data = await service.getReminder(req.params.id, resolveSchoolId(req), req.user);
  res.json({ success: true, data });
});

const createReminder = asyncHandler(async (req, res) => {
  const data = await service.createReminder(resolveSchoolId(req), req.body, req.user, req.ip);
  res.status(201).json({ success: true, data });
});

const updateReminder = asyncHandler(async (req, res) => {
  const data = await service.updateReminder(req.params.id, resolveSchoolId(req), req.body, req.user);
  res.json({ success: true, data });
});

const dismissReminder = asyncHandler(async (req, res) => {
  const data = await service.dismissReminder(req.params.id, resolveSchoolId(req), req.user);
  res.json({ success: true, data });
});

const markReminderSent = asyncHandler(async (req, res) => {
  const data = await service.markReminderSent(req.params.id, resolveSchoolId(req), req.user, req.ip);
  res.json({ success: true, data });
});

const deleteReminder = asyncHandler(async (req, res) => {
  await service.deleteReminder(req.params.id, resolveSchoolId(req), req.user);
  res.json({ success: true, message: 'Reminder deleted' });
});

module.exports = {
  listReminders,
  listDueReminders,
  getReminder,
  createReminder,
  updateReminder,
  dismissReminder,
  markReminderSent,
  deleteReminder,
};
