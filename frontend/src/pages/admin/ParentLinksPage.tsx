import { useCallback, useEffect, useState } from 'react';
import { Link2, Loader2, RefreshCw, Search, Trash2 } from 'lucide-react';
import { DataTable, type DataColumn } from '../../components/ui/DataTable';
import { Modal } from '../../components/ui/Modal';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { useToast } from '../../components/ui/toastContext';
import { platformService, type SchoolRecord } from '../../services/platformService';
import { sa3Service } from '../../services/sa3Service';
import { adminService, type ParentLinkRecord } from '../../services/adminService';
import { extractApiError } from '../../services/subjectCatalogService';
import type { UserProfile } from '../../types/auth';

export function ParentLinksPage() {
  const { showToast } = useToast();
  const [schools, setSchools] = useState<SchoolRecord[]>([]);
  const [schoolId, setSchoolId] = useState('');
  const [links, setLinks] = useState<ParentLinkRecord[]>([]);
  const [page, setPage] = useState(1);
  const [totalItems, setTotalItems] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [open, setOpen] = useState(false);
  const [parents, setParents] = useState<UserProfile[]>([]);
  const [students, setStudents] = useState<UserProfile[]>([]);
  const [parentId, setParentId] = useState('');
  const [studentId, setStudentId] = useState('');
  const [relationship, setRelationship] = useState('parent');
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [unlinkTarget, setUnlinkTarget] = useState<ParentLinkRecord | null>(null);
  const [unlinkBusy, setUnlinkBusy] = useState(false);

  useEffect(() => {
    void platformService
      .listSchools({ page: 1, limit: 100 })
      .then((res) => {
        setSchools(res.items);
        if (res.items.length > 0 && !schoolId) setSchoolId(res.items[0].id);
      })
      .catch(() => {});
  }, [schoolId]);

  const loadLinks = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await adminService.listParentLinks({
        page,
        limit: 10,
        ...(schoolId ? { schoolId } : {}),
        ...(search.trim() ? { search: search.trim() } : {}),
      });
      setLinks(res.items);
      setTotalItems(res.pagination.total);
      setTotalPages(Math.max(1, res.pagination.totalPages));
    } catch (err) {
      setError(extractApiError(err, 'Unable to load parent-child links.'));
    } finally {
      setLoading(false);
    }
  }, [page, schoolId, search]);

  useEffect(() => {
    void loadLinks();
  }, [loadLinks]);

  const openModal = async () => {
    if (!schoolId) {
      showToast('error', 'Select a school first.');
      return;
    }
    setFormError(null);
    setParentId('');
    setStudentId('');
    setRelationship('parent');
    setOpen(true);
    const [pRes, sRes] = await Promise.all([
      sa3Service.listUsers({ schoolId, role: 'parent', limit: 100 }).catch(() => ({ items: [] })),
      sa3Service.listUsers({ schoolId, role: 'student', limit: 100 }).catch(() => ({ items: [] })),
    ]);
    setParents(pRes.items);
    setStudents(sRes.items);
  };

  const handleLink = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setBusy(true);
    try {
      await adminService.createParentLink({
        schoolId,
        parentId,
        studentId,
        relationship: relationship.trim() || 'parent',
      });
      showToast('success', 'Parent linked to student.');
      setOpen(false);
      await loadLinks();
    } catch (err) {
      setFormError(extractApiError(err, 'Failed to create parent-child link.'));
    } finally {
      setBusy(false);
    }
  };

  const handleUnlink = async () => {
    if (!unlinkTarget) return;
    setUnlinkBusy(true);
    try {
      await adminService.deleteParentLink(unlinkTarget.id, unlinkTarget.student.schoolId);
      showToast('success', 'Parent-child link removed.');
      setUnlinkTarget(null);
      await loadLinks();
    } catch (err) {
      showToast('error', extractApiError(err, 'Failed to remove link.'));
    } finally {
      setUnlinkBusy(false);
    }
  };

  const columns: Array<DataColumn<ParentLinkRecord>> = [
    {
      key: 'parent',
      header: 'Parent',
      render: (l) => (
        <div>
          <p className="font-medium text-slate-900">{l.parent.fullName}</p>
          <p className="text-xs text-slate-500">{l.parent.email}</p>
        </div>
      ),
    },
    {
      key: 'student',
      header: 'Linked Child',
      render: (l) => (
        <div>
          <p className="font-medium text-slate-900">{l.student.user.fullName}</p>
          <p className="text-xs text-slate-500">
            Adm: {l.student.admissionNo}
            {l.student.section
              ? ` · ${l.student.section.classRoom?.name || ''} ${l.student.section.name}`
              : ''}
          </p>
        </div>
      ),
    },
    {
      key: 'rel',
      header: 'Relationship',
      className: 'capitalize text-xs text-slate-700',
      render: (l) => l.relationship,
    },
    {
      key: 'created',
      header: 'Linked On',
      className: 'text-xs text-slate-500',
      render: (l) => new Date(l.createdAt).toLocaleDateString(),
    },
    {
      key: 'actions',
      header: 'Actions',
      headerClassName: 'text-right',
      className: 'text-right',
      render: (l) => (
        <button
          type="button"
          onClick={() => setUnlinkTarget(l)}
          className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-xs font-medium text-rose-700 hover:bg-rose-100"
        >
          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
          Unlink
        </button>
      ),
    },
  ];

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">Parent–Child Links</h2>
          <p className="mt-1 text-sm text-slate-600">
            Manage verified parent-to-student relationships enforcing strict school isolation.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => void loadLinks()}
            className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
            Refresh
          </button>
          <button
            type="button"
            onClick={() => void openModal()}
            className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
          >
            <Link2 className="h-4 w-4" aria-hidden="true" />
            Link Parent & Child
          </button>
        </div>
      </div>

      <div className="grid gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-2">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
          <input
            type="search"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search parent, student, or admission no..."
            className="min-h-10 w-full rounded-lg border border-slate-300 pl-9 pr-3 text-sm"
          />
        </div>
        <select
          aria-label="Filter by school"
          value={schoolId}
          onChange={(e) => {
            setSchoolId(e.target.value);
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
      </div>

      <DataTable
        columns={columns}
        rows={links}
        rowKey={(l) => l.id}
        loading={loading}
        error={error}
        onRetry={() => void loadLinks()}
        emptyTitle="No parent-child links found"
        emptyDescription="Link a parent account to one or more students in the same school."
        page={page}
        totalPages={totalPages}
        totalItems={totalItems}
        onPageChange={setPage}
      />

      <Modal open={open} title="Link Parent to Student" busy={busy} onClose={() => setOpen(false)}>
        <form onSubmit={handleLink} className="space-y-4">
          {formError && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
              {formError}
            </div>
          )}
          <div>
            <label className="block text-sm font-medium text-slate-700">Parent *</label>
            <select
              required
              value={parentId}
              onChange={(e) => setParentId(e.target.value)}
              className="mt-1 min-h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
            >
              <option value="">Select parent...</option>
              {parents.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.fullName} ({p.email})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700">Student *</label>
            <select
              required
              value={studentId}
              onChange={(e) => setStudentId(e.target.value)}
              className="mt-1 min-h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
            >
              <option value="">Select student...</option>
              {students.map((s) =>
                s.studentProfile ? (
                  <option key={s.studentProfile.id} value={s.studentProfile.id}>
                    {s.fullName} ({s.studentProfile.admissionNo})
                  </option>
                ) : null
              )}
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700">Relationship</label>
            <input
              type="text"
              value={relationship}
              onChange={(e) => setRelationship(e.target.value)}
              placeholder="mother / father / guardian"
              className="mt-1 min-h-10 w-full rounded-lg border border-slate-300 px-3 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="min-h-10 rounded-lg border border-slate-300 bg-white px-4 text-sm"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-blue-600 px-4 text-sm font-semibold text-white"
            >
              {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
              Create Link
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(unlinkTarget)}
        title="Remove Parent-Child Link?"
        message={`Unlink ${unlinkTarget?.parent.fullName || ''} from ${unlinkTarget?.student.user.fullName || ''}? Parent access to this child's data will stop immediately.`}
        confirmLabel="Unlink"
        variant="danger"
        loading={unlinkBusy}
        onConfirm={() => void handleUnlink()}
        onCancel={() => setUnlinkTarget(null)}
      />
    </div>
  );
}
