import { useCallback, useEffect, useMemo, useState } from 'react';
import { ChevronDown, ChevronRight, RefreshCw, ShieldCheck } from 'lucide-react';
import { DataTable, type DataColumn } from '../../components/ui/DataTable';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { platformService, type SchoolRecord } from '../../services/platformService';
import { sa4Service, type DetailedAuditLogItem } from '../../services/sa4Service';
import { extractApiError } from '../../services/subjectCatalogService';

const PAGE_SIZE = 20;
const SENSITIVE_KEY_RE = /(password|token|secret|authorization|cookie|apikey|api_key|connectionstring)/i;

function redactMetadata(value: unknown): unknown {
  if (value === null || value === undefined) return value;
  if (Array.isArray(value)) return value.map(redactMetadata);
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = SENSITIVE_KEY_RE.test(k) ? '[REDACTED]' : redactMetadata(v);
    }
    return out;
  }
  return value;
}

export function AuditLogsPage() {
  const [schools, setSchools] = useState<SchoolRecord[]>([]);
  const [logs, setLogs] = useState<DetailedAuditLogItem[]>([]);
  const [totalItems, setTotalItems] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [page, setPage] = useState(1);
  const [schoolFilter, setSchoolFilter] = useState('');
  const [actionFilter, setActionFilter] = useState('');
  const [entityFilter, setEntityFilter] = useState('');
  const [dateFilter, setDateFilter] = useState('');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const loadSchools = async () => {
      try {
        const res = await platformService.listSchools({ page: 1, limit: 100 });
        setSchools(res.items);
      } catch {
        // Non-fatal
      }
    };
    void loadSchools();
  }, []);

  const loadLogs = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await sa4Service.listAuditLogs({
        page,
        limit: PAGE_SIZE,
        ...(schoolFilter ? { schoolId: schoolFilter } : {}),
        ...(actionFilter.trim() ? { action: actionFilter.trim() } : {}),
        ...(entityFilter.trim() ? { entityType: entityFilter.trim() } : {}),
      });
      setLogs(res.items);
      setTotalItems(res.pagination.total);
      setTotalPages(Math.max(1, res.pagination.totalPages));
    } catch (err) {
      setError(extractApiError(err, 'Unable to load audit logs.'));
    } finally {
      setLoading(false);
    }
  }, [page, schoolFilter, actionFilter, entityFilter]);

  useEffect(() => {
    void loadLogs();
  }, [loadLogs]);

  const schoolNameById = new Map(schools.map((s) => [s.id, `${s.name} (${s.code})`]));

  const visibleLogs = useMemo(() => {
    if (!dateFilter) return logs;
    return logs.filter((l) => l.createdAt.slice(0, 10) === dateFilter);
  }, [logs, dateFilter]);

  const columns: Array<DataColumn<DetailedAuditLogItem>> = [
    {
      key: 'expand',
      header: '',
      className: 'w-10',
      render: (l) => (
        <button
          type="button"
          onClick={() => setExpandedId((prev) => (prev === l.id ? null : l.id))}
          aria-expanded={expandedId === l.id}
          aria-label="Toggle metadata details"
          className="rounded p-1 text-slate-500 hover:bg-slate-100"
        >
          {expandedId === l.id ? (
            <ChevronDown className="h-4 w-4" aria-hidden="true" />
          ) : (
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          )}
        </button>
      ),
    },
    {
      key: 'action',
      header: 'Action & Entity',
      render: (l) => (
        <div>
          <p className="font-mono text-xs font-semibold text-slate-900">{l.action}</p>
          <p className="text-xs text-slate-500">
            {l.entityType}
            {l.entityId ? ` · ${l.entityId.slice(0, 8)}` : ''}
          </p>
          {expandedId === l.id && (
            <pre className="mt-2 max-w-xl overflow-x-auto rounded-lg border border-slate-200 bg-slate-50 p-2.5 font-mono text-[11px] text-slate-700">
              {JSON.stringify(redactMetadata(l.metadata || {}), null, 2)}
            </pre>
          )}
        </div>
      ),
    },
    {
      key: 'actor',
      header: 'Actor',
      render: (l) => (
        <div>
          <p className="text-xs font-medium text-slate-900">{l.user?.fullName || 'System'}</p>
          {l.user && (
            <StatusBadge label={l.user.role.replaceAll('_', ' ')} variant="neutral" className="mt-0.5" />
          )}
        </div>
      ),
    },
    {
      key: 'school',
      header: 'School',
      className: 'text-xs text-slate-600',
      render: (l) => (l.schoolId ? schoolNameById.get(l.schoolId) || l.schoolId.slice(0, 8) : 'Platform'),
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
          <h2 className="text-2xl font-bold text-slate-900">Security & Audit Logs</h2>
          <p className="mt-1 text-sm text-slate-600">
            Inspect authentication, authorization, and administrative actions with sensitive keys automatically redacted.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadLogs()}
          className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
          Refresh
        </button>
      </div>

      <div className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-2 lg:grid-cols-4">
        <select
          aria-label="Filter by school"
          value={schoolFilter}
          onChange={(e) => {
            setSchoolFilter(e.target.value);
            setPage(1);
          }}
          className="min-h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm"
        >
          <option value="">All schools</option>
          {schools.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name} ({s.code})
            </option>
          ))}
        </select>
        <input
          type="text"
          value={actionFilter}
          onChange={(e) => {
            setActionFilter(e.target.value);
            setPage(1);
          }}
          placeholder="Exact action (e.g. AUTH_LOGIN_SUCCESS)"
          className="min-h-10 rounded-lg border border-slate-300 px-3 font-mono text-xs"
        />
        <input
          type="text"
          value={entityFilter}
          onChange={(e) => {
            setEntityFilter(e.target.value);
            setPage(1);
          }}
          placeholder="Entity type (e.g. School)"
          className="min-h-10 rounded-lg border border-slate-300 px-3 text-sm"
        />
        <input
          type="date"
          aria-label="Filter current page by date"
          value={dateFilter}
          onChange={(e) => setDateFilter(e.target.value)}
          className="min-h-10 rounded-lg border border-slate-300 px-3 text-sm"
        />
      </div>

      <DataTable
        columns={columns}
        rows={visibleLogs}
        rowKey={(l) => l.id}
        loading={loading}
        loadingMessage="Loading audit logs..."
        error={error}
        onRetry={() => void loadLogs()}
        emptyTitle="No audit logs matched"
        emptyDescription="Try clearing the action, entity type, or date filter."
        page={page}
        totalPages={totalPages}
        totalItems={totalItems}
        onPageChange={setPage}
      />

      <p className="flex items-center gap-1.5 text-xs text-slate-500">
        <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
        Metadata keys matching password/token/secret/apiKey patterns are redacted in the UI. Date
        filter currently applies to the loaded page (backend date-range params are not yet implemented).
      </p>
    </div>
  );
}
