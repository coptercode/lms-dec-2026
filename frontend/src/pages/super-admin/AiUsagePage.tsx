import { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertCircle, Cpu, RefreshCw, Search, Video } from 'lucide-react';
import { DataTable, type DataColumn } from '../../components/ui/DataTable';
import { StatCard } from '../../components/ui/StatCard';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { dashboardService, type AiTutorStatus } from '../../services/dashboardService';
import { platformService, type SchoolRecord } from '../../services/platformService';
import {
  sa4Service,
  type AiVideoCapabilities,
  type SchoolMonthlyAiUsage,
} from '../../services/sa4Service';
import { extractApiError } from '../../services/subjectCatalogService';

interface SchoolAiRow {
  school: SchoolRecord;
  usage: SchoolMonthlyAiUsage | null;
  error: boolean;
}

const PAGE_SIZE = 10;

export function AiUsagePage() {
  const [tutorStatus, setTutorStatus] = useState<AiTutorStatus | null>(null);
  const [videoCaps, setVideoCaps] = useState<AiVideoCapabilities | null>(null);
  const [monthlyTotal, setMonthlyTotal] = useState(0);
  const [rows, setRows] = useState<SchoolAiRow[]>([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'high' | 'normal'>('all');
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [statusRes, videoRes, overviewRes, schoolsRes] = await Promise.all([
        sa4Service.getAiTutorStatus().catch(() => null),
        sa4Service.getAiVideoCapabilities().catch(() => null),
        dashboardService.getPlatformOverview(),
        platformService.listSchools({ page: 1, limit: 100 }),
      ]);
      setTutorStatus(statusRes);
      setVideoCaps(videoRes);
      setMonthlyTotal(overviewRes.monthlyAiTokensUsed);

      const perSchool = await Promise.all(
        schoolsRes.items.map(async (school): Promise<SchoolAiRow> => {
          try {
            const usage = await sa4Service.getSchoolAiUsage(school.id);
            return { school, usage, error: false };
          } catch {
            return { school, usage: null, error: true };
          }
        })
      );
      setRows(perSchool);
    } catch (err) {
      setError(extractApiError(err, 'Unable to load AI usage data.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      const used = r.usage?.tokensUsedThisMonth ?? 0;
      const limit = r.usage?.aiTokenLimit ?? r.school.aiTokenLimit;
      const pct = limit > 0 ? (used / limit) * 100 : 0;
      if (statusFilter === 'high' && pct < 75) return false;
      if (statusFilter === 'normal' && pct >= 75) return false;
      if (!q) return true;
      return (
        r.school.name.toLowerCase().includes(q) ||
        r.school.code.toLowerCase().includes(q)
      );
    });
  }, [rows, search, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paged = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const videoScriptConfigured = Boolean(videoCaps?.scriptGenerator?.configured);
  const videoRendererConfigured = Boolean(videoCaps?.videoRenderer?.configured || videoCaps?.configured);

  const columns: Array<DataColumn<SchoolAiRow>> = [
    {
      key: 'school',
      header: 'School',
      render: (r) => (
        <div>
          <p className="font-medium text-slate-900">{r.school.name}</p>
          <p className="font-mono text-xs text-slate-500">{r.school.code}</p>
        </div>
      ),
    },
    {
      key: 'used',
      header: 'Used (This Month)',
      className: 'whitespace-nowrap tabular-nums text-slate-800',
      render: (r) => (r.usage ? r.usage.tokensUsedThisMonth.toLocaleString() : r.error ? 'Error' : '—'),
    },
    {
      key: 'limit',
      header: 'Monthly Quota',
      className: 'whitespace-nowrap tabular-nums text-slate-600',
      render: (r) => (r.usage ? r.usage.aiTokenLimit : r.school.aiTokenLimit).toLocaleString(),
    },
    {
      key: 'utilization',
      header: 'Utilization',
      render: (r) => {
        if (!r.usage) return <StatusBadge label="Unavailable" variant="neutral" />;
        const pct =
          r.usage.aiTokenLimit > 0
            ? Math.min(100, Math.round((r.usage.tokensUsedThisMonth / r.usage.aiTokenLimit) * 100))
            : 0;
        return (
          <div className="flex items-center gap-2">
            <div className="h-2 w-28 overflow-hidden rounded-full bg-slate-100">
              <div
                className={`h-full rounded-full ${
                  pct >= 90 ? 'bg-rose-600' : pct >= 75 ? 'bg-amber-500' : 'bg-violet-600'
                }`}
                style={{ width: `${pct}%` }}
              />
            </div>
            <span className="text-xs font-medium text-slate-700">{pct}%</span>
          </div>
        );
      },
    },
    {
      key: 'remaining',
      header: 'Remaining',
      className: 'whitespace-nowrap text-xs tabular-nums text-slate-600',
      render: (r) => (r.usage ? r.usage.remainingTokens.toLocaleString() : '—'),
    },
  ];

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">AI Usage Monitoring</h2>
          <p className="mt-1 text-sm text-slate-600">
            Track live provider configuration status and monthly token quotas per school.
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

      {/* Honest Provider Status Banner */}
      {!tutorStatus?.configured && !loading && (
        <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <p>
            <strong>AI Provider Not Configured:</strong> Set LLM credentials (
            <code>GEMINI_API_KEY</code> or <code>OPENAI_API_KEY</code>) in the backend environment
            to enable live AI Tutor responses. Usage counts below reflect actual recorded tokens only.
          </p>
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Monthly Tokens Used"
          value={monthlyTotal.toLocaleString()}
          subtitle="Platform total (current month)"
          tone="violet"
          icon={<Cpu className="h-5 w-5" aria-hidden="true" />}
        />
        <StatCard
          label="AI Tutor Provider"
          value={tutorStatus?.configured ? tutorStatus.provider || 'Active' : 'Not configured'}
          subtitle={tutorStatus?.model || 'No model active'}
          tone={tutorStatus?.configured ? 'emerald' : 'amber'}
        />
        <StatCard
          label="Video Renderer"
          value={videoRendererConfigured ? videoCaps?.videoRenderer?.provider || 'Active' : 'Not configured'}
          subtitle={videoScriptConfigured ? 'Script LLM ready' : 'Script LLM unconfigured'}
          tone={videoRendererConfigured ? 'emerald' : 'amber'}
          icon={<Video className="h-5 w-5" aria-hidden="true" />}
        />
        <StatCard
          label="Schools Tracked"
          value={rows.length}
          subtitle="Current month quotas"
          tone="blue"
        />
      </div>

      <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:flex-row">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
          <input
            type="search"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search by school name or code..."
            className="min-h-10 w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 text-sm"
          />
        </div>
        <select
          aria-label="Filter by utilization"
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value as 'all' | 'high' | 'normal');
            setPage(1);
          }}
          className="min-h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm"
        >
          <option value="all">All utilization levels</option>
          <option value="high">High usage (&ge; 75%)</option>
          <option value="normal">Normal (&lt; 75%)</option>
        </select>
      </div>

      <DataTable
        columns={columns}
        rows={paged}
        rowKey={(r) => r.school.id}
        loading={loading}
        loadingMessage="Loading school AI quotas..."
        error={error}
        onRetry={() => void load()}
        emptyTitle="No schools found"
        emptyDescription="Registered schools and their monthly AI token usage appear here."
        page={safePage}
        totalPages={totalPages}
        totalItems={filtered.length}
        onPageChange={setPage}
      />

      <p className="text-xs text-slate-500">
        Note: Historical multi-month AI usage trends and per-feature request logs are not yet
        exposed by a dedicated backend endpoint.
      </p>
    </div>
  );
}
