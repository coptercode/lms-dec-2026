import { useCallback, useEffect, useState } from 'react';
import {
  BookOpen,
  CalendarCheck,
  Download,
  FileSpreadsheet,
  GraduationCap,
  HardDrive,
  RefreshCw,
  Users,
} from 'lucide-react';
import { StatCard } from '../../components/ui/StatCard';
import { EmptyState, ErrorState, LoadingState } from '../../components/ui/StateViews';
import { useToast } from '../../components/ui/toastContext';
import { platformService, type SchoolRecord } from '../../services/platformService';
import {
  sa4Service,
  type SchoolReportSummary,
  type SchoolReportType,
} from '../../services/sa4Service';
import { extractApiError } from '../../services/subjectCatalogService';

const REPORT_EXPORTS: Array<{ type: SchoolReportType; label: string; description: string }> = [
  { type: 'students', label: 'Students Report', description: 'Student profiles, admission numbers, sections, and active status.' },
  { type: 'teachers', label: 'Teachers Report', description: 'Teacher profiles, employee codes, qualifications, and status.' },
  { type: 'enrollments', label: 'Enrollments Report', description: 'Class, section, class teacher, and enrolled student counts.' },
  { type: 'teacher-assignments', label: 'Teacher Assignments', description: 'Active subject-section teaching assignments by academic year.' },
  { type: 'curriculum', label: 'Curriculum Report', description: 'Board/class subjects, chapters, topics, learning objectives, and versions.' },
];

