import { useCallback, useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, RefreshCw, Trash2, XCircle } from 'lucide-react';
import { DataTable, type DataColumn } from '../../components/ui/DataTable';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { useToast } from '../../components/ui/toastContext';
import { platformService, type SchoolRecord } from '../../services/platformService';
import { adminService, type AiVideoRecord, type StudyMaterialRecord } from '../../services/adminService';
import { extractApiError } from '../../services/subjectCatalogService';

export function ContentPage() {
  const { showToast } = useToast();
  const [tab, setTab] = useState<'materials' | 'videos'>('materials');
  const [schools, setSchools] = useState<SchoolRecord[]>([]);
  const [schoolId, setSchoolId] = useState('');
  const [materials, setMaterials] = useState<StudyMaterialRecord[]>([]);
  const [videos, setVideos] = useState<AiVideoRecord[]>([]);
  const [caps, setCaps] = useState<Record<string, unknown> | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    void platformService
      .listSchools({ page: 1, limit: 100 })
      .then((res) => {
        setSchools(res.items);
        if (res.items.length > 0 && !schoolId) setSchoolId(res.items[0].id);
      })
      .catch(() => {});
    void adminService.getAiVideoCapabilities().then(setCaps).catch(() => {});
  }, [schoolId]);

  const loadData = useCallback(async () => {
    if (!schoolId) return;
    setLoading(true);
    try {
      const [m, v] = await Promise.all([
        adminService.listMaterials({ schoolId, page: 1, limit: 50 }),
        adminService.listAiVideos({ schoolId, page: 1, limit: 50 }),
      ]);
      setMaterials(m.items);
      setVideos(v.items);
    } catch (err) {
      showToast('error', extractApiError(err, 'Failed to load learning content.'));
    } finally {
      setLoading(false);
    }
  }, [schoolId, showToast]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const matCols: Array<DataColumn<StudyMaterialRecord>> = [
    {
      key: 'title',
      header: 'Material',
      render: (m) => (
        <div>
          <p className="font-medium text-slate-900">{m.title}</p>
          <p className="text-xs text-slate-500">
            {m.topic?.chapter?.subject?.name} · {m.topic?.title}
          </p>
        </div>
      ),
    },
    { key: 'type', header: 'Type', className: 'uppercase text-xs text-slate-600', render: (m) => m.type },
    {
      key: 'status',
      header: 'Status',
      render: (m) => (
        <StatusBadge
          label={m.status}
          variant={m.status === 'published' ? 'success' : m.status === 'archived' ? 'warning' : 'neutral'}
        />
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      headerClassName: 'text-right',
      className: 'whitespace-nowrap text-right',
      render: (m) => (
        <div className="inline-flex gap-1.5">
          {m.status !== 'published' && (
            <button
              type="button"
              onClick={async () => {
                await adminService.publishMaterial(m.id, schoolId);
                showToast('success', 'Material published.');
                await loadData();
              }}
              className="rounded-lg border border-emerald-200 bg-emerald-50 px-2 py-1 text-xs font-medium text-emerald-700"
            >
              Publish
            </button>
          )}
          {m.status !== 'archived' && (
            <button
              type="button"
              onClick={async () => {
                await adminService.archiveMaterial(m.id, schoolId);
                showToast('info', 'Material archived.');
                await loadData();
              }}
              className="rounded-lg border border-amber-200 bg-amber-50 px-2 py-1 text-xs font-medium text-amber-700"
            >
              Archive
            </button>
          )}
          <button
            type="button"
            onClick={async () => {
              await adminService.deleteMaterial(m.id, schoolId);
              showToast('success', 'Material deleted.');
              await loadData();
            }}
            className="rounded-lg border border-rose-200 bg-rose-50 px-2 py-1 text-xs text-rose-700"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      ),
    },
  ];

  const vidCols: Array<DataColumn<AiVideoRecord>> = [
    {
      key: 'title',
      header: 'Video',
      render: (v) => (
        <div>
          <p className="font-medium text-slate-900">{v.title}</p>
          <p className="text-xs text-slate-500">
            {v.topic?.title || '—'} · Job: {v.jobStatus}
          </p>
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (v) => (
        <StatusBadge
          label={v.status}
          variant={v.status === 'published' ? 'success' : v.status === 'approved' ? 'info' : v.status === 'rejected' ? 'danger' : 'neutral'}
        />
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      headerClassName: 'text-right',
      className: 'whitespace-nowrap text-right',
      render: (v) => (
        <div className="inline-flex gap-1.5">
          {v.status === 'draft' && (
            <>
              <button
                type="button"
                onClick={async () => {
                  try {
                    await adminService.approveAiVideo(v.id, schoolId);
                    showToast('success', 'Video approved.');
                    await loadData();
                  } catch (err) {
                    showToast('error', extractApiError(err, 'Cannot approve video.'));
                  }
                }}
                className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2 py-1 text-xs font-medium text-emerald-700"
              >
                <CheckCircle2 className="h-3.5 w-3.5" /> Approve
              </button>
              <button
                type="button"
                onClick={async () => {
                  const reason = window.prompt('Reason for rejecting this video (min 3 chars):');
                  if (!reason || reason.trim().length < 3) return;
                  try {
                    await adminService.rejectAiVideo(v.id, schoolId, reason.trim());
                    showToast('info', 'Video rejected.');
                    await loadData();
                  } catch (err) {
                    showToast('error', extractApiError(err, 'Failed to reject video.'));
                  }
                }}
                className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2 py-1 text-xs font-medium text-rose-700"
              >
                <XCircle className="h-3.5 w-3.5" /> Reject
              </button>
            </>
          )}
          {v.status === 'approved' && (
            <button
              type="button"
              onClick={async () => {
                await adminService.publishAiVideo(v.id, schoolId, true);
                showToast('success', 'Video published.');
                await loadData();
              }}
              className="rounded-lg border border-blue-200 bg-blue-50 px-2 py-1 text-xs font-medium text-blue-700"
            >
              Publish
            </button>
          )}
          <button
            type="button"
            onClick={async () => {
              await adminService.deleteAiVideo(v.id, schoolId);
              showToast('success', 'Video deleted.');
              await loadData();
            }}
            className="rounded-lg border border-rose-200 bg-rose-50 px-2 py-1 text-xs text-rose-700"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      ),
    },
  ];

  const videoProviderConfigured = Boolean(
    (caps?.videoProvider as { configured?: boolean } | undefined)?.configured
  );

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">Videos & Learning Materials</h2>
          <p className="mt-1 text-sm text-slate-600">
            Review, publish, archive, and manage study materials and AI concept videos.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <select aria-label="Select school" value={schoolId} onChange={(e) => setSchoolId(e.target.value)} className="min-h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm">
            <option value="">Select school...</option>
            {schools.map((s) => <option key={s.id} value={s.id}>{s.name} ({s.code})</option>)}
          </select>
          <button type="button" onClick={() => void loadData()} className="inline-flex min-h-10 items-center rounded-lg border border-slate-300 bg-white px-3">
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {!videoProviderConfigured && (
        <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <p>
            AI video rendering provider is <strong>not configured</strong> in backend environment variables.
            No fake videos are generated; requests to render or generate scripts honestly return HTTP 503 until configured.
          </p>
        </div>
      )}

      <div className="flex gap-2 border-b border-slate-200 pb-2">
        <button type="button" onClick={() => setTab('materials')} className={`min-h-9 rounded-lg px-3.5 text-sm font-medium ${tab === 'materials' ? 'bg-blue-600 text-white' : 'border border-slate-200 bg-white text-slate-700'}`}>
          Learning Materials ({materials.length})
        </button>
        <button type="button" onClick={() => setTab('videos')} className={`min-h-9 rounded-lg px-3.5 text-sm font-medium ${tab === 'videos' ? 'bg-blue-600 text-white' : 'border border-slate-200 bg-white text-slate-700'}`}>
          AI Concept Videos ({videos.length})
        </button>
      </div>

      {!schoolId ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500">
          Select a school to manage its learning materials and videos.
        </div>
      ) : tab === 'materials' ? (
        <DataTable columns={matCols} rows={materials} rowKey={(m) => m.id} loading={loading} emptyTitle="No study materials uploaded yet" emptyDescription="Uploaded materials from Faculty and Admin appear here." />
      ) : (
        <DataTable columns={vidCols} rows={videos} rowKey={(v) => v.id} loading={loading} emptyTitle="No AI videos created yet" emptyDescription="Concept video requests and approvals appear here." />
      )}
    </div>
  );
}
