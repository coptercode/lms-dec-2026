const express = require('express');
const controller = require('./lessonPlans.controller');
const validate = require('../../middleware/validate');
const { authenticate, authorize } = require('../../middleware/auth');
const { createLessonPlanSchema, updateLessonPlanSchema } = require('./lessonPlans.schema');

const router = express.Router();
router.use(authenticate);

const staffRoles = authorize('super_admin', 'teacher');

router.get('/', staffRoles, controller.listLessonPlans);
router.get('/:id', staffRoles, controller.getLessonPlanById);
router.post('/', staffRoles, validate(createLessonPlanSchema), controller.createLessonPlan);
router.patch('/:id', staffRoles, validate(updateLessonPlanSchema), controller.updateLessonPlan);
router.delete('/:id', staffRoles, controller.deleteLessonPlan);

module.exports = router;
