import { useCallback, useEffect, useState } from 'react';
import { Loader2, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { useToast } from '../../components/ui/toastContext';
import { platformService, type SchoolRecord } from '../../services/platformService';
import { sa3Service } from '../../services/sa3Service';
import {
  adminService,
  type AcademicYearItem,
  type ClassRoomItem,
  type SectionItem,
  type SubjectItem,
  type TeacherAssignmentItem,
} from '../../services/adminService';
import { extractApiError } from '../../services/subjectCatalogService';
import type { BoardWithGrades } from '../../types/subjectCatalog';
import type { UserProfile } from '../../types/auth';

type TabKey = 'years' | 'classes' | 'assignments' | 'rollover';

export function AcademicsPage() {
  const { showToast } = useToast();
  const [tab, setTab] = useState<TabKey>('years');
  const [schools, setSchools] = useState<SchoolRecord[]>([]);
  const [boards, setBoards] = useState<BoardWithGrades[]>([]);
  const [schoolId, setSchoolId] = useState('');

  const [years, setYears] = useState<AcademicYearItem[]>([]);
  const [classRooms, setClassRooms] = useState<ClassRoomItem[]>([]);
  const [sections, setSections] = useState<SectionItem[]>([]);
  const [subjects, setSubjects] = useState<SubjectItem[]>([]);
  const [faculty, setFaculty] = useState<UserProfile[]>([]);
  const [assignments, setAssignments] = useState<TeacherAssignmentItem[]>([]);
  const [loading, setLoading] = useState(false);

  // Forms
  const [yrName, setYrName] = useState('');
  const [yrStart, setYrStart] = useState('');
  const [yrEnd, setYrEnd] = useState('');
  const [yrCurrent, setYrCurrent] = useState(false);

  const [crName, setCrName] = useState('');
  const [crGradeId, setCrGradeId] = useState('');
  const [crYearId, setCrYearId] = useState('');

  const [secName, setSecName] = useState('');
  const [secClassId, setSecClassId] = useState('');
  const [secTeacherId, setSecTeacherId] = useState('');

  const [asgTeacherId, setAsgTeacherId] = useState('');
  const [asgSectionId, setAsgSectionId] = useState('');
  const [asgSubjectId, setAsgSubjectId] = useState('');
  const [asgYearId, setAsgYearId] = useState('');

  const [roSourceId, setRoSourceId] = useState('');
  const [roTargetId, setRoTargetId] = useState('');
  const [roResult, setRoResult] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void Promise.all([
      platformService.listSchools({ page: 1, limit: 100 }),
      platformService.listBoards(),
    ]).then(([s, b]) => {
      setSchools(s.items);
      setBoards(b);
      if (s.items.length > 0 && !schoolId) setSchoolId(s.items[0].id);
    });
  }, [schoolId]);

  const loadAll = useCallback(async () => {
    if (!schoolId) return;
    setLoading(true);
    try {
      const [y, cr, sec, sub, fac, asg] = await Promise.all([
        adminService.listYears(schoolId),
        adminService.listClassRooms(schoolId),
        adminService.listSections(schoolId),
        adminService.listSubjects({ schoolId }),
        sa3Service.listUsers({ schoolId, role: 'teacher', limit: 100 }),
        adminService.listTeacherAssignments(schoolId),
      ]);
      setYears(y);
      setClassRooms(cr);
      setSections(sec);
      setSubjects(sub);
      setFaculty(fac.items);
      setAssignments(asg);
    } catch (err) {
      showToast('error', extractApiError(err, 'Failed to load academic structure.'));
    } finally {
      setLoading(false);
    }
  }, [schoolId, showToast]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const selectedSchool = schools.find((s) => s.id === schoolId);
  const schoolGrades = boards.find((b) => b.id === selectedSchool?.boardId)?.grades || [];

  const handleCreateYear = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await adminService.createYear({ schoolId, name: yrName, startDate: yrStart, endDate: yrEnd, isCurrent: yrCurrent });
      showToast('success', `Academic year "${yrName}" created.`);
      setYrName('');
      await loadAll();
    } catch (err) {
      showToast('error', extractApiError(err, 'Failed to create academic year.'));
    } finally {
      setBusy(false);
    }
  };

  const handleCreateClassRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await adminService.createClassRoom({ schoolId, gradeLevelId: crGradeId, academicYearId: crYearId, name: crName });
      showToast('success', `Class "${crName}" created.`);
      setCrName('');
      await loadAll();
    } catch (err) {
      showToast('error', extractApiError(err, 'Failed to create class.'));
    } finally {
      setBusy(false);
    }
  };

  const handleCreateSection = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await adminService.createSection({
        schoolId,
        classRoomId: secClassId,
        name: secName,
        classTeacherId: secTeacherId || null,
      });
      showToast('success', `Section "${secName}" created.`);
      setSecName('');
      await loadAll();
    } catch (err) {
      showToast('error', extractApiError(err, 'Failed to create section.'));
    } finally {
      setBusy(false);
    }
  };

  const handleCreateAssignment = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await adminService.createTeacherAssignment({
        schoolId,
        teacherId: asgTeacherId,
        sectionId: asgSectionId,
        subjectId: asgSubjectId,
        academicYearId: asgYearId,
      });
      showToast('success', 'Faculty assigned to class & subject.');
      await loadAll();
    } catch (err) {
      showToast('error', extractApiError(err, 'Failed to assign faculty.'));
    } finally {
      setBusy(false);
    }
  };

  const runRollover = async (execute: boolean) => {
    setBusy(true);
    setRoResult(null);
    try {
      const payload = { sourceAcademicYearId: roSourceId, targetAcademicYearId: roTargetId, schoolId };
      const res = execute
        ? await adminService.executeRollover(payload)
        : await adminService.previewRollover(payload);
      setRoResult(JSON.stringify(res, null, 2));
      if (execute) {
        showToast('success', 'Academic year rollover executed.');
        await loadAll();
      }
    } catch (err) {
      showToast('error', extractApiError(err, 'Rollover failed.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">Academic Structure & Assignments</h2>
          <p className="mt-1 text-sm text-slate-600">
            Manage academic years, Classes 9–12, sections, faculty-subject assignments, and year rollover.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <select
            aria-label="Select school"
            value={schoolId}
            onChange={(e) => setSchoolId(e.target.value)}
            className="min-h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm"
          >
            <option value="">Select school...</option>
            {schools.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} ({s.code})
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => void loadAll()}
            className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 text-sm"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
          </button>
        </div>
      </div>

      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-2">
        {(
          [
            ['years', 'Academic Years'],
            ['classes', 'Classes & Sections'],
            ['assignments', 'Faculty Assignments'],
            ['rollover', 'Year Rollover'],
          ] as Array<[TabKey, string]>
        ).map(([k, label]) => (
          <button
            key={k}
            type="button"
            onClick={() => setTab(k)}
            className={`min-h-9 rounded-lg px-3.5 text-sm font-medium ${
              tab === k ? 'bg-blue-600 text-white' : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-50'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {!schoolId ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500">
          Register or select a school to manage its academic structure.
        </div>
      ) : tab === 'years' ? (
        <div className="grid gap-6 lg:grid-cols-3">
          <form onSubmit={handleCreateYear} className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
            <h3 className="text-sm font-semibold text-slate-900">Create Academic Year</h3>
            <input type="text" required placeholder="e.g. 2026-2027" value={yrName} onChange={(e) => setYrName(e.target.value)} className="min-h-10 w-full rounded-lg border border-slate-300 px-3 text-sm" />
            <input type="date" required value={yrStart} onChange={(e) => setYrStart(e.target.value)} className="min-h-10 w-full rounded-lg border border-slate-300 px-3 text-sm" />
            <input type="date" required value={yrEnd} onChange={(e) => setYrEnd(e.target.value)} className="min-h-10 w-full rounded-lg border border-slate-300 px-3 text-sm" />
            <label className="flex items-center gap-2 text-xs text-slate-700">
              <input type="checkbox" checked={yrCurrent} onChange={(e) => setYrCurrent(e.target.checked)} />
              Set as current academic year
            </label>
            <button type="submit" disabled={busy} className="inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-lg bg-blue-600 text-sm font-semibold text-white">
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />} Create Year
            </button>
          </form>
          <div className="lg:col-span-2 rounded-xl border border-slate-200 bg-white overflow-hidden">
            <table className="min-w-full divide-y divide-slate-200 text-sm">
              <thead className="bg-slate-50 text-xs font-semibold uppercase text-slate-600">
                <tr>
                  <th className="px-4 py-3 text-left">Name</th>
                  <th className="px-4 py-3 text-left">Dates</th>
                  <th className="px-4 py-3 text-left">Status</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {years.map((y) => (
                  <tr key={y.id}>
                    <td className="px-4 py-3 font-medium text-slate-900">{y.name}</td>
                    <td className="px-4 py-3 text-xs text-slate-600">
                      {y.startDate.slice(0, 10)} → {y.endDate.slice(0, 10)}
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge label={y.isCurrent ? 'Current' : 'Inactive'} variant={y.isCurrent ? 'success' : 'neutral'} />
                    </td>
                    <td className="px-4 py-3 text-right">
                      {!y.isCurrent && (
                        <button
                          type="button"
                          onClick={async () => {
                            await adminService.updateYear(y.id, { schoolId, isCurrent: true });
                            showToast('success', `${y.name} marked current.`);
                            await loadAll();
                          }}
                          className="text-xs font-semibold text-blue-600 hover:underline"
                        >
                          Set Current
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
                {years.length === 0 && (
                  <tr>
                    <td colSpan={4} className="px-4 py-8 text-center text-xs text-slate-500">
                      No academic years configured yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : tab === 'classes' ? (
        <div className="space-y-6">
          <div className="grid gap-4 lg:grid-cols-2">
            <form onSubmit={handleCreateClassRoom} className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
              <h3 className="text-sm font-semibold text-slate-900">Add Class (Classes 9–12)</h3>
              <select required value={crGradeId} onChange={(e) => setCrGradeId(e.target.value)} className="min-h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm">
                <option value="">Select grade level...</option>
                {schoolGrades.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name} (Class {g.gradeNumber})
                  </option>
                ))}
              </select>
              <select required value={crYearId} onChange={(e) => setCrYearId(e.target.value)} className="min-h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm">
                <option value="">Select academic year...</option>
                {years.map((y) => (
                  <option key={y.id} value={y.id}>{y.name}</option>
                ))}
              </select>
              <input type="text" required placeholder="Class name (e.g. Class 10)" value={crName} onChange={(e) => setCrName(e.target.value)} className="min-h-10 w-full rounded-lg border border-slate-300 px-3 text-sm" />
              <button type="submit" disabled={busy} className="min-h-10 w-full rounded-lg bg-blue-600 text-sm font-semibold text-white">Add Class</button>
            </form>

            <form onSubmit={handleCreateSection} className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
              <h3 className="text-sm font-semibold text-slate-900">Add Section</h3>
              <select required value={secClassId} onChange={(e) => setSecClassId(e.target.value)} className="min-h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm">
                <option value="">Select class...</option>
                {classRooms.map((c) => (
                  <option key={c.id} value={c.id}>{c.name} ({c.academicYear?.name})</option>
                ))}
              </select>
              <input type="text" required placeholder="Section name (e.g. A)" value={secName} onChange={(e) => setSecName(e.target.value)} className="min-h-10 w-full rounded-lg border border-slate-300 px-3 text-sm" />
              <select value={secTeacherId} onChange={(e) => setSecTeacherId(e.target.value)} className="min-h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm">
                <option value="">Class teacher (optional)</option>
                {faculty.map((f) => (
                  <option key={f.id} value={f.id}>{f.fullName} ({f.email})</option>
                ))}
              </select>
              <button type="submit" disabled={busy} className="min-h-10 w-full rounded-lg bg-blue-600 text-sm font-semibold text-white">Add Section</button>
            </form>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
            <table className="min-w-full divide-y divide-slate-200 text-sm">
              <thead className="bg-slate-50 text-xs font-semibold uppercase text-slate-600">
                <tr>
                  <th className="px-4 py-3 text-left">Class</th>
                  <th className="px-4 py-3 text-left">Section</th>
                  <th className="px-4 py-3 text-left">Class Teacher</th>
                  <th className="px-4 py-3 text-left">Students</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {sections.map((s) => (
                  <tr key={s.id}>
                    <td className="px-4 py-3 font-medium text-slate-900">{s.classRoom?.name}</td>
                    <td className="px-4 py-3 text-slate-700">{s.name}</td>
                    <td className="px-4 py-3 text-xs text-slate-600">{s.classTeacher?.fullName || 'Unassigned'}</td>
                    <td className="px-4 py-3 text-xs text-slate-700">{s._count?.students ?? 0}</td>
                  </tr>
                ))}
                {sections.length === 0 && (
                  <tr>
                    <td colSpan={4} className="px-4 py-8 text-center text-xs text-slate-500">No sections created yet.</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : tab === 'assignments' ? (
        <div className="grid gap-6 lg:grid-cols-3">
          <form onSubmit={handleCreateAssignment} className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
            <h3 className="text-sm font-semibold text-slate-900">Assign Faculty to Class & Subject</h3>
            <select required value={asgTeacherId} onChange={(e) => setAsgTeacherId(e.target.value)} className="min-h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm">
              <option value="">Select faculty...</option>
              {faculty.map((f) =>
                f.teacherProfile ? (
                  <option key={f.teacherProfile.id} value={f.teacherProfile.id}>
                    {f.fullName} ({f.teacherProfile.employeeCode})
                  </option>
                ) : null
              )}
            </select>
            <select required value={asgYearId} onChange={(e) => setAsgYearId(e.target.value)} className="min-h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm">
              <option value="">Select academic year...</option>
              {years.map((y) => (
                <option key={y.id} value={y.id}>{y.name}</option>
              ))}
            </select>
            <select required value={asgSectionId} onChange={(e) => setAsgSectionId(e.target.value)} className="min-h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm">
              <option value="">Select section...</option>
              {sections.map((s) => (
                <option key={s.id} value={s.id}>{s.classRoom?.name} – {s.name}</option>
              ))}
            </select>
            <select required value={asgSubjectId} onChange={(e) => setAsgSubjectId(e.target.value)} className="min-h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm">
              <option value="">Select subject...</option>
              {subjects.map((sub) => (
                <option key={sub.id} value={sub.id}>{sub.name} ({sub.code})</option>
              ))}
            </select>
            <button type="submit" disabled={busy} className="min-h-10 w-full rounded-lg bg-blue-600 text-sm font-semibold text-white">Assign Faculty</button>
          </form>
          <div className="lg:col-span-2 rounded-xl border border-slate-200 bg-white overflow-hidden">
            <table className="min-w-full divide-y divide-slate-200 text-sm">
              <thead className="bg-slate-50 text-xs font-semibold uppercase text-slate-600">
                <tr>
                  <th className="px-4 py-3 text-left">Faculty</th>
                  <th className="px-4 py-3 text-left">Class / Section</th>
                  <th className="px-4 py-3 text-left">Subject</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {assignments.map((a) => (
                  <tr key={a.id}>
                    <td className="px-4 py-3 font-medium text-slate-900">{a.teacher?.user.fullName}</td>
                    <td className="px-4 py-3 text-xs text-slate-700">{a.section?.classRoom?.name} – {a.section?.name}</td>
                    <td className="px-4 py-3 text-xs text-slate-700">{a.subject?.name} ({a.subject?.code})</td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={async () => {
                          await adminService.deleteTeacherAssignment(a.id, schoolId);
                          showToast('success', 'Assignment removed.');
                          await loadAll();
                        }}
                        className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2 text-xs text-rose-700"
                      >
                        <Trash2 className="h-3.5 w-3.5" /> Remove
                      </button>
                    </td>
                  </tr>
                ))}
                {assignments.length === 0 && (
                  <tr>
                    <td colSpan={4} className="px-4 py-8 text-center text-xs text-slate-500">No faculty assignments yet.</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
          <h3 className="text-sm font-semibold text-slate-900">Academic Year Rollover</h3>
          <div className="grid gap-4 sm:grid-cols-2">
            <select value={roSourceId} onChange={(e) => setRoSourceId(e.target.value)} className="min-h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm">
              <option value="">Source academic year...</option>
              {years.map((y) => <option key={y.id} value={y.id}>{y.name}</option>)}
            </select>
            <select value={roTargetId} onChange={(e) => setRoTargetId(e.target.value)} className="min-h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm">
              <option value="">Target academic year...</option>
              {years.map((y) => <option key={y.id} value={y.id}>{y.name}</option>)}
            </select>
          </div>
          <div className="flex gap-2">
            <button type="button" disabled={busy || !roSourceId || !roTargetId} onClick={() => void runRollover(false)} className="min-h-10 rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium">Preview Rollover</button>
            <button type="button" disabled={busy || !roSourceId || !roTargetId} onClick={() => void runRollover(true)} className="min-h-10 rounded-lg bg-blue-600 px-4 text-sm font-semibold text-white">Execute Rollover</button>
          </div>
          {roResult && (
            <pre className="max-h-64 overflow-auto rounded-lg bg-slate-900 p-3 text-xs text-slate-100">{roResult}</pre>
          )}
        </div>
      )}
    </div>
  );
}
