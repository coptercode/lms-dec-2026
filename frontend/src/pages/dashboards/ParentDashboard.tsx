import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CalendarCheck,
  ClipboardList,
  FileText,
  Megaphone,
  RefreshCw,
  TrendingUp,
  Users,
} from 'lucide-react';
import { StatCard } from '../../components/ui/StatCard';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { EmptyState, ErrorState, LoadingState } from '../../components/ui/StateViews';
import { dashboardService, type ParentDashboardData } from '../../services/dashboardService';
import { extractApiError } from '../../services/subjectCatalogService';

export function ParentDashboard() {
  const [data, setData] = useState<ParentDashboardData | null>(null);
  const [selectedChildId, setSelectedChildId] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await dashboardService.getParentDashboard();
      setData(res);
      setSelectedChildId((prev) =>
        prev && res.children.some((c) => c.student.id === prev)
          ? prev
          : res.children[0]?.student.id || ''
      );
    } catch (err) {
      setError(extractApiError(err, 'Unable to load parent dashboard.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const activeChild = data?.children.find((c) => c.student.id === selectedChildId) || data?.children[0] || null;

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">Parent Overview</h2>
          <p className="mt-1 text-sm text-slate-600">
            Monitor attendance, assessment results, chapter progress, and feedback for your linked children.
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
        <LoadingState message="Loading family dashboard..." />
      ) : error || !data ? (
        <ErrorState message={error || 'Unable to load parent dashboard.'} onRetry={() => void load()} />
      ) : data.children.length === 0 ? (
        <EmptyState
          icon={<Users className="h-5 w-5" aria-hidden="true" />}
          title="No linked children yet"
          description="Ask your school administrator to link your child’s student account to view attendance, marks, and teacher feedback."
        />
      ) : (
        <>
          {data.children.length > 1 && (
            <div className="flex flex-wrap gap-2">
              {data.children.map((child) => (
                <button
                  key={child.student.id}
                  type="button"
                  onClick={() => setSelectedChildId(child.student.id)}
                  className={`min-h-10 rounded-lg border px-4 py-2 text-sm font-medium transition-colors ${
                    child.student.id === activeChild?.student.id
                      ? 'border-amber-500 bg-amber-50 text-amber-900'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {child.student.fullName}
                </button>
              ))}
            </div>
          )}

          {activeChild && (
            <>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <StatCard
                  label="Attendance"
                  value={`${activeChild.attendance.summary.attendancePercentage}%`}
                  subtitle={`${activeChild.attendance.summary.totalDays} day(s) recorded`}
                  tone="emerald"
                  icon={<CalendarCheck className="h-5 w-5" aria-hidden="true" />}
                />
                <StatCard
                  label="Assessment Average"
                  value={`${activeChild.assessmentResults.summary.averagePercentage}%`}
                  subtitle={`${activeChild.assessmentResults.summary.gradedCount} graded result(s)`}
                  tone="blue"
                  icon={<ClipboardList className="h-5 w-5" aria-hidden="true" />}
                />
                <StatCard
                  label="Chapter Progress"
                  value={`${activeChild.progress.overall.completionPercentage}%`}
                  subtitle={`${activeChild.progress.overall.completedChapters} / ${activeChild.progress.overall.totalChapters} completed`}
                  tone="violet"
                  icon={<TrendingUp className="h-5 w-5" aria-hidden="true" />}
                />
                <StatCard
                  label="Pending Assignments"
                  value={activeChild.assignments.summary.pendingCount}
                  subtitle={`${activeChild.assignments.summary.overdueCount} overdue`}
                  tone={activeChild.assignments.summary.overdueCount > 0 ? 'rose' : 'amber'}
                  icon={<FileText className="h-5 w-5" aria-hidden="true" />}
                />
              </div>

              <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                <section className="rounded-xl border border-slate-200 bg-white p-5">
                  <div className="flex items-center gap-2">
                    <AlertTriangle className="h-4 w-4 text-amber-600" aria-hidden="true" />
                    <h3 className="text-sm font-semibold text-slate-900">Alerts</h3>
                  </div>
                  {activeChild.alerts.length === 0 ? (
                    <p className="mt-3 text-xs text-slate-500">No active alerts for {activeChild.student.fullName}.</p>
                  ) : (
                    <ul className="mt-3 space-y-2 text-xs">
                      {activeChild.alerts.map((al, idx) => (
                        <li key={`${al.type}-${idx}`} className="flex items-start justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-amber-900">
                          <span>{al.message}</span>
                          <StatusBadge label={al.type.replaceAll('_', ' ')} variant="warning" />
                        </li>
                      ))}
                    </ul>
                  )}
                </section>

                <section className="rounded-xl border border-slate-200 bg-white p-5">
                  <h3 className="text-sm font-semibold text-slate-900">Recent Teacher Feedback</h3>
                  {activeChild.teacherFeedback.length === 0 ? (
                    <p className="mt-3 text-xs text-slate-500">No published teacher feedback yet.</p>
                  ) : (
                    <ul className="mt-3 divide-y divide-slate-100 text-xs">
                      {activeChild.teacherFeedback.slice(0, 5).map((fb, idx) => (
                        <li key={idx} className="py-2.5">
                          <div className="flex items-center justify-between gap-2">
                            <StatusBadge label={fb.source} variant="info" />
                            {fb.marks !== undefined && fb.maxMarks !== undefined && (
                              <span className="font-semibold text-slate-800">
                                {fb.marks} / {fb.maxMarks}
                              </span>
                            )}
                          </div>
                          {fb.comment && <p className="mt-1 text-slate-700">{fb.comment}</p>}
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              </div>
            </>
          )}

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
        </>
      )}
    </div>
  );
}
