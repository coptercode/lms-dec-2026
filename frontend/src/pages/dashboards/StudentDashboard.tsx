import { useCallback, useEffect, useState } from 'react';
import {
  BookOpen,
  CalendarCheck,
  ClipboardList,
  FileText,
  Lightbulb,
  Megaphone,
  RefreshCw,
  TrendingUp,
} from 'lucide-react';
import { StatCard } from '../../components/ui/StatCard';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { DataTable, type DataColumn } from '../../components/ui/DataTable';
import { EmptyState, ErrorState, LoadingState } from '../../components/ui/StateViews';
import { dashboardService, type StudentDashboardData } from '../../services/dashboardService';
import { extractApiError } from '../../services/subjectCatalogService';

export function StudentDashboard() {
  const [data, setData] = useState<StudentDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await dashboardService.getStudentDashboard();
      setData(res);
    } catch (err) {
      setError(extractApiError(err, 'Unable to load student dashboard.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const progressCols: Array<DataColumn<StudentDashboardData['progress']['bySubject'][number]>> = [
    {
      key: 'subject',
      header: 'Subject',
      render: (r) => <span className="font-medium text-slate-900">{r.subjectName}</span>,
    },
    {
      key: 'chapters',
      header: 'Chapters',
      render: (r) => (
        <span className="text-xs text-slate-700">
          {r.completedChapters} / {r.totalChapters} completed
        </span>
      ),
    },
    {
      key: 'pct',
      header: 'Progress',
      render: (r) => (
        <div className="flex items-center gap-2">
          <div className="h-2 w-24 overflow-hidden rounded-full bg-slate-100">
            <div
              className="h-full rounded-full bg-blue-600"
              style={{ width: `${Math.min(100, r.completionPercentage)}%` }}
            />
          </div>
          <span className="text-xs font-medium text-slate-700">{r.completionPercentage}%</span>
        </div>
      ),
    },
  ];

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">
            {data ? `Welcome, ${data.student.fullName}` : 'Student Dashboard'}
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            {data
              ? [
                  data.academics.board?.name,
                  data.academics.gradeLevel?.name,
                  data.academics.section ? `Section ${data.academics.section.name}` : null,
                  data.academics.academicYear?.name,
                ]
                  .filter(Boolean)
                  .join(' · ')
              : 'Live academic progress, attendance, assessments, and assignments.'}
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
        <LoadingState message="Loading your dashboard..." />
      ) : error || !data ? (
        <ErrorState message={error || 'Unable to load dashboard.'} onRetry={() => void load()} />
      ) : (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard
              label="Chapter Completion"
              value={`${data.progress.overall.completionPercentage}%`}
              subtitle={`${data.progress.overall.completedChapters} / ${data.progress.overall.totalChapters} chapters`}
              tone="blue"
              icon={<TrendingUp className="h-5 w-5" aria-hidden="true" />}
            />
            <StatCard
              label="Attendance"
              value={`${data.attendance.summary.attendancePercentage}%`}
              subtitle={`${data.attendance.summary.totalDays} day(s) recorded`}
              tone="emerald"
              icon={<CalendarCheck className="h-5 w-5" aria-hidden="true" />}
            />
            <StatCard
              label="Assessment Average"
              value={`${data.assessmentResults.summary.averagePercentage}%`}
              subtitle={`${data.assessmentResults.summary.gradedCount} graded attempt(s)`}
              tone="violet"
              icon={<ClipboardList className="h-5 w-5" aria-hidden="true" />}
            />
            <StatCard
              label="Pending Assignments"
              value={data.assignments.summary.pendingCount}
              subtitle={`${data.assignments.summary.overdueCount} overdue`}
              tone={data.assignments.summary.overdueCount > 0 ? 'rose' : 'amber'}
              icon={<FileText className="h-5 w-5" aria-hidden="true" />}
            />
          </div>

          <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
            <section className="space-y-3 xl:col-span-2">
              <div className="flex items-center gap-2">
                <BookOpen className="h-4 w-4 text-blue-600" aria-hidden="true" />
                <h3 className="text-base font-semibold text-slate-900">Subject Progress</h3>
              </div>
              <DataTable
                columns={progressCols}
                rows={data.progress.bySubject}
                rowKey={(r) => r.subjectId}
                emptyTitle="No enrolled subjects yet"
                emptyDescription="Your subjects and chapter progress will appear once curriculum is configured for your class."
              />
            </section>

            <section className="space-y-3">
              <div className="flex items-center gap-2">
                <Lightbulb className="h-4 w-4 text-amber-600" aria-hidden="true" />
                <h3 className="text-base font-semibold text-slate-900">Recommendations</h3>
              </div>
              {data.recommendations.length === 0 ? (
                <EmptyState
                  title="No recommendations right now"
                  description="Recommendations appear automatically based on your real chapter progress, assignments, and attendance."
                />
              ) : (
                <ul className="space-y-2.5">
                  {data.recommendations.map((rec, idx) => (
                    <li
                      key={`${rec.type}-${idx}`}
                      className="rounded-xl border border-slate-200 bg-white p-3.5 text-xs"
                    >
                      <p className="font-semibold text-slate-900">{rec.title || rec.type}</p>
                      <p className="mt-1 text-slate-600">{rec.reason}</p>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <section className="rounded-xl border border-slate-200 bg-white p-5">
              <h3 className="text-sm font-semibold text-slate-900">Upcoming Exams & Deadlines</h3>
              {data.upcomingExams.assessments.length === 0 && data.assignments.pending.length === 0 ? (
                <p className="mt-3 text-xs text-slate-500">No upcoming exams or pending assignments.</p>
              ) : (
                <ul className="mt-3 divide-y divide-slate-100 text-xs">
                  {data.upcomingExams.assessments.slice(0, 5).map((ex) => (
                    <li key={ex.id} className="flex items-center justify-between gap-2 py-2.5">
                      <span className="font-medium text-slate-800">{ex.title}</span>
                      <StatusBadge label={`${ex.totalMarks} marks`} variant="info" />
                    </li>
                  ))}
                  {data.assignments.pending.slice(0, 5).map((asg) => (
                    <li key={asg.id} className="flex items-center justify-between gap-2 py-2.5">
                      <span className="font-medium text-slate-800">{asg.title}</span>
                      <StatusBadge
                        label={asg.isOverdue ? 'Overdue' : `Due ${new Date(asg.dueDate).toLocaleDateString()}`}
                        variant={asg.isOverdue ? 'danger' : 'warning'}
                      />
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="rounded-xl border border-slate-200 bg-white p-5">
              <div className="flex items-center gap-2">
                <Megaphone className="h-4 w-4 text-slate-500" aria-hidden="true" />
                <h3 className="text-sm font-semibold text-slate-900">Announcements</h3>
              </div>
              {data.announcements.length === 0 ? (
                <p className="mt-3 text-xs text-slate-500">No announcements published yet.</p>
              ) : (
                <ul className="mt-3 divide-y divide-slate-100 text-xs">
                  {data.announcements.slice(0, 5).map((ann) => (
                    <li key={ann.id} className="py-2.5">
                      <p className="font-semibold text-slate-900">{ann.title}</p>
                      <p className="mt-0.5 line-clamp-2 text-slate-600">{ann.body}</p>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        </>
      )}
    </div>
  );
}
