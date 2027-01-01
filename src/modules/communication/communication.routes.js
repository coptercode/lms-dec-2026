const express = require('express');
const controller = require('./communication.controller');
const validate = require('../../middleware/validate');
const { authenticate, authorize } = require('../../middleware/auth');
const {
  createAnnouncementSchema,
  sendDirectMessageSchema,
  createLiveClassSchema,
  updateLiveClassSchema,
  markLiveClassAttendanceSchema,
  lockLiveClassSchema,
  updateParticipantSchema,
  startRecordingSchema,
  stopRecordingSchema,
} = require('./communication.schema');

const router = express.Router();
router.use(authenticate);

const staffRoles = authorize('super_admin', 'teacher');

router.get('/announcements', controller.listAnnouncements);
router.post('/announcements', staffRoles, validate(createAnnouncementSchema), controller.createAnnouncement);
router.delete('/announcements/:id', staffRoles, controller.deleteAnnouncement);

router.get('/messages/inbox', controller.listInbox);
router.get('/messages/sent', controller.listSent);
router.post('/messages', validate(sendDirectMessageSchema), controller.sendDirectMessage);
router.patch('/messages/:id/read', controller.markMessageRead);

router.get('/live-classes/provider-status', controller.getLiveClassProviderStatus);
router.get('/live-classes', controller.listLiveClasses);
router.post('/live-classes', staffRoles, validate(createLiveClassSchema), controller.createLiveClass);
router.patch('/live-classes/:id', staffRoles, validate(updateLiveClassSchema), controller.updateLiveClass);
router.delete('/live-classes/:id', staffRoles, controller.deleteLiveClass);

router.get('/live-classes/:id/attendance', controller.listLiveClassAttendance);
router.post('/live-classes/:id/attendance/bulk', staffRoles, validate(markLiveClassAttendanceSchema), controller.markLiveClassAttendance);

router.post('/live-classes/:id/start', staffRoles, controller.startLiveClass);
router.post('/live-classes/:id/end', staffRoles, controller.endLiveClass);
router.patch('/live-classes/:id/lock', staffRoles, validate(lockLiveClassSchema), controller.setLiveClassLock);

router.post('/live-classes/:id/participants/join', controller.joinLiveClassParticipant);
router.post('/live-classes/:id/participants/leave', controller.leaveLiveClassParticipant);
router.get('/live-classes/:id/participants', controller.listLiveClassParticipants);
router.patch('/live-classes/:id/participants/:userId', staffRoles, validate(updateParticipantSchema), controller.updateLiveClassParticipant);

router.get('/live-classes/:id/recordings', controller.listLiveClassRecordings);
router.post('/live-classes/:id/recordings/start', staffRoles, validate(startRecordingSchema), controller.startLiveClassRecording);
router.post('/live-classes/:id/recordings/:recordingId/stop', staffRoles, validate(stopRecordingSchema), controller.stopLiveClassRecording);

module.exports = router;
