const express = require('express');
const controller = require('./contentProgress.controller');
const validate = require('../../middleware/validate');
const { authenticate, authorize } = require('../../middleware/auth');
const { upsertContentProgressSchema } = require('./contentProgress.schema');

const router = express.Router();
router.use(authenticate);

router.put('/', authorize('student'), validate(upsertContentProgressSchema), controller.upsertContentProgress);
router.get('/', controller.listContentProgress);
router.get('/summary', controller.getContentProgressSummary);

module.exports = router;
