const express = require('express');
const controller = require('./aiTutor.controller');
const validate = require('../../middleware/validate');
const { authenticate, authorize } = require('../../middleware/auth');
const { aiTutorLimiter } = require('../../middleware/rateLimit');
const { createSessionSchema, sendMessageSchema, updateAiLimitsSchema } = require('./aiTutor.schema');

const router = express.Router();
router.use(authenticate);

router.get('/status', controller.getStatus);
router.get('/sessions', authorize('student', 'super_admin'), controller.listSessions);
router.post('/sessions', authorize('student'), validate(createSessionSchema), controller.createSession);
router.get('/sessions/:id', authorize('student', 'super_admin'), controller.getSessionById);
router.delete('/sessions/:id', authorize('student', 'super_admin'), controller.deleteSession);
router.get('/sessions/:id/messages', authorize('student', 'super_admin'), controller.listMessages);
router.post('/sessions/:id/messages', authorize('student'), aiTutorLimiter, validate(sendMessageSchema), controller.sendMessage);
router.get('/usage', authorize('super_admin'), controller.getUsage);
router.get('/usage/breakdown', authorize('super_admin'), controller.getUsageBreakdown);
router.patch('/limits', authorize('super_admin'), validate(updateAiLimitsSchema), controller.updateLimits);

module.exports = router;
