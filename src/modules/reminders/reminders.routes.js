const express = require('express');
const controller = require('./reminders.controller');
const validate = require('../../middleware/validate');
const { authenticate, authorize } = require('../../middleware/auth');
const { createReminderSchema, updateReminderSchema } = require('./reminders.schema');

const router = express.Router();
router.use(authenticate);

const adminRoles = authorize('super_admin');

router.get('/', controller.listReminders);
router.get('/due', adminRoles, controller.listDueReminders);
router.get('/:id', controller.getReminder);
router.post('/', validate(createReminderSchema), controller.createReminder);
router.patch('/:id', validate(updateReminderSchema), controller.updateReminder);
router.post('/:id/dismiss', controller.dismissReminder);
router.post('/:id/mark-sent', adminRoles, controller.markReminderSent);
router.delete('/:id', controller.deleteReminder);

module.exports = router;
