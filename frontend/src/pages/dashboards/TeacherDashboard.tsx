import { useCallback, useEffect, useState } from 'react';
import {
  BookOpen,
  CalendarCheck,
  ClipboardCheck,
  FileText,
  Layers,
  RefreshCw,
  Users,
} from 'lucide-react';
import { StatCard } from '../../components/ui/StatCard';
import { DataTable, type DataColumn } from '../../components/ui/DataTable';
import { ErrorState, LoadingState } from '../../components/ui/StateViews';
import { dashboardService, type TeacherOverviewData } from '../../services/dashboardService';
import { extractApiError } from '../../services/subjectCatalogService';

export function TeacherDashboard() {
  const [data, setData] = useState<TeacherOverviewData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await dashboardService.getTeacherOverview();
      setData(res);
    } catch (err) {
      setError(extractApiError(err, 'Unable to load teacher overview.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const sectionCols: Array<DataColumn<TeacherOverviewData['assignedSections'][number]>> = [
    {
      key: 'section',
      header: 'Class & Section',
      render: (s) => (
        <span className="font-medium text-slate-900">
          {s.classRoomName || s.className || 'Class'} — {s.sectionName}
        </span>
      ),
    },
    {
      key: 'students',
      header: 'Students',
      render: (s) => <span className="text-slate-700">{s.studentCount}</span>,
    },
    {
      key: 'subjects',
      header: 'Assigned Subjects',
      render: (s) => (
        <div className="flex flex-wrap gap-1.5">
          {(s.subjects || []).length === 0 ? (
            <span className="text-xs text-slate-400">—</span>
          ) : (
            s.subjects!.map((sub) => (
              <span
                key={sub.id}
                className="rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-xs text-slate-700"
              >
                {sub.name}
              </span>
            ))
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">Teacher Overview</h2>
          <p className="mt-1 text-sm text-slate-600">
            Live summary of your assigned sections, subjects, assessments, assignments, and attendance.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
          Refresh
        </button>
      </div>

      {loading ? (
        <LoadingState message="Loading teaching overview..." />
      ) : error || !data ? (
        <ErrorState message={error || 'Unable to load teacher overview.'} onRetry={() => void load()} />
      ) : (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard
              label="Assigned Sections"
              value={data.totalAssignedSections}
              subtitle={`${data.totalAssignedSubjects} subject(s)`}
              tone="emerald"
              icon={<Layers className="h-5 w-5" aria-hidden="true" />}
            />
            <StatCard
              label="Students"
              value={data.totalStudents}
              subtitle="In assigned sections"
              tone="blue"
              icon={<Users className="h-5 w-5" aria-hidden="true" />}
            />
            <StatCard
              label="Average Score"
              value={`${data.assessments.averagePercentage}%`}
              subtitle={`${data.assessments.publishedCount} published assessment(s)`}
              tone="violet"
              icon={<ClipboardCheck className="h-5 w-5" aria-hidden="true" />}
            />
            <StatCard
              label="Attendance Rate"
              value={`${data.attendance.averageAttendancePercentage}%`}
              subtitle={`${data.attendance.totalRecords} record(s)`}
              tone="amber"
              icon={<CalendarCheck className="h-5 w-5" aria-hidden="true" />}
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <StatCard
              label="Assignment Completion"
              value={`${data.assignments.completionRatePercentage}%`}
              subtitle={`${data.assignments.submittedCount} submitted / ${data.assignments.expectedSubmissionsCount} expected`}
              tone="indigo"
              icon={<FileText className="h-5 w-5" aria-hidden="true" />}
            />
            <StatCard
              label="Graded Submissions"
              value={data.assignments.gradedCount}
              subtitle={`${data.assignments.count} assignment(s) created`}
              tone="slate"
              icon={<BookOpen className="h-5 w-5" aria-hidden="true" />}
            />
          </div>

          <section className="space-y-3">
            <h3 className="text-base font-semibold text-slate-900">Assigned Sections</h3>
            <DataTable
              columns={sectionCols}
              rows={data.assignedSections}
              rowKey={(s) => s.sectionId}
              emptyTitle="No sections assigned yet"
              emptyDescription="Once your school administrator assigns classes and subjects to your account, they will appear here."
            />
          </section>
        </>
      )}
    </div>
  );
}
