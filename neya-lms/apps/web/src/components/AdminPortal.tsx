import React, { useState } from 'react';
import { CalendarDays, Plus, X } from 'lucide-react';
import type {
  AdminActivityLog,
  AssessmentItem,
  SubjectCourse,
  TeacherProfile,
} from '@lms/shared';
import { ACCENT_STYLES, GRADE_ENROLLMENT, TERM_PROGRESS_TREND } from '../data/seedData';
import { SmoothTrendChart } from './Charts';
import { FlatAvatar } from './Illustrations';

interface AdminPortalProps {
  activeView: string;
  subjects: SubjectCourse[];
  teachers: TeacherProfile[];
  assessments: AssessmentItem[];
  logs: AdminActivityLog[];
  termName: string;
  academicYear: string;
  onAddTeacher: (teacher: Omit<TeacherProfile, 'id'>) => void;
  onUpdateTerm: (termName: string, academicYear: string) => void;
}

export const AdminPortal: React.FC<AdminPortalProps> = ({
  activeView,
  subjects,
  teachers,
  assessments,
  logs,
  termName,
  academicYear,
  onAddTeacher,
  onUpdateTerm,
}) => {
  const [addFacultyOpen, setAddFacultyOpen] = useState(false);
  const [facName, setFacName] = useState('');
  const [facRole, setFacRole] = useState('');
  const [facDept, setFacDept] = useState('Mathematics');
  const [facRoom, setFacRoom] = useState('Room 210');

  const [termDraft, setTermDraft] = useState(termName);
  const [yearDraft, setYearDraft] = useState(academicYear);

  const totalEnrollment = GRADE_ENROLLMENT.reduce((sum, g) => sum + g.students, 0);
  const maxStudents = Math.max(...GRADE_ENROLLMENT.map((g) => g.students));

  const renderFacultyModal = () =>
    addFacultyOpen && (
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#19162F]/45 backdrop-blur-[2px]">
        <div
          className="bg-white rounded-3xl w-full max-w-md shadow-2xl overflow-hidden"
          role="dialog"
          aria-modal="true"
        >
          <div className="px-6 py-5 border-b border-[#19162F]/[0.07] flex items-center justify-between">
            <h2 className="text-[18px] font-bold text-[#19162F]">Add Faculty Member</h2>
            <button
              type="button"
              onClick={() => setAddFacultyOpen(false)}
              className="w-9 h-9 rounded-xl bg-[#F8F9FA] flex items-center justify-center text-[#5A5770] cursor-pointer"
              aria-label="Close modal"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!facName.trim()) return;
              onAddTeacher({
                name: facName.trim(),
                roleTitle: facRole.trim() || `${facDept} Teacher`,
                department: facDept,
                email: `${facName.trim().toLowerCase().replace(/[^a-z]+/g, '.')}@meadowbrook.edu`,
                officeHours: 'Tue & Thu, 3:00 – 4:00 PM',
                room: facRoom.trim() || 'Room 210',
                avatarKey: 'brooks',
                accent: 'teal',
                bio: `Dedicated educator supporting ${facDept} instruction and student advising.`,
              });
              setFacName('');
              setFacRole('');
              setAddFacultyOpen(false);
            }}
            className="p-6 space-y-4"
          >
            <div>
              <label htmlFor="fac-name" className="block text-[13px] font-medium text-[#19162F] mb-1">
                Full name
              </label>
              <input
                id="fac-name"
                required
                value={facName}
                onChange={(e) => setFacName(e.target.value)}
                placeholder="e.g., Mr. Samuel Ortiz"
                className="w-full h-11 px-4 rounded-2xl border border-[#19162F]/[0.1] text-[14px] focus:outline-none focus:border-[#55B3A7]"
              />
            </div>
            <div>
              <label htmlFor="fac-role" className="block text-[13px] font-medium text-[#19162F] mb-1">
                Role title
              </label>
              <input
                id="fac-role"
                value={facRole}
                onChange={(e) => setFacRole(e.target.value)}
                placeholder="e.g., Physics Teacher"
                className="w-full h-11 px-4 rounded-2xl border border-[#19162F]/[0.1] text-[14px] focus:outline-none focus:border-[#55B3A7]"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="fac-dept" className="block text-[13px] font-medium text-[#19162F] mb-1">
                  Department
                </label>
                <select
                  id="fac-dept"
                  value={facDept}
                  onChange={(e) => setFacDept(e.target.value)}
                  className="w-full h-11 px-3 rounded-2xl border border-[#19162F]/[0.1] text-[14px] bg-white"
                >
                  {['Mathematics', 'Science', 'Humanities', 'Social Studies', 'Technology', 'Arts & Design'].map(
                    (d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    )
                  )}
                </select>
              </div>
              <div>
                <label htmlFor="fac-room" className="block text-[13px] font-medium text-[#19162F] mb-1">
                  Classroom
                </label>
                <input
                  id="fac-room"
                  value={facRoom}
                  onChange={(e) => setFacRoom(e.target.value)}
                  className="w-full h-11 px-4 rounded-2xl border border-[#19162F]/[0.1] text-[14px]"
                />
              </div>
            </div>
            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setAddFacultyOpen(false)}
                className="px-4 py-2.5 rounded-2xl bg-[#F8F9FA] text-[#5A5770] text-[14px] font-medium cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-5 py-2.5 rounded-2xl bg-[#55B3A7] text-white text-[14px] font-semibold hover:bg-[#257369] cursor-pointer"
              >
                Add Member
              </button>
            </div>
          </form>
        </div>
      </div>
    );

  // Overview
  if (activeView === 'overview') {
    return (
      <div className="space-y-6">
        <section className="rounded-3xl bg-[#19162F] p-7 sm:p-8 text-white flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="space-y-2 max-w-2xl">
            <p className="text-[13px] font-medium text-[#55B3A7]">
              Super Admin Portal · {termName} {academicYear}
            </p>
            <h1 className="text-[26px] sm:text-[32px] font-bold tracking-tight">
              Meadowbrook Campus Overview
            </h1>
            <p className="text-[15px] text-white/80">
              Monitor enrollment, faculty staffing, curriculum completion, and term attendance across Grades 6–10.
            </p>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => setAddFacultyOpen(true)}
              className="px-5 py-2.5 rounded-2xl bg-[#55B3A7] text-white text-[14px] font-semibold inline-flex items-center gap-2 hover:bg-[#469d92] cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              Add Faculty
            </button>
          </div>
        </section>

        <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {[
            { label: 'Total enrollment', value: String(totalEnrollment), sub: 'Grades 6 through 10', bg: '#EBF6F4' },
            { label: 'Campus attendance', value: '96.4%', sub: '+0.8% vs last term', bg: '#FFFFFF' },
            { label: 'Faculty members', value: String(teachers.length), sub: '6 academic departments', bg: '#FFF8E1' },
            { label: 'Active courses', value: String(subjects.length), sub: 'Curriculum aligned', bg: '#FFFFFF' },
          ].map((stat) => (
            <div
              key={stat.label}
              className="rounded-[20px] p-5 border border-[#19162F]/[0.06] shadow-[0_4px_18px_-4px_rgba(25,22,47,0.04)]"
              style={{ backgroundColor: stat.bg }}
            >
              <p className="text-[13px] font-medium text-[#5A5770]">{stat.label}</p>
              <p className="text-[30px] font-bold text-[#19162F] tabular-nums mt-1 leading-none">
                {stat.value}
              </p>
              <p className="text-[12px] text-[#5A5770] mt-2">{stat.sub}</p>
            </div>
          ))}
        </section>

        <section className="grid grid-cols-1 xl:grid-cols-2 gap-6">
          <div className="lms-card p-6">
            <h2 className="text-[18px] font-semibold text-[#19162F] mb-1">
              Campus Attendance Trend
            </h2>
            <p className="text-[13px] text-[#5A5770] mb-4">Monthly verified attendance percentage</p>
            <SmoothTrendChart
              data={TERM_PROGRESS_TREND.map((d) => ({
                label: d.label,
                primary: d.schoolAttendance,
              }))}
              primaryLabel="All-school attendance"
              min={92}
              max={100}
              primaryColor="#55B3A7"
            />
          </div>

          <div className="lms-card p-6 space-y-4">
            <div>
              <h2 className="text-[18px] font-semibold text-[#19162F]">Enrollment by Grade Level</h2>
              <p className="text-[13px] text-[#5A5770]">Active student count and average attendance</p>
            </div>
            <div className="space-y-3.5 pt-2">
              {GRADE_ENROLLMENT.map((g, idx) => {
                const colors = ['#55B3A7', '#F5BD08', '#FF7163', '#F5B5BE', '#55B3A7'];
                const widthPct = Math.round((g.students / maxStudents) * 100);
                return (
                  <div key={g.grade} className="space-y-1.5">
                    <div className="flex items-center justify-between text-[13px]">
                      <span className="font-medium text-[#19162F]">{g.grade}</span>
                      <span className="text-[#5A5770] tabular-nums">
                        {g.students} students · {g.attendance}% attendance
                      </span>
                    </div>
                    <div className="h-3 rounded-full bg-[#F1F3F5] overflow-hidden">
                      <div
                        className="h-full rounded-full"
                        style={{ width: `${widthPct}%`, backgroundColor: colors[idx % colors.length] }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        <section className="lms-card p-6 space-y-4">
          <h2 className="text-[18px] font-semibold text-[#19162F]">Recent Administrative Activity</h2>
          <div className="divide-y divide-[#19162F]/[0.06]">
            {logs.map((log) => (
              <div key={log.id} className="py-3.5 flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="text-[14px] font-semibold text-[#19162F]">{log.title}</p>
                  <p className="text-[13px] text-[#5A5770]">{log.detail}</p>
                </div>
                <div className="text-right text-[12px] text-[#5A5770]">
                  <p className="font-medium text-[#19162F]">{log.actor}</p>
                  <p className="tabular-nums">{log.timestamp}</p>
                </div>
              </div>
            ))}
          </div>
        </section>

        {renderFacultyModal()}
      </div>
    );
  }

  // Departments & Curriculum
  if (activeView === 'curriculum') {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-[26px] font-bold text-[#19162F]">Departments & Curriculum</h1>
          <p className="text-[14px] text-[#5A5770] mt-1">
            Track syllabus coverage and chapter pacing across all active courses.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {subjects.map((subj) => {
            const accent = ACCENT_STYLES[subj.accent];
            const completed = subj.chapters.filter((c) => c.status === 'completed').length;
            const pct = Math.round((completed / Math.max(subj.chapters.length, 1)) * 100);
            const lead = teachers.find((t) => t.id === subj.teacherId);
            return (
              <div key={subj.id} className="lms-card p-6 space-y-4">
                <div className="flex items-center justify-between text-[12px] font-medium">
                  <span style={{ color: accent.text }}>{subj.shortTitle}</span>
                  <span className="text-[#5A5770]">{subj.code}</span>
                </div>
                <div>
                  <h2 className="text-[17px] font-semibold text-[#19162F]">{subj.title}</h2>
                  <p className="text-[13px] text-[#5A5770] mt-1">Lead: {lead?.name || 'Assigned'}</p>
                </div>
                <div className="space-y-1.5 pt-2">
                  <div className="flex justify-between text-[12px]">
                    <span className="text-[#5A5770]">Term pacing</span>
                    <span className="font-semibold tabular-nums" style={{ color: accent.text }}>
                      {pct}% ({completed}/{subj.chapters.length} chapters)
                    </span>
                  </div>
                  <div className="h-2.5 rounded-full bg-[#F1F3F5] overflow-hidden">
                    <div
                      className="h-full rounded-full"
                      style={{ width: `${pct}%`, backgroundColor: accent.bar }}
                    />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  // Faculty Directory
  if (activeView === 'faculty') {
    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-[26px] font-bold text-[#19162F]">Faculty Directory</h1>
            <p className="text-[14px] text-[#5A5770] mt-1">
              Manage teaching staff across departments and classrooms.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setAddFacultyOpen(true)}
            className="px-5 py-2.5 rounded-2xl bg-[#55B3A7] text-white text-[14px] font-semibold inline-flex items-center gap-2 hover:bg-[#257369] cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Add Faculty Member
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {teachers.map((t) => (
            <div key={t.id} className="lms-card p-6 space-y-3">
              <div className="flex items-center gap-4">
                <FlatAvatar avatarKey={t.avatarKey} size="lg" />
                <div className="min-w-0">
                  <h2 className="text-[16px] font-semibold text-[#19162F] truncate">{t.name}</h2>
                  <p className="text-[13px] text-[#5A5770] truncate">{t.roleTitle}</p>
                </div>
              </div>
              <div className="pt-2 border-t border-[#19162F]/[0.06] space-y-1.5 text-[13px]">
                <div className="flex justify-between">
                  <span className="text-[#5A5770]">Department</span>
                  <span className="font-medium text-[#19162F]">{t.department}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#5A5770]">Room</span>
                  <span className="font-medium text-[#19162F]">{t.room}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-[#5A5770]">Email</span>
                  <span className="font-medium text-[#1F6A61] truncate">{t.email}</span>
                </div>
              </div>
            </div>
          ))}
        </div>
        {renderFacultyModal()}
      </div>
    );
  }

  // Exam Schedule
  if (activeView === 'assessments') {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-[26px] font-bold text-[#19162F]">School Exam Schedule</h1>
          <p className="text-[14px] text-[#5A5770] mt-1">
            Coordinated assessment calendar across Grade 9 sections.
          </p>
        </div>

        <div className="lms-card p-6 overflow-x-auto">
          <table className="w-full text-left text-[13px] min-w-[600px]">
            <thead>
              <tr className="border-b border-[#19162F]/[0.08] text-[#5A5770]">
                <th className="py-3 pr-4 font-medium">Assessment</th>
                <th className="py-3 px-3 font-medium">Subject</th>
                <th className="py-3 px-3 font-medium">Date & Window</th>
                <th className="py-3 px-3 font-medium">Format</th>
                <th className="py-3 pl-3 text-right font-medium">Status</th>
              </tr>
            </thead>
            <tbody>
              {assessments.map((a) => {
                const subj = subjects.find((s) => s.id === a.subjectId);
                return (
                  <tr key={a.id} className="border-b border-[#19162F]/[0.05] last:border-0">
                    <td className="py-3.5 pr-4 font-semibold text-[#19162F]">{a.title}</td>
                    <td className="py-3.5 px-3 text-[#45425A]">{subj?.shortTitle}</td>
                    <td className="py-3.5 px-3 text-[#5A5770] tabular-nums">
                      <span className="inline-flex items-center gap-1.5">
                        <CalendarDays className="w-3.5 h-3.5" />
                        {a.date} · {a.timeWindow}
                      </span>
                    </td>
                    <td className="py-3.5 px-3 text-[#45425A]">{a.format}</td>
                    <td className="py-3.5 pl-3 text-right font-semibold text-[#1F6A61] capitalize">
                      {a.status}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  // Academic Term Settings
  return (
    <div className="space-y-6 max-w-2xl">
      <div>
        <h1 className="text-[26px] font-bold text-[#19162F]">Academic Term Settings</h1>
        <p className="text-[14px] text-[#5A5770] mt-1">
          Configure the active school term displayed across all campus portals.
        </p>
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          onUpdateTerm(termDraft.trim() || 'Spring Term', yearDraft.trim() || '2026–2027');
        }}
        className="lms-card p-6 sm:p-8 space-y-5"
      >
        <div>
          <label htmlFor="term-name" className="block text-[13px] font-medium text-[#19162F] mb-1.5">
            Active term name
          </label>
          <input
            id="term-name"
            value={termDraft}
            onChange={(e) => setTermDraft(e.target.value)}
            className="w-full h-11 px-4 rounded-2xl border border-[#19162F]/[0.1] text-[14px] focus:outline-none focus:border-[#55B3A7]"
          />
        </div>
        <div>
          <label htmlFor="term-year" className="block text-[13px] font-medium text-[#19162F] mb-1.5">
            Academic year
          </label>
          <input
            id="term-year"
            value={yearDraft}
            onChange={(e) => setYearDraft(e.target.value)}
            className="w-full h-11 px-4 rounded-2xl border border-[#19162F]/[0.1] text-[14px] tabular-nums focus:outline-none focus:border-[#55B3A7]"
          />
        </div>
        <div className="pt-2">
          <button
            type="submit"
            className="px-6 py-2.5 rounded-2xl bg-[#55B3A7] text-white text-[14px] font-semibold hover:bg-[#257369] cursor-pointer"
          >
            Save Term Configuration
          </button>
        </div>
      </form>
    </div>
  );
};
