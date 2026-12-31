import { useCallback, useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, Download, Loader2, RefreshCw, Upload } from 'lucide-react';
import { DataTable, type DataColumn } from '../../components/ui/DataTable';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { useToast } from '../../components/ui/toastContext';
import { platformService, type SchoolRecord } from '../../services/platformService';
import { adminService, type ImportJobRecord, type ImportPreviewResult } from '../../services/adminService';
import { extractApiError } from '../../services/subjectCatalogService';

type ImportKind = 'curriculum' | 'students' | 'teachers' | 'parents';

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const idx = result.indexOf(',');
      resolve(idx >= 0 ? result.slice(idx + 1) : result);
    };
    reader.onerror = () => reject(new Error('Failed to read file'));
    reader.readAsDataURL(file);
  });
}

export function ImportsPage() {
  const { showToast } = useToast();
  const [schools, setSchools] = useState<SchoolRecord[]>([]);
  const [schoolId, setSchoolId] = useState('');
  const [importType, setImportType] = useState<ImportKind>('students');
  const [isGlobal, setIsGlobal] = useState(false);
  const [format, setFormat] = useState<'csv' | 'xlsx' | 'json'>('csv');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [jsonText, setJsonText] = useState('');
  const [preview, setPreview] = useState<ImportPreviewResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [jobs, setJobs] = useState<ImportJobRecord[]>([]);
  const [jobsLoading, setJobsLoading] = useState(true);
  const [jobsPage, setJobsPage] = useState(1);
  const [jobsTotal, setJobsTotal] = useState(0);
  const [jobsTotalPages, setJobsTotalPages] = useState(1);

  useEffect(() => {
    void platformService
      .listSchools({ page: 1, limit: 100 })
      .then((res) => {
        setSchools(res.items);
        if (res.items.length > 0 && !schoolId) setSchoolId(res.items[0].id);
      })
      .catch(() => {});
  }, [schoolId]);

  const loadJobs = useCallback(async () => {
    setJobsLoading(true);
    try {
      const res = await adminService.listImportJobs({
        page: jobsPage,
        limit: 10,
        ...(schoolId ? { schoolId } : {}),
      });
      setJobs(res.items);
      setJobsTotal(res.pagination.total);
      setJobsTotalPages(Math.max(1, res.pagination.totalPages));
    } catch {
      // Ignore quietly here
    } finally {
      setJobsLoading(false);
    }
  }, [jobsPage, schoolId]);

  useEffect(() => {
    void loadJobs();
  }, [loadJobs]);

  const buildPayload = async (): Promise<Record<string, unknown> | null> => {
    const useGlobal = importType === 'curriculum' && isGlobal;
    if (!useGlobal && !schoolId) {
      setError('Select a school before running this import.');
      return null;
    }
    const base: Record<string, unknown> = {
      format,
      ...(useGlobal ? { isGlobal: true } : { schoolId }),
    };
    if (format === 'json') {
      try {
        const rows = JSON.parse(jsonText);
        if (!Array.isArray(rows)) throw new Error('Expected array');
        return { ...base, rows };
      } catch {
        setError('JSON input must be a valid array of row objects.');
        return null;
      }
    }
    if (!selectedFile) {
      setError(`Please choose a .${format} file.`);
      return null;
    }
    const contentBase64 = await fileToBase64(selectedFile);
    return { ...base, fileName: selectedFile.name, contentBase64 };
  };

  const runAction = async (commit: boolean) => {
    setError(null);
    const payload = await buildPayload();
    if (!payload) return;
    setBusy(true);
    try {
      const res = commit
        ? await adminService.commitImport(importType, payload)
        : await adminService.previewImport(importType, payload);
      setPreview(res);
      if (commit) {
        showToast(
          'success',
          `Import committed: ${res.createdCount ?? 0} created, ${res.skippedCount ?? 0} skipped.`
        );
        await loadJobs();
      }
    } catch (err) {
      setError(extractApiError(err, commit ? 'Import commit failed.' : 'Import preview failed.'));
    } finally {
      setBusy(false);
    }
  };

  const jobCols: Array<DataColumn<ImportJobRecord>> = [
    {
      key: 'type',
      header: 'Type',
      render: (j) => <span className="font-medium capitalize text-slate-900">{j.importType}</span>,
    },
    { key: 'format', header: 'Format', className: 'uppercase text-xs text-slate-600', render: (j) => j.format },
    { key: 'file', header: 'File', className: 'text-xs text-slate-600', render: (j) => j.fileName || 'JSON' },
    {
      key: 'status',
      header: 'Status',
      render: (j) => (
        <StatusBadge
          label={j.status}
          variant={j.status === 'completed' ? 'success' : j.status === 'failed' ? 'danger' : 'info'}
        />
      ),
    },
    {
      key: 'counts',
      header: 'Counts',
      className: 'text-xs text-slate-700',
      render: (j) => `${j.createdCount} created · ${j.skippedCount} skipped · ${j.errorCount} err`,
    },
    {
      key: 'date',
      header: 'Date',
      className: 'whitespace-nowrap text-xs text-slate-500',
      render: (j) => new Date(j.createdAt).toLocaleString(),
    },
  ];

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">Bulk Data Imports</h2>
          <p className="mt-1 text-sm text-slate-600">
            Upload validated CSV, Excel (.xlsx), or JSON files with zero-write preview and atomic commits.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => void adminService.downloadImportTemplate(importType, 'csv')}
            className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            CSV Template
          </button>
          <button
            type="button"
            onClick={() => void adminService.downloadImportTemplate(importType, 'xlsx')}
            className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            Excel Template
          </button>
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label className="block text-xs font-medium text-slate-700">Import Type</label>
            <select
              value={importType}
              onChange={(e) => {
                setImportType(e.target.value as ImportKind);
                setPreview(null);
              }}
              className="mt-1 min-h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
            >
              <option value="students">Students</option>
              <option value="teachers">Faculty</option>
              <option value="parents">Parents</option>
              <option value="curriculum">Curriculum</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700">Format</label>
            <select
              value={format}
              onChange={(e) => {
                setFormat(e.target.value as 'csv' | 'xlsx' | 'json');
                setPreview(null);
              }}
              className="mt-1 min-h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
            >
              <option value="csv">CSV</option>
              <option value="xlsx">Excel (.xlsx)</option>
              <option value="json">JSON</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700">Target School</label>
            <select
              disabled={importType === 'curriculum' && isGlobal}
              value={schoolId}
              onChange={(e) => setSchoolId(e.target.value)}
              className="mt-1 min-h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm disabled:opacity-50"
            >
              <option value="">Select school...</option>
              {schools.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.code})
                </option>
              ))}
            </select>
          </div>
          {importType === 'curriculum' && (
            <label className="flex items-center gap-2 pt-6 text-sm text-slate-700">
              <input
                type="checkbox"
                checked={isGlobal}
                onChange={(e) => setIsGlobal(e.target.checked)}
              />
              Global board curriculum
            </label>
          )}
        </div>

        {format === 'json' ? (
          <div>
            <label className="block text-xs font-medium text-slate-700">JSON Rows Array</label>
            <textarea
              rows={6}
              value={jsonText}
              onChange={(e) => setJsonText(e.target.value)}
              placeholder='[{"fullName":"...","email":"..."}]'
              className="mt-1 w-full rounded-lg border border-slate-300 p-3 font-mono text-xs"
            />
          </div>
        ) : (
          <div>
            <label className="block text-xs font-medium text-slate-700">Choose .{format} File</label>
            <input
              type="file"
              accept={format === 'csv' ? '.csv,text/csv' : '.xlsx'}
              onChange={(e) => {
                setSelectedFile(e.target.files?.[0] || null);
                setPreview(null);
              }}
              className="mt-1 block w-full text-sm text-slate-700 file:mr-4 file:rounded-lg file:border-0 file:bg-blue-50 file:px-4 file:py-2 file:text-xs file:font-semibold file:text-blue-700"
            />
          </div>
        )}

        {error && (
          <div className="flex items-center gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
            <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        {preview && (
          <div
            className={`rounded-xl border p-4 text-xs ${
              preview.valid
                ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                : 'border-amber-200 bg-amber-50 text-amber-900'
            }`}
          >
            <div className="flex items-center gap-2 font-semibold">
              {preview.valid ? (
                <CheckCircle2 className="h-4 w-4 text-emerald-600" aria-hidden="true" />
              ) : (
                <AlertCircle className="h-4 w-4 text-amber-600" aria-hidden="true" />
              )}
              <span>
                {preview.createdCount !== undefined
                  ? `Committed: ${preview.createdCount} created, ${preview.skippedCount ?? 0} skipped`
                  : `Preview: ${preview.validRows}/${preview.totalRows} valid, ${preview.wouldCreate ?? 0} would create, ${preview.errors.length} error(s)`}
              </span>
            </div>
            {preview.errors.length > 0 && (
              <ul className="mt-2 list-disc space-y-0.5 pl-5">
                {preview.errors.slice(0, 15).map((e, idx) => (
                  <li key={idx}>
                    Row {e.row ?? '?'} [{e.code || e.field}]: {e.message}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => void runAction(false)}
            className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
          >
            {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
            Preview (Zero Writes)
          </button>
          <button
            type="button"
            disabled={busy || !preview?.valid}
            onClick={() => void runAction(true)}
            className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
          >
            <Upload className="h-4 w-4" aria-hidden="true" />
            Commit Atomically
          </button>
        </div>
      </div>

      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-base font-semibold text-slate-900">Import History</h3>
          <button
            type="button"
            onClick={() => void loadJobs()}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${jobsLoading ? 'animate-spin' : ''}`} aria-hidden="true" />
            Refresh
          </button>
        </div>
        <DataTable
          columns={jobCols}
          rows={jobs}
          rowKey={(j) => j.id}
          loading={jobsLoading}
          emptyTitle="No import jobs recorded yet"
          emptyDescription="Previewed and committed imports appear here."
          page={jobsPage}
          totalPages={jobsTotalPages}
          totalItems={jobsTotal}
          onPageChange={setJobsPage}
        />
      </div>
    </div>
  );
}
