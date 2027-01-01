const { asyncHandler } = require('../../utils/errors');
const { resolveSchoolId } = require('../../middleware/auth');
const service = require('./communication.service');

const listAnnouncements = asyncHandler(async (req, res) => {
  const data = await service.listAnnouncements(resolveSchoolId(req), req.query, req.user);
  res.json({ success: true, data });
});

const createAnnouncement = asyncHandler(async (req, res) => {
  const data = await service.createAnnouncement(resolveSchoolId(req), req.body, req.user, req.ip);
  res.status(201).json({ success: true, data });
});

const deleteAnnouncement = asyncHandler(async (req, res) => {
  await service.deleteAnnouncement(req.params.id, resolveSchoolId(req), req.user);
  res.json({ success: true, message: 'Announcement deleted' });
});

const listInbox = asyncHandler(async (req, res) => {
  const data = await service.listMessages(resolveSchoolId(req), req.user.id, 'inbox', req.query);
  res.json({ success: true, data });
});

const listSent = asyncHandler(async (req, res) => {
  const data = await service.listMessages(resolveSchoolId(req), req.user.id, 'sent', req.query);
  res.json({ success: true, data });
});

const sendDirectMessage = asyncHandler(async (req, res) => {
  const data = await service.sendDirectMessage(resolveSchoolId(req), req.body, req.user);
  res.status(201).json({ success: true, data });
});

const markMessageRead = asyncHandler(async (req, res) => {
  const data = await service.markMessageRead(req.params.id, resolveSchoolId(req), req.user.id);
  res.json({ success: true, data });
});

const getLiveClassProviderStatus = asyncHandler(async (req, res) => {
  res.json({ success: true, data: service.getLiveClassProviderStatus() });
});

const listLiveClasses = asyncHandler(async (req, res) => {
  const data = await service.listLiveClasses(resolveSchoolId(req), req.query, req.user);
  res.json({ success: true, data });
});

const createLiveClass = asyncHandler(async (req, res) => {
  const data = await service.createLiveClass(resolveSchoolId(req), req.body, req.user);
  res.status(201).json({ success: true, data });
});

const updateLiveClass = asyncHandler(async (req, res) => {
  const data = await service.updateLiveClass(req.params.id, resolveSchoolId(req), req.body, req.user, req.ip);
  res.json({ success: true, data });
});

const deleteLiveClass = asyncHandler(async (req, res) => {
  await service.deleteLiveClass(req.params.id, resolveSchoolId(req), req.user, req.ip);
  res.json({ success: true, message: 'Live class deleted' });
});

const listLiveClassAttendance = asyncHandler(async (req, res) => {
  const data = await service.listLiveClassAttendance(req.params.id, resolveSchoolId(req), req.query, req.user);
  res.json({ success: true, data });
});

const markLiveClassAttendance = asyncHandler(async (req, res) => {
  const data = await service.markLiveClassAttendance(req.params.id, resolveSchoolId(req), req.body, req.user, req.ip);
  res.json({ success: true, data });
});

const startLiveClass = asyncHandler(async (req, res) => {
  const data = await service.startLiveClass(req.params.id, resolveSchoolId(req), req.user, req.ip);
  res.json({ success: true, data });
});

const endLiveClass = asyncHandler(async (req, res) => {
  const data = await service.endLiveClass(req.params.id, resolveSchoolId(req), req.user, req.ip);
  res.json({ success: true, data });
});

const setLiveClassLock = asyncHandler(async (req, res) => {
  const data = await service.setLiveClassLock(req.params.id, resolveSchoolId(req), req.body.isLocked, req.user, req.ip);
  res.json({ success: true, data });
});

const joinLiveClassParticipant = asyncHandler(async (req, res) => {
  const data = await service.joinLiveClassParticipant(req.params.id, resolveSchoolId(req), req.user);
  res.json({ success: true, data });
});

const leaveLiveClassParticipant = asyncHandler(async (req, res) => {
  const data = await service.leaveLiveClassParticipant(req.params.id, resolveSchoolId(req), req.user);
  res.json({ success: true, data });
});

const listLiveClassParticipants = asyncHandler(async (req, res) => {
  const data = await service.listLiveClassParticipants(req.params.id, resolveSchoolId(req), req.user);
  res.json({ success: true, data });
});

const updateLiveClassParticipant = asyncHandler(async (req, res) => {
  const data = await service.updateLiveClassParticipant(req.params.id, req.params.userId, resolveSchoolId(req), req.body, req.user);
  res.json({ success: true, data });
});

const startLiveClassRecording = asyncHandler(async (req, res) => {
  const data = await service.startLiveClassRecording(req.params.id, resolveSchoolId(req), req.body, req.user, req.ip);
  res.status(201).json({ success: true, data });
});

const stopLiveClassRecording = asyncHandler(async (req, res) => {
  const data = await service.stopLiveClassRecording(req.params.id, req.params.recordingId, resolveSchoolId(req), req.body, req.user, req.ip);
  res.json({ success: true, data });
});

const listLiveClassRecordings = asyncHandler(async (req, res) => {
  const data = await service.listLiveClassRecordings(req.params.id, resolveSchoolId(req), req.user);
  res.json({ success: true, data });
});

module.exports = {
  listAnnouncements,
  createAnnouncement,
  deleteAnnouncement,
  listInbox,
  listSent,
  sendDirectMessage,
  markMessageRead,
  getLiveClassProviderStatus,
  listLiveClasses,
  createLiveClass,
  updateLiveClass,
  deleteLiveClass,
  listLiveClassAttendance,
  markLiveClassAttendance,
  startLiveClass,
  endLiveClass,
  setLiveClassLock,
  joinLiveClassParticipant,
  leaveLiveClassParticipant,
  listLiveClassParticipants,
  updateLiveClassParticipant,
  startLiveClassRecording,
  stopLiveClassRecording,
  listLiveClassRecordings,
};
