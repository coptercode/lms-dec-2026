const express = require('express');
const controller = require('./notifications.controller');
const validate = require('../../middleware/validate');
const { authenticate, authorize } = require('../../middleware/auth');
const { updatePreferencesSchema } = require('./notifications.schema');

const notificationsRouter = express.Router();
notificationsRouter.use(authenticate);

notificationsRouter.get('/', controller.listNotifications);
notificationsRouter.get('/preferences', controller.getPreferences);
notificationsRouter.put('/preferences', validate(updatePreferencesSchema), controller.updatePreferences);
notificationsRouter.post('/read-all', controller.markAllNotificationsRead);
notificationsRouter.get('/:id/deliveries', controller.listNotificationDeliveries);
notificationsRouter.patch('/:id/read', controller.markNotificationRead);

const auditLogsRouter = express.Router();
auditLogsRouter.use(authenticate, authorize('super_admin'));
auditLogsRouter.get('/', controller.listAuditLogs);

module.exports = { notificationsRouter, auditLogsRouter };
