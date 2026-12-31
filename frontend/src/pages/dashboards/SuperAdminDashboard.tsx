import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  BookMarked,
  BookOpen,
  Building2,
  Cpu,
  CreditCard,
  FileSpreadsheet,
  HardDrive,
  IndianRupee,
  Layers,
  RefreshCw,
  Settings,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { StatCard } from '../../components/ui/StatCard';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { DataTable, type DataColumn } from '../../components/ui/DataTable';
import { ErrorState, LoadingState } from '../../components/ui/StateViews';
import {
  dashboardService,
  type AiTutorStatus,
  type AuditLogRow,
  type PlatformOverview,
  type SchoolSummaryRow,
} from '../../services/dashboardService';
import { extractApiError } from '../../services/subjectCatalogService';
import type { HealthResponse } from '../../types/auth';

export function SuperAdminDashboard() {
  const [overview, setOverview] = useState<PlatformOverview | null>(null);
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [aiStatus, setAiStatus] = useState<AiTutorStatus | null>(null);
  const [schools, setSchools] = useState<SchoolSummaryRow[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [ov, hl, ai, sch, logs] = await Promise.all([
        dashboardService.getPlatformOverview(),
        dashboardService.getHealth(),
        dashboardService.getAiTutorStatus().catch(() => null),
        dashboardService.listRecentSchools(5),
        dashboardService.listRecentAuditLogs(8),
      ]);
      setOverview(ov);
      setHealth(hl);
      setAiStatus(ai);
      setSchools(sch.items);
      setAuditLogs(logs.items);
    } catch (err) {
      setError(extractApiError(err, 'Failed to load platform dashboard data.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const schoolColumns: Array<DataColumn<SchoolSummaryRow>> = [
    {
      key: 'name',
      header: 'School',
      render: (s) => (
        <div>
          <p className="font-medium text-slate-900">{s.name}</p>
          <p className="font-mono text-xs text-slate-500">{s.code}</p>
        </div>
      ),
    },
    {
      key: 'board',
      header: 'Board',
      render: (s) => <span className="text-xs text-slate-700">{s.board?.name || '—'}</span>,
    },
    {
      key: 'limits',
      header: 'Quotas',
      render: (s) => (
        <span className="text-xs text-slate-600">
          {s.storageLimitMb} MB · {s.aiTokenLimit.toLocaleString()} AI tokens
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (s) => (
        <StatusBadge
          label={s.isActive ? 'Active' : 'Inactive'}
          variant={s.isActive ? 'success' : 'danger'}
        />
      ),
    },
  ];

  const auditColumns: Array<DataColumn<AuditLogRow>> = [
    {
      key: 'action',
      header: 'Action',
      render: (l) => (
        <div>
          <p className="font-mono text-xs font-semibold text-slate-800">{l.action}</p>
          <p className="text-xs text-slate-500">{l.entityType}</p>
        </div>
      ),
    },
    {
      key: 'actor',
      header: 'User',
      render: (l) => (
        <div>
          <p className="text-xs font-medium text-slate-800">{l.user?.fullName || 'System'}</p>
          <p className="text-[11px] text-slate-500">{l.user?.role || ''}</p>
        </div>
      ),
    },
    {
      key: 'time',
      header: 'Timestamp',
      className: 'whitespace-nowrap text-xs text-slate-500',
      render: (l) => new Date(l.createdAt).toLocaleString(),
    },
  ];

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">Platform Overview</h2>
          <p className="mt-1 text-sm text-slate-600">
            Live multi-school status, revenue totals, AI usage, and recent audit activity.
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
        <LoadingState message="Loading live platform metrics..." />
      ) : error || !overview ? (
        <ErrorState message={error || 'Unable to load overview.'} onRetry={() => void load()} />
      ) : (
        <>
          {/* KPI Cards */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard
              label="Registered Schools"
              value={overview.totalSchools}
              subtitle={`${overview.activeSchools} active school(s)`}
              tone="indigo"
              icon={<Building2 className="h-5 w-5" aria-hidden="true" />}
            />
            <StatCard
              label="Total Platform Users"
              value={overview.totalUsers}
              subtitle="Across active platform roles"
              tone="blue"
              icon={<Users className="h-5 w-5" aria-hidden="true" />}
            />
            <StatCard
              label="Recorded Revenue"
              value={overview.totalRevenue.toLocaleString(undefined, { maximumFractionDigits: 2 })}
              subtitle="Paid manual ledger entries"
              tone="emerald"
              icon={<IndianRupee className="h-5 w-5" aria-hidden="true" />}
            />
            <StatCard
              label="Monthly AI Tokens"
              value={overview.monthlyAiTokensUsed.toLocaleString()}
              subtitle="Current calendar month"
              tone="violet"
              icon={<Cpu className="h-5 w-5" aria-hidden="true" />}
            />
          </div>

          {/* System Health & Quick Actions */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs lg:col-span-2">
              <h3 className="text-sm font-semibold text-slate-900">Quick Actions</h3>
              <p className="mt-0.5 text-xs text-slate-500">
                Jump directly to implemented management pages.
              </p>
              <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                <Link
                  to="/super-admin/schools"
                  className="flex items-start gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5 transition-colors hover:border-indigo-300 hover:bg-indigo-50/50"
                >
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-indigo-600 text-white">
                    <Building2 className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <div>
                    <p className="text-sm font-semibold text-slate-900">Schools</p>
                    <p className="mt-0.5 text-xs text-slate-600">Register, edit, and manage tenants.</p>
                  </div>
                </Link>
                <Link
                  to="/super-admin/boards"
                  className="flex items-start gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5 transition-colors hover:border-amber-300 hover:bg-amber-50/50"
                >
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-amber-600 text-white">
                    <Layers className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <div>
                    <p className="text-sm font-semibold text-slate-900">Boards & Grades</p>
                    <p className="mt-0.5 text-xs text-slate-600">Configure boards and Classes 9–12.</p>
                  </div>
                </Link>
                <Link
                  to="/super-admin/subject-catalog"
                  className="flex items-start gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5 transition-colors hover:border-blue-300 hover:bg-blue-50/50"
                >
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-blue-600 text-white">
                    <BookOpen className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <div>
                    <p className="text-sm font-semibold text-slate-900">Subject Catalog</p>
                    <p className="mt-0.5 text-xs text-slate-600">Shared subjects & presets.</p>
                  </div>
                </Link>
                <Link
                  to="/super-admin/school-subjects"
                  className="flex items-start gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5 transition-colors hover:border-emerald-300 hover:bg-emerald-50/50"
                >
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-600 text-white">
                    <BookMarked className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <div>
                    <p className="text-sm font-semibold text-slate-900">School Subjects</p>
                    <p className="mt-0.5 text-xs text-slate-600">Enable or disable per school.</p>
                  </div>
                </Link>
                <Link
                  to="/super-admin/users"
                  className="flex items-start gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5 transition-colors hover:border-blue-300 hover:bg-blue-50/50"
                >
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-blue-700 text-white">
                    <Users className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <div>
                    <p className="text-sm font-semibold text-slate-900">Users</p>
                    <p className="mt-0.5 text-xs text-slate-600">4 active roles & activation tokens.</p>
                  </div>
                </Link>
                <Link
                  to="/super-admin/subscriptions"
                  className="flex items-start gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5 transition-colors hover:border-violet-300 hover:bg-violet-50/50"
                >
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-violet-600 text-white">
                    <CreditCard className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <div>
                    <p className="text-sm font-semibold text-slate-900">Subscriptions</p>
                    <p className="mt-0.5 text-xs text-slate-600">Plans, quotas, & assignments.</p>
                  </div>
                </Link>
                <Link
                  to="/super-admin/payments"
                  className="flex items-start gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5 transition-colors hover:border-emerald-300 hover:bg-emerald-50/50"
                >
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-700 text-white">
                    <IndianRupee className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <div>
                    <p className="text-sm font-semibold text-slate-900">Payments</p>
                    <p className="mt-0.5 text-xs text-slate-600">Manual payment ledger.</p>
                  </div>
                </Link>
                <Link
                  to="/super-admin/ai-usage"
                  className="flex items-start gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5 transition-colors hover:border-violet-300 hover:bg-violet-50/50"
                >
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-violet-700 text-white">
                    <Cpu className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <div>
                    <p className="text-sm font-semibold text-slate-900">AI Usage</p>
                    <p className="mt-0.5 text-xs text-slate-600">Providers & token quotas.</p>
                  </div>
                </Link>
                <Link
                  to="/super-admin/storage"
                  className="flex items-start gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5 transition-colors hover:border-blue-300 hover:bg-blue-50/50"
                >
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-sky-600 text-white">
                    <HardDrive className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <div>
                    <p className="text-sm font-semibold text-slate-900">Storage</p>
                    <p className="mt-0.5 text-xs text-slate-600">Quotas & stored files.</p>
                  </div>
                </Link>
                <Link
                  to="/super-admin/audit-logs"
                  className="flex items-start gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5 transition-colors hover:border-rose-300 hover:bg-rose-50/50"
                >
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-rose-600 text-white">
                    <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <div>
                    <p className="text-sm font-semibold text-slate-900">Audit Logs</p>
                    <p className="mt-0.5 text-xs text-slate-600">Security & action trail.</p>
                  </div>
                </Link>
                <Link
                  to="/super-admin/reports"
                  className="flex items-start gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5 transition-colors hover:border-emerald-300 hover:bg-emerald-50/50"
                >
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-teal-600 text-white">
                    <FileSpreadsheet className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <div>
                    <p className="text-sm font-semibold text-slate-900">Reports</p>
                    <p className="mt-0.5 text-xs text-slate-600">CSV & XLSX exports.</p>
                  </div>
                </Link>
                <Link
                  to="/super-admin/settings"
                  className="flex items-start gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5 transition-colors hover:border-slate-400 hover:bg-slate-100"
                >
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-700 text-white">
                    <Settings className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <div>
                    <p className="text-sm font-semibold text-slate-900">Platform Settings</p>
                    <p className="mt-0.5 text-xs text-slate-600">Manage global JSON keys.</p>
                  </div>
                </Link>
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
              <h3 className="text-sm font-semibold text-slate-900">Service Health</h3>
              <ul className="mt-4 space-y-3 text-sm">
                <li className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-2 text-slate-700">
                    <Activity className="h-4 w-4 text-slate-400" aria-hidden="true" />
                    Database
                  </span>
                  <StatusBadge
                    label={health?.database === 'connected' ? 'Connected' : 'Unavailable'}
                    variant={health?.database === 'connected' ? 'success' : 'danger'}
                  />
                </li>
                <li className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-2 text-slate-700">
                    <Cpu className="h-4 w-4 text-slate-400" aria-hidden="true" />
                    AI Tutor Provider
                  </span>
                  <StatusBadge
                    label={
                      aiStatus?.configured
                        ? aiStatus.provider || 'Configured'
                        : 'Not configured'
                    }
                    variant={aiStatus?.configured ? 'success' : 'warning'}
                  />
                </li>
                <li className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-2 text-slate-700">
                    <ShieldCheck className="h-4 w-4 text-slate-400" aria-hidden="true" />
                    API Status
                  </span>
                  <StatusBadge
                    label={health?.status === 'ok' ? 'Healthy' : 'Check logs'}
                    variant={health?.status === 'ok' ? 'success' : 'warning'}
                  />
                </li>
              </ul>
            </div>
          </div>

          {/* Tables */}
          <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
            <section className="space-y-3">
              <h3 className="text-base font-semibold text-slate-900">Recent Schools</h3>
              <DataTable
                columns={schoolColumns}
                rows={schools}
                rowKey={(s) => s.id}
                emptyTitle="No schools registered yet"
                emptyDescription="Registered schools will appear here automatically."
              />
            </section>
            <section className="space-y-3">
              <h3 className="text-base font-semibold text-slate-900">Recent Security & Audit Logs</h3>
              <DataTable
                columns={auditColumns}
                rows={auditLogs}
                rowKey={(l) => l.id}
                emptyTitle="No audit events yet"
                emptyDescription="Security, authentication, and administrative actions are logged here."
              />
            </section>
          </div>
        </>
      )}
    </div>
  );
}
