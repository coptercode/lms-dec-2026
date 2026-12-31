const { asyncHandler } = require('../../utils/errors');
const { resolveSchoolId } = require('../../middleware/auth');
const service = require('./scheduling.service');

const listTimetable = asyncHandler(async (req, res) => {
  const data = await service.listTimetable(resolveSchoolId(req), req.query, req.user);
  res.json({ success: true, data });
});

const createTimetableSlot = asyncHandler(async (req, res) => {
  const data = await service.createTimetableSlot(resolveSchoolId(req), req.body, req.user, req.ip);
  res.status(201).json({ success: true, data });
});

const updateTimetableSlot = asyncHandler(async (req, res) => {
  const data = await service.updateTimetableSlot(req.params.id, resolveSchoolId(req), req.body, req.user, req.ip);
  res.json({ success: true, data });
});

const deleteTimetableSlot = asyncHandler(async (req, res) => {
  await service.deleteTimetableSlot(req.params.id, resolveSchoolId(req), req.user, req.ip);
  res.json({ success: true, message: 'Timetable slot deleted' });
});

const listHolidays = asyncHandler(async (req, res) => {
  const data = await service.listHolidays(resolveSchoolId(req), req.query);
  res.json({ success: true, data });
});

const createHoliday = asyncHandler(async (req, res) => {
  const data = await service.createHoliday(resolveSchoolId(req), req.body, req.user, req.ip);
  res.status(201).json({ success: true, data });
});

const updateHoliday = asyncHandler(async (req, res) => {
  const data = await service.updateHoliday(req.params.id, resolveSchoolId(req), req.body, req.user, req.ip);
  res.json({ success: true, data });
});

const deleteHoliday = asyncHandler(async (req, res) => {
  await service.deleteHoliday(req.params.id, resolveSchoolId(req), req.user, req.ip);
  res.json({ success: true, message: 'Holiday deleted' });
});

const getUnifiedCalendar = asyncHandler(async (req, res) => {
  const data = await service.getUnifiedCalendar(resolveSchoolId(req), req.query, req.user);
  res.json({ success: true, data });
});

const listCalendarEvents = asyncHandler(async (req, res) => {
  const data = await service.listCalendarEvents(resolveSchoolId(req), req.query, req.user);
  res.json({ success: true, data });
});

const createCalendarEvent = asyncHandler(async (req, res) => {
  const data = await service.createCalendarEvent(resolveSchoolId(req), req.body, req.user, req.ip);
  res.status(201).json({ success: true, data });
});

const updateCalendarEvent = asyncHandler(async (req, res) => {
  const data = await service.updateCalendarEvent(req.params.id, resolveSchoolId(req), req.body, req.user, req.ip);
  res.json({ success: true, data });
});

const deleteCalendarEvent = asyncHandler(async (req, res) => {
  await service.deleteCalendarEvent(req.params.id, resolveSchoolId(req), req.user, req.ip);
  res.json({ success: true, message: 'Calendar event deleted' });
});

module.exports = {
  listTimetable,
  createTimetableSlot,
  updateTimetableSlot,
  deleteTimetableSlot,
  listHolidays,
  createHoliday,
  updateHoliday,
  deleteHoliday,
  getUnifiedCalendar,
  listCalendarEvents,
  createCalendarEvent,
  updateCalendarEvent,
  deleteCalendarEvent,
};
