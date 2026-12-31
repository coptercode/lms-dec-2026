const { asyncHandler } = require('../../utils/errors');
const { resolveSchoolId } = require('../../middleware/auth');
const service = require('./notifications.service');

const listNotifications = asyncHandler(async (req, res) => {
  const data = await service.listNotifications(req.user.id, req.query);
  res.json({ success: true, data });
});

const markNotificationRead = asyncHandler(async (req, res) => {
  const data = await service.markNotificationRead(req.params.id, req.user.id);
  res.json({ success: true, data });
});

const markAllNotificationsRead = asyncHandler(async (req, res) => {
  const data = await service.markAllNotificationsRead(req.user.id);
  res.json({ success: true, data });
});

const getPreferences = asyncHandler(async (req, res) => {
  const data = await service.getPreferences(req.user.id);
  res.json({ success: true, data });
});

const updatePreferences = asyncHandler(async (req, res) => {
  const data = await service.updatePreferences(req.user.id, req.body);
  res.json({ success: true, data });
});

const listNotificationDeliveries = asyncHandler(async (req, res) => {
  const data = await service.listNotificationDeliveries(req.params.id, req.user.id);
  res.json({ success: true, data });
});

const listAuditLogs = asyncHandler(async (req, res) => {
  const schoolId = req.user.role === 'super_admin' ? req.query.schoolId || null : resolveSchoolId(req);
  const data = await service.listAuditLogs(schoolId, req.query, req.user);
  res.json({ success: true, data });
});

module.exports = {
  listNotifications,
  markNotificationRead,
  markAllNotificationsRead,
  getPreferences,
  updatePreferences,
  listNotificationDeliveries,
  listAuditLogs,
};
