const express = require('express');
const controller = require('./analytics.controller');
const { authenticate, authorize } = require('../../middleware/auth');

const router = express.Router();
router.use(authenticate);

router.get('/school-overview', authorize('super_admin'), controller.getSchoolOverview);
router.get('/teacher-overview', authorize('teacher', 'super_admin'), controller.getTeacherOverview);
router.get('/student-dashboard', authorize('student'), controller.getStudentDashboard);
router.get('/parent-dashboard', authorize('parent'), controller.getParentDashboard);
router.get('/student-progress', controller.getStudentProgress);
router.get('/platform-overview', authorize('super_admin'), controller.getPlatformOverview);
router.get('/reports/faculty-activity', authorize('super_admin'), controller.getFacultyActivityReport);
router.get('/reports/assignment-performance', authorize('super_admin'), controller.getAssignmentPerformanceReport);
router.get('/reports/attendance', authorize('super_admin'), controller.getAttendanceReport);
router.get('/reports/curriculum', authorize('super_admin'), controller.getCurriculumReport);

module.exports = router;
