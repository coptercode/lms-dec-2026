const express = require('express');
const controller = require('./attendance.controller');
const validate = require('../../middleware/validate');
const { authenticate, authorize } = require('../../middleware/auth');
const { markStudentAttendanceSchema, markTeacherAttendanceSchema } = require('./attendance.schema');

const router = express.Router();
router.use(authenticate);

const staffRoles = authorize('super_admin', 'teacher');
const adminRoles = authorize('super_admin');

router.get('/students', controller.listStudentAttendance);
router.post('/students/bulk', staffRoles, validate(markStudentAttendanceSchema), controller.markStudentAttendance);
router.get('/students/summary', controller.getStudentAttendanceSummary);

router.get('/teachers', staffRoles, controller.listTeacherAttendance);
router.post('/teachers/bulk', adminRoles, validate(markTeacherAttendanceSchema), controller.markTeacherAttendance);

module.exports = router;
