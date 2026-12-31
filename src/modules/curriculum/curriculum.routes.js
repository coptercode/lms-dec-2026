const express = require('express');
const controller = require('./curriculum.controller');
const validate = require('../../middleware/validate');
const { authenticate, authorize } = require('../../middleware/auth');
const {
  createSubjectSchema,
  updateSubjectSchema,
  createChapterSchema,
  updateChapterSchema,
  createTopicSchema,
  updateTopicSchema,
  createCurriculumVersionSchema,
  createTeacherAssignmentSchema,
  importCurriculumSchema,
} = require('./curriculum.schema');

const router = express.Router();
router.use(authenticate);

const adminRoles = authorize('super_admin');

router.get('/subjects', controller.listSubjects);
router.post('/subjects', adminRoles, validate(createSubjectSchema), controller.createSubject);
router.post('/import', authorize('super_admin'), validate(importCurriculumSchema), controller.importCurriculum);
router.patch('/subjects/:id', adminRoles, validate(updateSubjectSchema), controller.updateSubject);
router.post('/subjects/:id/archive', adminRoles, controller.archiveSubject);
router.post('/subjects/:id/restore', adminRoles, controller.restoreSubject);

router.get('/subjects/:subjectId/chapters', controller.listChapters);
router.post('/chapters', adminRoles, validate(createChapterSchema), controller.createChapter);
router.patch('/chapters/:id', adminRoles, validate(updateChapterSchema), controller.updateChapter);
router.post('/chapters/:id/archive', adminRoles, controller.archiveChapter);
router.post('/chapters/:id/restore', adminRoles, controller.restoreChapter);

router.get('/chapters/:chapterId/topics', controller.listTopics);
router.post('/topics', adminRoles, validate(createTopicSchema), controller.createTopic);
router.patch('/topics/:id', adminRoles, validate(updateTopicSchema), controller.updateTopic);
router.post('/topics/:id/archive', adminRoles, controller.archiveTopic);
router.post('/topics/:id/restore', adminRoles, controller.restoreTopic);

router.get('/versions', controller.listCurriculumVersions);
router.post('/versions', adminRoles, validate(createCurriculumVersionSchema), controller.createCurriculumVersion);

router.get('/teacher-assignments', controller.listTeacherAssignments);
router.post('/teacher-assignments', adminRoles, validate(createTeacherAssignmentSchema), controller.createTeacherAssignment);
router.delete('/teacher-assignments/:id', adminRoles, controller.deleteTeacherAssignment);

module.exports = router;
