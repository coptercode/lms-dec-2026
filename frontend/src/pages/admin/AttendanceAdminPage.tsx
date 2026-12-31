import { useCallback, useEffect, useState } from 'react';
import { Plus, RefreshCw, Trash2 } from 'lucide-react';
import { DataTable, type DataColumn } from '../../components/ui/DataTable';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { useToast } from '../../components/ui/toastContext';
import { platformService, type SchoolRecord } from '../../services/platformService';
import {
  adminService,
  type AcademicYearItem,
  type AttendanceRecordItem,
  type CalendarEventRecord,
  type HolidayRecord,
  type SectionItem,
  type SubjectItem,
  type TimetableSlotRecord,
} from '../../services/adminService';
import { sa3Service } from '../../services/sa3Service';
import { extractApiError } from '../../services/subjectCatalogService';
import type { UserProfile } from '../../types/auth';

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function AttendanceAdminPage() {
  const { showToast } = useToast();
  const [tab, setTab] = useState<'students' | 'faculty' | 'timetable' | 'calendar'>('students');
  const [schools, setSchools] = useState<SchoolRecord[]>([]);
  const [schoolId, setSchoolId] = useState('');
  const [stuAtt, setStuAtt] = useState<AttendanceRecordItem[]>([]);
  const [facAtt, setFacAtt] = useState<AttendanceRecordItem[]>([]);
  const [slots, setSlots] = useState<TimetableSlotRecord[]>([]);
  const [holidays, setHolidays] = useState<HolidayRecord[]>([]);
  const [events, setEvents] = useState<CalendarEventRecord[]>([]);
  const [years, setYears] = useState<AcademicYearItem[]>([]);
  const [sections, setSections] = useState<SectionItem[]>([]);
  const [subjects, setSubjects] = useState<SubjectItem[]>([]);
  const [faculty, setFaculty] = useState<UserProfile[]>([]);
  const [loading, setLoading] = useState(false);

  // Forms
  const [ttSecId, setTtSecId] = useState('');
  const [ttSubId, setTtSubId] = useState('');
  const [ttFacId, setTtFacId] = useState('');
  const [ttDay, setTtDay] = useState(1);
  const [ttStart, setTtStart] = useState('09:00');
  const [ttEnd, setTtEnd] = useState('09:45');
  const [ttRoom, setTtRoom] = useState('');

  const [holYearId, setHolYearId] = useState('');
  const [holTitle, setHolTitle] = useState('');
  const [holDate, setHolDate] = useState('');

  const [evYearId, setEvYearId] = useState('');
  const [evTitle, setEvTitle] = useState('');
  const [evType, setEvType] = useState('event');
  const [evStart, setEvStart] = useState('');
  const [evEnd, setEvEnd] = useState('');

  useEffect(() => {
    void platformService
      .listSchools({ page: 1, limit: 100 })
      .then((res) => {
        setSchools(res.items);
        if (res.items.length > 0 && !schoolId) setSchoolId(res.items[0].id);
      })
      .catch(() => {});
  }, [schoolId]);

  const loadAll = useCallback(async () => {
    if (!schoolId) return;
    setLoading(true);
    try {
      const [sa, fa, tt, hol, ev, yr, sec, sub, fac] = await Promise.all([
        adminService.listStudentAttendance({ schoolId, page: 1, limit: 50 }),
        adminService.listTeacherAttendance({ schoolId, page: 1, limit: 50 }),
        adminService.listTimetable(schoolId),
        adminService.listHolidays(schoolId),
        adminService.listCalendarEvents(schoolId),
        adminService.listYears(schoolId),
        adminService.listSections(schoolId),
        adminService.listSubjects({ schoolId }),
        sa3Service.listUsers({ schoolId, role: 'teacher', limit: 100 }),
      ]);
      setStuAtt(sa.items);
      setFacAtt(fa.items);
      setSlots(tt);
      setHolidays(hol);
      setEvents(ev);
      setYears(yr);
      setSections(sec);
      setSubjects(sub);
      setFaculty(fac.items);
    } catch (err) {
      showToast('error', extractApiError(err, 'Failed to load attendance & scheduling.'));
    } finally {
      setLoading(false);
    }
  }, [schoolId, showToast]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const attCols: Array<DataColumn<AttendanceRecordItem>> = [
    {
      key: 'name',
      header: 'Person',
      render: (r) => r.student?.user?.fullName || r.teacher?.user?.fullName || '—',
    },
    { key: 'date', header: 'Date', className: 'text-xs text-slate-600', render: (r) => r.date.slice(0, 10) },
    {
      key: 'status',
      header: 'Status',
      render: (r) => (
        <StatusBadge
          label={r.status}
          variant={r.status === 'present' ? 'success' : r.status === 'absent' ? 'danger' : 'warning'}
        />
      ),
    },
    { key: 'remarks', header: 'Remarks', className: 'text-xs text-slate-500', render: (r) => r.remarks || '—' },
  ];

  const ttCols: Array<DataColumn<TimetableSlotRecord>> = [
    { key: 'day', header: 'Day', render: (s) => DAYS[s.dayOfWeek] || s.dayOfWeek },
    { key: 'time', header: 'Time', className: 'text-xs text-slate-700', render: (s) => `${s.startTime} – ${s.endTime}` },
    { key: 'sec', header: 'Section', className: 'text-xs', render: (s) => `${s.section?.classRoom?.name || ''} ${s.section?.name || ''}` },
    { key: 'sub', header: 'Subject', className: 'text-xs', render: (s) => s.subject?.name || '—' },
    { key: 'fac', header: 'Faculty', className: 'text-xs', render: (s) => s.teacher?.user?.fullName || '—' },
    { key: 'room', header: 'Room', className: 'text-xs text-slate-500', render: (s) => s.room || '—' },
    {
      key: 'actions',
      header: 'Actions',
      headerClassName: 'text-right',
      className: 'text-right',
      render: (s) => (
        <button
          type="button"
          onClick={async () => {
            await adminService.deleteTimetableSlot(s.id, schoolId);
            showToast('success', 'Slot removed.');
            await loadAll();
          }}
          className="rounded-lg border border-rose-200 bg-rose-50 px-2 py-1 text-xs text-rose-700"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      ),
    },
  ];

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">Attendance, Timetable & Calendar</h2>
          <p className="mt-1 text-sm text-slate-600">
            Monitor student and faculty attendance, manage conflict-free timetables, holidays, and academic events.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <select aria-label="Select school" value={schoolId} onChange={(e) => setSchoolId(e.target.value)} className="min-h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm">
            <option value="">Select school...</option>
            {schools.map((s) => <option key={s.id} value={s.id}>{s.name} ({s.code})</option>)}
          </select>
          <button type="button" onClick={() => void loadAll()} className="inline-flex min-h-10 items-center rounded-lg border border-slate-300 bg-white px-3">
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-2">
        {(
          [
            ['students', `Student Attendance (${stuAtt.length})`],
            ['faculty', `Faculty Attendance (${facAtt.length})`],
            ['timetable', `Timetable (${slots.length})`],
            ['calendar', `Holidays & Calendar (${holidays.length + events.length})`],
          ] as const
        ).map(([k, label]) => (
          <button key={k} type="button" onClick={() => setTab(k)} className={`min-h-9 rounded-lg px-3.5 text-sm font-medium ${tab === k ? 'bg-blue-600 text-white' : 'border border-slate-200 bg-white text-slate-700'}`}>
            {label}
          </button>
        ))}
      </div>

      {!schoolId ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500">
          Select a school to manage attendance and schedules.
        </div>
      ) : tab === 'students' ? (
        <DataTable columns={attCols} rows={stuAtt} rowKey={(r) => r.id} loading={loading} emptyTitle="No student attendance records yet" />
      ) : tab === 'faculty' ? (
        <DataTable columns={attCols} rows={facAtt} rowKey={(r) => r.id} loading={loading} emptyTitle="No faculty attendance records yet" />
      ) : tab === 'timetable' ? (
        <div className="space-y-4">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              try {
                await adminService.createTimetableSlot({
                  schoolId,
                  sectionId: ttSecId,
                  subjectId: ttSubId,
                  teacherId: ttFacId,
                  dayOfWeek: ttDay,
                  startTime: ttStart,
                  endTime: ttEnd,
                  ...(ttRoom.trim() ? { room: ttRoom.trim() } : {}),
                });
                showToast('success', 'Timetable slot created.');
                await loadAll();
              } catch (err) {
                showToast('error', extractApiError(err, 'Conflict or validation error.'));
              }
            }}
            className="grid gap-2 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-4 lg:grid-cols-8"
          >
            <select required value={ttSecId} onChange={(e) => setTtSecId(e.target.value)} className="min-h-9 rounded border border-slate-300 bg-white px-2 text-xs">
              <option value="">Section...</option>
              {sections.map((s) => <option key={s.id} value={s.id}>{s.classRoom?.name} {s.name}</option>)}
            </select>
            <select required value={ttSubId} onChange={(e) => setTtSubId(e.target.value)} className="min-h-9 rounded border border-slate-300 bg-white px-2 text-xs">
              <option value="">Subject...</option>
              {subjects.map((sub) => <option key={sub.id} value={sub.id}>{sub.name}</option>)}
            </select>
            <select required value={ttFacId} onChange={(e) => setTtFacId(e.target.value)} className="min-h-9 rounded border border-slate-300 bg-white px-2 text-xs">
              <option value="">Faculty...</option>
              {faculty.map((f) => f.teacherProfile ? <option key={f.teacherProfile.id} value={f.teacherProfile.id}>{f.fullName}</option> : null)}
            </select>
            <select value={ttDay} onChange={(e) => setTtDay(Number(e.target.value))} className="min-h-9 rounded border border-slate-300 bg-white px-2 text-xs">
              {DAYS.map((d, i) => <option key={d} value={i}>{d}</option>)}
            </select>
            <input type="time" required value={ttStart} onChange={(e) => setTtStart(e.target.value)} className="min-h-9 rounded border border-slate-300 px-2 text-xs" />
            <input type="time" required value={ttEnd} onChange={(e) => setTtEnd(e.target.value)} className="min-h-9 rounded border border-slate-300 px-2 text-xs" />
            <input type="text" placeholder="Room" value={ttRoom} onChange={(e) => setTtRoom(e.target.value)} className="min-h-9 rounded border border-slate-300 px-2 text-xs" />
            <button type="submit" className="inline-flex min-h-9 items-center justify-center gap-1 rounded bg-blue-600 px-3 text-xs font-semibold text-white">
              <Plus className="h-3.5 w-3.5" /> Add
            </button>
          </form>
          <DataTable columns={ttCols} rows={slots} rowKey={(s) => s.id} loading={loading} emptyTitle="No timetable slots configured yet" />
        </div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
            <h3 className="text-sm font-semibold text-slate-900">Holidays</h3>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                try {
                  await adminService.createHoliday({ schoolId, academicYearId: holYearId, title: holTitle.trim(), date: holDate });
                  setHolTitle('');
                  showToast('success', 'Holiday added.');
                  await loadAll();
                } catch (err) {
                  showToast('error', extractApiError(err, 'Failed to add holiday.'));
                }
              }}
              className="grid gap-2 sm:grid-cols-4"
            >
              <select required value={holYearId} onChange={(e) => setHolYearId(e.target.value)} className="min-h-9 rounded border border-slate-300 bg-white px-2 text-xs">
                <option value="">Year...</option>
                {years.map((y) => <option key={y.id} value={y.id}>{y.name}</option>)}
              </select>
              <input type="text" required placeholder="Holiday name" value={holTitle} onChange={(e) => setHolTitle(e.target.value)} className="min-h-9 rounded border border-slate-300 px-2 text-xs" />
              <input type="date" required value={holDate} onChange={(e) => setHolDate(e.target.value)} className="min-h-9 rounded border border-slate-300 px-2 text-xs" />
              <button type="submit" className="min-h-9 rounded bg-blue-600 text-xs font-semibold text-white">Add</button>
            </form>
            <ul className="divide-y divide-slate-100 text-xs">
              {holidays.map((h) => (
                <li key={h.id} className="flex items-center justify-between py-2">
                  <span><strong>{h.title}</strong> · {h.date.slice(0, 10)}</span>
                  <button type="button" onClick={async () => { await adminService.deleteHoliday(h.id, schoolId); await loadAll(); }} className="text-rose-600 hover:underline">Delete</button>
                </li>
              ))}
              {holidays.length === 0 && <li className="py-4 text-center text-slate-500">No holidays yet.</li>}
            </ul>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
            <h3 className="text-sm font-semibold text-slate-900">Calendar Events</h3>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                try {
                  await adminService.createCalendarEvent({ schoolId, academicYearId: evYearId, title: evTitle.trim(), eventType: evType, startDate: evStart, endDate: evEnd });
                  setEvTitle('');
                  showToast('success', 'Calendar event added.');
                  await loadAll();
                } catch (err) {
                  showToast('error', extractApiError(err, 'Failed to add event.'));
                }
              }}
              className="grid gap-2 sm:grid-cols-2"
            >
              <select required value={evYearId} onChange={(e) => setEvYearId(e.target.value)} className="min-h-9 rounded border border-slate-300 bg-white px-2 text-xs">
                <option value="">Year...</option>
                {years.map((y) => <option key={y.id} value={y.id}>{y.name}</option>)}
              </select>
              <select value={evType} onChange={(e) => setEvType(e.target.value)} className="min-h-9 rounded border border-slate-300 bg-white px-2 text-xs">
                <option value="event">Event</option>
                <option value="exam">Exam</option>
                <option value="meeting">Meeting</option>
                <option value="deadline">Deadline</option>
              </select>
              <input type="text" required placeholder="Event title" value={evTitle} onChange={(e) => setEvTitle(e.target.value)} className="min-h-9 rounded border border-slate-300 px-2 text-xs sm:col-span-2" />
              <input type="date" required value={evStart} onChange={(e) => setEvStart(e.target.value)} className="min-h-9 rounded border border-slate-300 px-2 text-xs" />
              <input type="date" required value={evEnd} onChange={(e) => setEvEnd(e.target.value)} className="min-h-9 rounded border border-slate-300 px-2 text-xs" />
              <button type="submit" className="min-h-9 rounded bg-blue-600 text-xs font-semibold text-white sm:col-span-2">Add Event</button>
            </form>
            <ul className="divide-y divide-slate-100 text-xs">
              {events.map((ev) => (
                <li key={ev.id} className="flex items-center justify-between py-2">
                  <span><strong>{ev.title}</strong> ({ev.eventType}) · {ev.startDate.slice(0, 10)} → {ev.endDate.slice(0, 10)}</span>
                  <button type="button" onClick={async () => { await adminService.deleteCalendarEvent(ev.id, schoolId); await loadAll(); }} className="text-rose-600 hover:underline">Delete</button>
                </li>
              ))}
              {events.length === 0 && <li className="py-4 text-center text-slate-500">No calendar events yet.</li>}
            </ul>
          </div>
        </div>
      )}
    </div>
  );
}
