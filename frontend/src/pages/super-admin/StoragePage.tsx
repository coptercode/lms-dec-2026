import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Download,
  HardDrive,
  RefreshCw,
  Search,
  Trash2,
} from 'lucide-react';
import { DataTable, type DataColumn } from '../../components/ui/DataTable';
import { StatCard } from '../../components/ui/StatCard';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { useToast } from '../../components/ui/toastContext';
import { platformService, type SchoolRecord } from '../../services/platformService';
import { sa4Service, type StoredFileItem } from '../../services/sa4Service';
import { extractApiError } from '../../services/subjectCatalogService';

const PAGE_SIZE = 10;

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export function StoragePage() {
  const { showToast } = useToast();
  const [schools, setSchools] = useState<SchoolRecord[]>([]);
  const [selectedSchoolId, setSelectedSchoolId] = useState('');
  const [usedBytes, setUsedBytes] = useState(0);
  const [limitMb, setLimitMb] = useState(0);
  const [files, setFiles] = useState<StoredFileItem[]>([]);
  const [totalItems, setTotalItems] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [page, setPage] = useState(1);
  const [purposeFilter, setPurposeFilter] = useState('');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<StoredFileItem | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);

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

  const loadStorage = useCallback(async () => {
    if (!selectedSchoolId) return;
    setLoading(true);
    setError(null);
    try {
      const [summary, fileRes] = await Promise.all([
        sa4Service.getSchoolReportSummary(selectedSchoolId),
        sa4Service.listFiles({
          schoolId: selectedSchoolId,
          page,
          limit: PAGE_SIZE,
          ...(purposeFilter ? { purpose: purposeFilter } : {}),
        }),
      ]);
      setUsedBytes(summary.storage.usedBytes);
      setLimitMb(summary.storage.limitMb);
      setFiles(fileRes.items);
      setTotalItems(fileRes.pagination.total);
      setTotalPages(Math.max(1, fileRes.pagination.totalPages));
    } catch (err) {
      setError(extractApiError(err, 'Unable to load storage details.'));
    } finally {
      setLoading(false);
    }
  }, [selectedSchoolId, page, purposeFilter]);

  useEffect(() => {
    void loadStorage();
  }, [loadStorage]);

  const filteredFiles = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return files;
    return files.filter(
      (f) =>
        f.originalName.toLowerCase().includes(q) ||
        f.mimeType.toLowerCase().includes(q) ||
        f.purpose.toLowerCase().includes(q)
    );
  }, [files, search]);

  const limitBytes = limitMb * 1024 * 1024;
  const pct = limitBytes > 0 ? Math.min(100, Math.round((usedBytes / limitBytes) * 100)) : 0;

  const handleDownload = async (file: StoredFileItem) => {
    setDownloadingId(file.id);
    try {
      await sa4Service.downloadFile(file.id, file.originalName, selectedSchoolId);
    } catch (err) {
      showToast('error', extractApiError(err, 'Failed to download file.'));
    } finally {
      setDownloadingId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleteBusy(true);
    try {
      await sa4Service.deleteFile(deleteTarget.id, selectedSchoolId);
      showToast('success', `Deleted "${deleteTarget.originalName}".`);
      setDeleteTarget(null);
      await loadStorage();
    } catch (err) {
      showToast('error', extractApiError(err, 'Failed to delete file.'));
    } finally {
      setDeleteBusy(false);
    }
  };

  const columns: Array<DataColumn<StoredFileItem>> = [
    {
      key: 'name',
      header: 'File',
      render: (f) => (
        <div>
          <p className="font-medium text-slate-900">{f.originalName}</p>
          <p className="text-xs text-slate-500">{f.mimeType}</p>
        </div>
      ),
    },
    {
      key: 'purpose',
      header: 'Purpose',
      render: (f) => <StatusBadge label={f.purpose.replaceAll('_', ' ')} variant="info" />,
    },
    {
      key: 'size',
      header: 'Size',
      className: 'whitespace-nowrap text-xs font-medium text-slate-700',
      render: (f) => formatBytes(f.sizeBytes),
    },
    {
      key: 'created',
      header: 'Uploaded',
      className: 'whitespace-nowrap text-xs text-slate-500',
      render: (f) => new Date(f.createdAt).toLocaleString(),
    },
    {
      key: 'actions',
      header: 'Actions',
      headerClassName: 'text-right',
      className: 'whitespace-nowrap text-right',
      render: (f) => (
        <div className="inline-flex items-center gap-1.5">
          <button
            type="button"
            disabled={downloadingId === f.id}
            onClick={() => void handleDownload(f)}
            className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            Download
          </button>
          <button
            type="button"
            onClick={() => setDeleteTarget(f)}
            className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-xs font-medium text-rose-700 hover:bg-rose-100"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            Delete
          </button>
        </div>
      ),
    },
  ];

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">Storage Management</h2>
          <p className="mt-1 text-sm text-slate-600">
            Inspect school storage quotas, download stored files, and delete files with audit logging.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadStorage()}
          className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
          Refresh
        </button>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <StatCard
          label="Storage Used"
          value={formatBytes(usedBytes)}
          subtitle={`of ${limitMb.toLocaleString()} MB (${pct}%)`}
          tone={pct >= 90 ? 'rose' : pct >= 75 ? 'amber' : 'blue'}
          icon={<HardDrive className="h-5 w-5" aria-hidden="true" />}
        />
        <StatCard label="Files (Matching Filter)" value={totalItems} tone="slate" />
        <StatCard
          label="Quota Remaining"
          value={formatBytes(Math.max(0, limitBytes - usedBytes))}
          tone="emerald"
        />
      </div>

      {limitBytes > 0 && (
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-600">
            <span>School Storage Utilization</span>
            <span>{pct}%</span>
          </div>
          <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-slate-100">
            <div
              className={`h-full rounded-full ${
                pct >= 90 ? 'bg-rose-600' : pct >= 75 ? 'bg-amber-500' : 'bg-blue-600'
              }`}
              style={{ width: `${pct}%` }}
            />
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-3">
        <select
          aria-label="Select school"
          value={selectedSchoolId}
          onChange={(e) => {
            setSelectedSchoolId(e.target.value);
            setPage(1);
          }}
          className="min-h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm"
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
        <select
          aria-label="Filter by purpose"
          value={purposeFilter}
          onChange={(e) => {
            setPurposeFilter(e.target.value);
            setPage(1);
          }}
          className="min-h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm"
        >
          <option value="">All purposes</option>
          <option value="study_material">Study material</option>
          <option value="assignment_submission">Assignment submission</option>
          <option value="ai_video">AI video</option>
        </select>
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter this page by filename..."
            className="min-h-10 w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 text-sm"
          />
        </div>
      </div>

      <DataTable
        columns={columns}
        rows={filteredFiles}
        rowKey={(f) => f.id}
        loading={loading}
        loadingMessage="Loading stored files..."
        error={error}
        onRetry={() => void loadStorage()}
        emptyTitle="No uploaded files found"
        emptyDescription="Files uploaded to study materials or assignment submissions for this school will appear here."
        page={page}
        totalPages={totalPages}
        totalItems={totalItems}
        onPageChange={setPage}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Stored File?"
        message={`Permanently delete "${deleteTarget?.originalName || ''}" (${deleteTarget ? formatBytes(deleteTarget.sizeBytes) : ''}) from storage? This cannot be undone and may break references from linked materials or submissions.`}
        confirmLabel="Delete File"
        variant="danger"
        loading={deleteBusy}
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
