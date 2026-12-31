import { useCallback, useEffect, useState } from 'react';
import {
  Building2,
  Edit3,
  Eye,
  Loader2,
  Plus,
  RefreshCw,
  Search,
} from 'lucide-react';
import { DataTable, type DataColumn } from '../../components/ui/DataTable';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { Modal } from '../../components/ui/Modal';
import { StatCard } from '../../components/ui/StatCard';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { useToast } from '../../components/ui/toastContext';
import { platformService, type SchoolRecord } from '../../services/platformService';
import { extractApiError } from '../../services/subjectCatalogService';
import type { BoardWithGrades } from '../../types/subjectCatalog';

const PAGE_SIZE = 10;

export function SchoolsPage() {
  const { showToast } = useToast();
  const [schools, setSchools] = useState<SchoolRecord[]>([]);
  const [boards, setBoards] = useState<BoardWithGrades[]>([]);
  const [totalItems, setTotalItems] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [boardFilter, setBoardFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState<'' | 'true' | 'false'>('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Create / Edit modal
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<SchoolRecord | null>(null);
  const [formName, setFormName] = useState('');
  const [formCode, setFormCode] = useState('');
  const [formBoardId, setFormBoardId] = useState('');
  const [formAddress, setFormAddress] = useState('');
  const [formPhone, setFormPhone] = useState('');
  const [formStorageMb, setFormStorageMb] = useState('1024');
  const [formAiLimit, setFormAiLimit] = useState('100000');
  const [formError, setFormError] = useState<string | null>(null);
  const [formBusy, setFormBusy] = useState(false);

  // View details modal
  const [detailSchool, setDetailSchool] = useState<SchoolRecord | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailOpen, setDetailOpen] = useState(false);

  // Status toggle confirmation
  const [statusTarget, setStatusTarget] = useState<SchoolRecord | null>(null);
  const [statusBusy, setStatusBusy] = useState(false);

  const loadBoards = useCallback(async () => {
    try {
      const list = await platformService.listBoards();
      setBoards(list);
    } catch {
      // Board dropdown falls back gracefully; schools error banner handles primary failure
    }
  }, []);

  const loadSchools = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await platformService.listSchools({
        page,
        limit: PAGE_SIZE,
        ...(search.trim() ? { search: search.trim() } : {}),
        ...(boardFilter ? { boardId: boardFilter } : {}),
        ...(statusFilter ? { isActive: statusFilter } : {}),
      });
      setSchools(res.items);
      setTotalItems(res.pagination.total);
      setTotalPages(Math.max(1, res.pagination.totalPages));
    } catch (err) {
      setError(extractApiError(err, 'Unable to load schools.'));
    } finally {
      setLoading(false);
    }
  }, [page, search, boardFilter, statusFilter]);

  useEffect(() => {
    void loadBoards();
  }, [loadBoards]);

  useEffect(() => {
    void loadSchools();
  }, [loadSchools]);

  const activeBoards = boards.filter((b) => b.isActive);

  const openCreate = () => {
    setEditing(null);
    setFormName('');
    setFormCode('');
    setFormBoardId(activeBoards[0]?.id || '');
    setFormAddress('');
    setFormPhone('');
    setFormStorageMb('1024');
    setFormAiLimit('100000');
    setFormError(null);
    setFormOpen(true);
  };

  const openEdit = (school: SchoolRecord) => {
    setEditing(school);
    setFormName(school.name);
    setFormCode(school.code);
    setFormBoardId(school.boardId);
    setFormAddress(school.address || '');
    setFormPhone(school.phone || '');
    setFormStorageMb(String(school.storageLimitMb));
    setFormAiLimit(String(school.aiTokenLimit));
    setFormError(null);
    setFormOpen(true);
  };

  const openDetails = async (school: SchoolRecord) => {
    setDetailOpen(true);
    setDetailSchool(school);
    setDetailLoading(true);
    try {
      const full = await platformService.getSchool(school.id);
      setDetailSchool(full);
    } catch (err) {
      showToast('error', extractApiError(err, 'Failed to fetch school details.'));
    } finally {
      setDetailLoading(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const name = formName.trim();
    const code = formCode.trim();
    const phone = formPhone.trim();
    const address = formAddress.trim();
    const storageLimitMb = Number(formStorageMb);
    const aiTokenLimit = Number(formAiLimit);

    if (name.length < 2 || name.length > 160) {
      setFormError('School name must be between 2 and 160 characters.');
      return;
    }
    if (!editing && (code.length < 2 || code.length > 40)) {
      setFormError('School code must be between 2 and 40 characters.');
      return;
    }
    if (!formBoardId) {
      setFormError('Please select an education board.');
      return;
    }
    if (phone && (phone.length < 6 || phone.length > 20)) {
      setFormError('Phone number must be between 6 and 20 characters.');
      return;
    }
    if (!Number.isInteger(storageLimitMb) || storageLimitMb <= 0) {
      setFormError('Storage limit must be a positive integer (MB).');
      return;
    }
    if (!Number.isInteger(aiTokenLimit) || aiTokenLimit <= 0) {
      setFormError('AI token limit must be a positive integer.');
      return;
    }

    setFormBusy(true);
    try {
      if (editing) {
        await platformService.updateSchool(editing.id, {
          name,
          boardId: formBoardId,
          address: address || null,
          phone: phone || null,
          storageLimitMb,
          aiTokenLimit,
        });
        showToast('success', `Updated school "${name}".`);
      } else {
        await platformService.createSchool({
          name,
          code,
          boardId: formBoardId,
          address: address || null,
          phone: phone || null,
          storageLimitMb,
          aiTokenLimit,
        });
        showToast('success', `Created school "${name}".`);
      }
      setFormOpen(false);
      await loadSchools();
    } catch (err) {
      setFormError(extractApiError(err, 'Failed to save school.'));
    } finally {
      setFormBusy(false);
    }
  };

  const handleConfirmStatus = async () => {
    if (!statusTarget) return;
    setStatusBusy(true);
    try {
      const nextActive = !statusTarget.isActive;
      await platformService.updateSchoolStatus(statusTarget.id, nextActive);
      showToast(
        'success',
        `"${statusTarget.name}" has been ${nextActive ? 'activated' : 'deactivated'}.`
      );
      setStatusTarget(null);
      await loadSchools();
    } catch (err) {
      showToast('error', extractApiError(err, 'Failed to update school status.'));
    } finally {
      setStatusBusy(false);
    }
  };

  const columns: Array<DataColumn<SchoolRecord>> = [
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
      render: (s) => (
        <span className="text-sm text-slate-700">
          {s.board ? `${s.board.name} (${s.board.code})` : '—'}
        </span>
      ),
    },
    {
      key: 'quotas',
      header: 'Quotas',
      className: 'whitespace-nowrap text-xs text-slate-600',
      render: (s) => `${s.storageLimitMb.toLocaleString()} MB · ${s.aiTokenLimit.toLocaleString()} tokens`,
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
    {
      key: 'actions',
      header: 'Actions',
      headerClassName: 'text-right',
      className: 'whitespace-nowrap text-right',
      render: (s) => (
        <div className="inline-flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => void openDetails(s)}
            className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
          >
            <Eye className="h-3.5 w-3.5" aria-hidden="true" />
            View
          </button>
          <button
            type="button"
            onClick={() => openEdit(s)}
            className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
          >
            <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
            Edit
          </button>
          <button
            type="button"
            onClick={() => setStatusTarget(s)}
            className={`inline-flex min-h-8 items-center rounded-lg border px-2.5 py-1 text-xs font-medium ${
              s.isActive
                ? 'border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100'
                : 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
            }`}
          >
            {s.isActive ? 'Deactivate' : 'Activate'}
          </button>
        </div>
      ),
    },
  ];

  const activeOnPage = schools.filter((s) => s.isActive).length;

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">School Management</h2>
          <p className="mt-1 text-sm text-slate-600">
            Register, update, inspect quotas, and activate or deactivate schools across boards.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => void loadSchools()}
            className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
            Refresh
          </button>
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Register School
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <StatCard
          label="Matching Schools"
          value={totalItems}
          tone="indigo"
          icon={<Building2 className="h-5 w-5" aria-hidden="true" />}
        />
        <StatCard
          label="Active (This Page)"
          value={activeOnPage}
          tone="emerald"
        />
        <StatCard
          label="Active Boards"
          value={activeBoards.length}
          tone="blue"
        />
      </div>

      <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-center">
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
          aria-label="Filter by board"
          value={boardFilter}
          onChange={(e) => {
            setBoardFilter(e.target.value);
            setPage(1);
          }}
          className="min-h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm"
        >
          <option value="">All boards</option>
          {boards.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name} ({b.code})
            </option>
          ))}
        </select>
        <select
          aria-label="Filter by status"
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value as '' | 'true' | 'false');
            setPage(1);
          }}
          className="min-h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm"
        >
          <option value="">All statuses</option>
          <option value="true">Active only</option>
          <option value="false">Inactive only</option>
        </select>
      </div>

      <DataTable
        columns={columns}
        rows={schools}
        rowKey={(s) => s.id}
        loading={loading}
        loadingMessage="Loading schools..."
        error={error}
        onRetry={() => void loadSchools()}
        emptyTitle="No schools found"
        emptyDescription="Register a school or adjust your search and filter criteria."
        emptyAction={
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-700"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            Register School
          </button>
        }
        page={page}
        totalPages={totalPages}
        totalItems={totalItems}
        onPageChange={setPage}
      />

      {/* Create / Edit Modal */}
      <Modal
        open={formOpen}
        title={editing ? 'Edit School' : 'Register School'}
        subtitle={editing ? `School code: ${editing.code}` : 'Create a new tenant school account.'}
        busy={formBusy}
        onClose={() => setFormOpen(false)}
      >
        <form onSubmit={handleSave} className="space-y-4">
          {formError && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
              {formError}
            </div>
          )}
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="block text-sm font-medium text-slate-700">School Name</label>
              <input
                type="text"
                required
                value={formName}
                onChange={(e) => setFormName(e.target.value)}
                className="mt-1 min-h-10 w-full rounded-lg border border-slate-300 px-3 text-sm"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700">School Code</label>
              <input
                type="text"
                required
                disabled={Boolean(editing)}
                value={formCode}
                onChange={(e) => setFormCode(e.target.value)}
                placeholder="e.g. SCH-001"
                className="mt-1 min-h-10 w-full rounded-lg border border-slate-300 px-3 font-mono text-sm disabled:bg-slate-100 disabled:text-slate-500"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700">Education Board</label>
              <select
                required
                value={formBoardId}
                onChange={(e) => setFormBoardId(e.target.value)}
                className="mt-1 min-h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
              >
                <option value="">Select board...</option>
                {boards.map((b) => (
                  <option key={b.id} value={b.id} disabled={!b.isActive && b.id !== editing?.boardId}>
                    {b.name} ({b.code}){!b.isActive ? ' — Inactive' : ''}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700">Phone</label>
              <input
                type="text"
                value={formPhone}
                onChange={(e) => setFormPhone(e.target.value)}
                placeholder="+91-..."
                className="mt-1 min-h-10 w-full rounded-lg border border-slate-300 px-3 text-sm"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700">Storage Limit (MB)</label>
              <input
                type="number"
                min={1}
                step={1}
                required
                value={formStorageMb}
                onChange={(e) => setFormStorageMb(e.target.value)}
                className="mt-1 min-h-10 w-full rounded-lg border border-slate-300 px-3 text-sm"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700">AI Token Limit / Month</label>
              <input
                type="number"
                min={1}
                step={1}
                required
                value={formAiLimit}
                onChange={(e) => setFormAiLimit(e.target.value)}
                className="mt-1 min-h-10 w-full rounded-lg border border-slate-300 px-3 text-sm"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-sm font-medium text-slate-700">Address</label>
              <textarea
                rows={2}
                value={formAddress}
                onChange={(e) => setFormAddress(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              disabled={formBusy}
              onClick={() => setFormOpen(false)}
              className="min-h-10 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={formBusy}
              className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
            >
              {formBusy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
              {editing ? 'Save Changes' : 'Register School'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Details Modal */}
      <Modal
        open={detailOpen}
        title={detailSchool?.name || 'School Details'}
        subtitle={detailSchool ? `Code: ${detailSchool.code}` : undefined}
        onClose={() => setDetailOpen(false)}
      >
        {detailLoading ? (
          <div className="flex items-center justify-center py-8 text-sm text-slate-500">
            <Loader2 className="mr-2 h-4 w-4 animate-spin text-blue-600" aria-hidden="true" />
            Loading details...
          </div>
        ) : detailSchool ? (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-3">
              <div className="rounded-lg bg-slate-50 p-3">
                <p className="text-[11px] font-semibold uppercase text-slate-500">Users</p>
                <p className="mt-1 text-lg font-bold text-slate-900">
                  {detailSchool._count?.users ?? '—'}
                </p>
              </div>
              <div className="rounded-lg bg-slate-50 p-3">
                <p className="text-[11px] font-semibold uppercase text-slate-500">Students</p>
                <p className="mt-1 text-lg font-bold text-slate-900">
                  {detailSchool._count?.studentProfiles ?? '—'}
                </p>
              </div>
              <div className="rounded-lg bg-slate-50 p-3">
                <p className="text-[11px] font-semibold uppercase text-slate-500">Teachers</p>
                <p className="mt-1 text-lg font-bold text-slate-900">
                  {detailSchool._count?.teacherProfiles ?? '—'}
                </p>
              </div>
            </div>
            <dl className="divide-y divide-slate-100 text-sm">
              <div className="flex justify-between py-2.5">
                <dt className="text-slate-500">Status</dt>
                <dd>
                  <StatusBadge
                    label={detailSchool.isActive ? 'Active' : 'Inactive'}
                    variant={detailSchool.isActive ? 'success' : 'danger'}
                  />
                </dd>
              </div>
              <div className="flex justify-between py-2.5">
                <dt className="text-slate-500">Board</dt>
                <dd className="font-medium text-slate-900">
                  {detailSchool.board ? `${detailSchool.board.name} (${detailSchool.board.code})` : '—'}
                </dd>
              </div>
              <div className="flex justify-between py-2.5">
                <dt className="text-slate-500">Phone</dt>
                <dd className="text-slate-800">{detailSchool.phone || 'Not provided'}</dd>
              </div>
              <div className="flex justify-between gap-4 py-2.5">
                <dt className="text-slate-500">Address</dt>
                <dd className="text-right text-slate-800">{detailSchool.address || 'Not provided'}</dd>
              </div>
              <div className="flex justify-between py-2.5">
                <dt className="text-slate-500">Storage Quota</dt>
                <dd className="text-slate-800">{detailSchool.storageLimitMb.toLocaleString()} MB</dd>
              </div>
              <div className="flex justify-between py-2.5">
                <dt className="text-slate-500">AI Token Limit</dt>
                <dd className="text-slate-800">{detailSchool.aiTokenLimit.toLocaleString()} / month</dd>
              </div>
              <div className="flex justify-between py-2.5">
                <dt className="text-slate-500">Created</dt>
                <dd className="text-slate-800">{new Date(detailSchool.createdAt).toLocaleString()}</dd>
              </div>
            </dl>
          </div>
        ) : null}
      </Modal>

      <ConfirmDialog
        open={Boolean(statusTarget)}
        title={statusTarget?.isActive ? 'Deactivate School?' : 'Activate School?'}
        message={
          statusTarget?.isActive
            ? `Deactivating "${statusTarget.name}" blocks all non-super-admin users of that school from signing in until reactivated.`
            : `Activating "${statusTarget?.name}" restores access for its users.`
        }
        confirmLabel={statusTarget?.isActive ? 'Deactivate' : 'Activate'}
        variant={statusTarget?.isActive ? 'danger' : 'default'}
        loading={statusBusy}
        onConfirm={() => void handleConfirmStatus()}
        onCancel={() => setStatusTarget(null)}
      />
    </div>
  );
}
