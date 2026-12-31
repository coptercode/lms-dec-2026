const express = require('express');
const controller = require('./scheduling.controller');
const validate = require('../../middleware/validate');
const { authenticate, authorize } = require('../../middleware/auth');
const {
  createTimetableSlotSchema,
  updateTimetableSlotSchema,
  createHolidaySchema,
  updateHolidaySchema,
  createCalendarEventSchema,
  updateCalendarEventSchema,
} = require('./scheduling.schema');

const router = express.Router();
router.use(authenticate);

const adminRoles = authorize('super_admin');

router.get('/timetable', controller.listTimetable);
router.post('/timetable', adminRoles, validate(createTimetableSlotSchema), controller.createTimetableSlot);
router.patch('/timetable/:id', adminRoles, validate(updateTimetableSlotSchema), controller.updateTimetableSlot);
router.delete('/timetable/:id', adminRoles, controller.deleteTimetableSlot);

router.get('/holidays', controller.listHolidays);
router.post('/holidays', adminRoles, validate(createHolidaySchema), controller.createHoliday);
router.patch('/holidays/:id', adminRoles, validate(updateHolidaySchema), controller.updateHoliday);
router.delete('/holidays/:id', adminRoles, controller.deleteHoliday);

router.get('/calendar', controller.getUnifiedCalendar);
router.get('/calendar-events', controller.listCalendarEvents);
router.post('/calendar-events', adminRoles, validate(createCalendarEventSchema), controller.createCalendarEvent);
router.patch('/calendar-events/:id', adminRoles, validate(updateCalendarEventSchema), controller.updateCalendarEvent);
router.delete('/calendar-events/:id', adminRoles, controller.deleteCalendarEvent);

module.exports = router;