export function ReportsPage() {
  const { showToast } = useToast();
  const [schools, setSchools] = useState<SchoolRecord[]>([]);
  const [selectedSchoolId, setSelectedSchoolId] = useState('');
  const [summary, setSummary] = useState<SchoolReportSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [exportingKey, setExportingKey] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const loadSchools = async () => {
      try {
        const res = await platformService.listSchools({ page: 1, limit: 100 });
        if (!active) return;
        setSchools(res.items);
        if (res.items.length > 0) {
          setSelectedSchoolId((prev) => prev || res.items[0].id);
        } else {
          setLoading(false);
        }
      } catch (err) {
        if (active) {
          setError(extractApiError(err, 'Unable to load schools.'));
          setLoading(false);
        }
      }
    };
    void loadSchools();
    return () => {
      active = false;
    };
  }, []);

  const loadSummary = useCallback(async () => {
    if (!selectedSchoolId) return;
    setLoading(true);
    setError(null);
    try {
      const data = await sa4Service.getSchoolReportSummary(selectedSchoolId);
      setSummary(data);
    } catch (err) {
      setError(extractApiError(err, 'Unable to load school report summary.'));
    } finally {
      setLoading(false);
    }
  }, [selectedSchoolId]);

  useEffect(() => {
    void loadSummary();
  }, [loadSummary]);

  const handleExport = async (type: SchoolReportType, format: 'csv' | 'xlsx') => {
    if (!summary) return;
    const key = `${type}:${format}`;
    setExportingKey(key);
    try {
      await sa4Service.exportSchoolReport(summary.school.id, summary.school.code, type, format);
      showToast('success', `Downloaded ${type} report (${format.toUpperCase()}).`);
    } catch (err) {
      showToast('error', extractApiError(err, `Failed to export ${type} report.`));
    } finally {
      setExportingKey(null);
    }
  };

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">Platform Reports</h2>
          <p className="mt-1 text-sm text-slate-600">
            Generate live school summary metrics and export CSV or Excel (.xlsx) reports.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadSummary()}
          className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
          Refresh
        </button>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-4">
        <label className="block text-xs font-semibold uppercase tracking-wide text-slate-500">
          Select School
        </label>
        <select
          value={selectedSchoolId}
          onChange={(e) => setSelectedSchoolId(e.target.value)}
          className="mt-1.5 min-h-10 w-full max-w-md rounded-lg border border-slate-300 bg-white px-3 text-sm"
        >
          {schools.length === 0 ? (
            <option value="">No schools registered</option>
          ) : (
            schools.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} ({s.code})
              </option>
            ))
          )}
        </select>
      </div>

      {loading ? (
        <LoadingState message="Loading school report summary..." />
      ) : error ? (
        <ErrorState message={error} onRetry={() => void loadSummary()} />
      ) : !summary ? (
        <EmptyState
          title="No school selected"
          description="Register a school first to view summary metrics and download reports."
        />
      ) : (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard
              label="Students"
              value={summary.users.studentsTotal}
              subtitle={`${summary.users.studentsActive} active`}
              tone="blue"
              icon={<GraduationCap className="h-5 w-5" aria-hidden="true" />}
            />
            <StatCard
              label="Teachers & Parents"
              value={`${summary.users.teachersTotal} / ${summary.users.parentsTotal}`}
              subtitle={`${summary.users.teachersActive} active teacher(s)`}
              tone="emerald"
              icon={<Users className="h-5 w-5" aria-hidden="true" />}
            />
            <StatCard
              label="Subjects & Assessments"
              value={`${summary.academics.subjectsCount} / ${summary.academics.publishedAssessmentsCount}`}
              subtitle={`${summary.academics.classRoomsCount} classes · ${summary.academics.sectionsCount} sections`}
              tone="violet"
              icon={<BookOpen className="h-5 w-5" aria-hidden="true" />}
            />
            <StatCard
              label="Attendance Rate"
              value={`${summary.attendance.attendancePercentage}%`}
              subtitle={`${summary.attendance.totalRecords} record(s)`}
              tone="amber"
              icon={<CalendarCheck className="h-5 w-5" aria-hidden="true" />}
            />
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-4 text-xs text-slate-600">
            <span className="inline-flex items-center gap-1.5 font-medium text-slate-800">
              <HardDrive className="h-4 w-4 text-blue-600" aria-hidden="true" />
              Storage Used:
            </span>{' '}
            {(summary.storage.usedBytes / (1024 * 1024)).toFixed(2)} MB /{' '}
            {summary.storage.limitMb.toLocaleString()} MB
          </div>

          <section className="space-y-3">
            <h3 className="text-base font-semibold text-slate-900">Downloadable Reports</h3>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {REPORT_EXPORTS.map((rep) => (
                <div
                  key={rep.type}
                  className="flex flex-col justify-between gap-4 rounded-xl border border-slate-200 bg-white p-5 sm:flex-row sm:items-center"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <FileSpreadsheet className="h-4 w-4 text-blue-600" aria-hidden="true" />
                      <h4 className="text-sm font-semibold text-slate-900">{rep.label}</h4>
                    </div>
                    <p className="mt-1 text-xs text-slate-500">{rep.description}</p>
                  </div>
                  <div className="flex shrink-0 gap-2">
                    <button
                      type="button"
                      disabled={exportingKey !== null}
                      onClick={() => void handleExport(rep.type, 'csv')}
                      className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                    >
                      <Download className="h-3.5 w-3.5" aria-hidden="true" />
                      {exportingKey === `${rep.type}:csv` ? 'Exporting...' : 'CSV'}
                    </button>
                    <button
                      type="button"
                      disabled={exportingKey !== null}
                      onClick={() => void handleExport(rep.type, 'xlsx')}
                      className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
                    >
                      <Download className="h-3.5 w-3.5" aria-hidden="true" />
                      {exportingKey === `${rep.type}:xlsx` ? 'Exporting...' : 'XLSX'}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>

          <p className="text-xs text-slate-500">
            Note: Exports are generated with formula-injection neutralization and <code>nosniff</code>{' '}
            headers. Cross-school global aggregate CSV/XLSX exports (all schools/payments/AI usage)
            are not yet exposed by the backend.
          </p>
        </>
      )}
    </div>
  );
}
