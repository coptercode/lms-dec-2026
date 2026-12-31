import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  BookMarked,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Loader2,
  Power,
  RefreshCw,
  Search,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { extractApiError, subjectCatalogService } from '../../services/subjectCatalogService';
import type { SchoolOption, SchoolSubjectItem } from '../../types/subjectCatalog';

const PAGE_SIZE = 10;

export function SchoolSubjectsPage() {
  const { user } = useAuth();
  const isSuperAdmin = user?.role === 'super_admin';
  const canConfigure = isSuperAdmin;

  const [schools, setSchools] = useState<SchoolOption[]>([]);
  const [selectedSchoolId, setSelectedSchoolId] = useState<string>(user?.schoolId || '');
  const [subjects, setSubjects] = useState<SchoolSubjectItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [schoolsLoading, setSchoolsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Filters & pagination
  const [search, setSearch] = useState('');
  const [gradeFilter, setGradeFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [page, setPage] = useState(1);

  // Selection & confirmation dialogs
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [singleTarget, setSingleTarget] = useState<{ item: SchoolSubjectItem; nextActive: boolean } | null>(null);
  const [bulkAction, setBulkAction] = useState<boolean | null>(null);
  const [actionLoading, setActionLoading] = useState(false);

  const showToast = useCallback((type: 'success' | 'error', text: string) => {
    setToast({ type, text });
    window.setTimeout(() => {
      setToast((prev) => (prev?.text === text ? null : prev));
    }, 5000);
  }, []);

  useEffect(() => {
    if (!isSuperAdmin) return;
    let active = true;
    const loadSchools = async () => {
      setSchoolsLoading(true);
      try {
        const list = await subjectCatalogService.listSchools();
        if (!active) return;
        setSchools(list);
        if (list.length > 0 && !selectedSchoolId) {
          setSelectedSchoolId(list[0].id);
        }
      } catch (err) {
        if (active) setError(extractApiError(err, 'Failed to load schools list.'));
      } finally {
        if (active) setSchoolsLoading(false);
      }
    };
    void loadSchools();
    return () => {
      active = false;
    };
  }, [isSuperAdmin, selectedSchoolId]);

  const loadSubjects = useCallback(async () => {
    const schoolId = isSuperAdmin ? selectedSchoolId : user?.schoolId || '';
    if (!schoolId) {
      setSubjects([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    setSelectedIds([]);
    try {
      const list = await subjectCatalogService.listSchoolSubjects({
        schoolId: isSuperAdmin ? schoolId : undefined,
        includeInactive: canConfigure,
      });
      setSubjects(list);
    } catch (err) {
      setError(extractApiError(err, 'Unable to load school subjects.'));
    } finally {
      setLoading(false);
    }
  }, [isSuperAdmin, selectedSchoolId, user?.schoolId, canConfigure]);

  useEffect(() => {
    void loadSubjects();
  }, [loadSubjects]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return subjects.filter((s) => {
      if (gradeFilter !== 'all' && String(s.gradeLevel.gradeNumber) !== gradeFilter) return false;
      if (statusFilter === 'active' && !s.effectiveIsActive) return false;
      if (statusFilter === 'inactive' && s.effectiveIsActive) return false;
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        s.code.toLowerCase().includes(q) ||
        (s.catalog?.code || '').toLowerCase().includes(q)
      );
    });
  }, [subjects, search, gradeFilter, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paged = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const allPagedSelected =
    paged.length > 0 && paged.every((item) => selectedIds.includes(item.id));

  const toggleSelectAllPaged = () => {
    if (allPagedSelected) {
      setSelectedIds((prev) => prev.filter((id) => !paged.some((item) => item.id === id)));
    } else {
      const ids = new Set([...selectedIds, ...paged.map((item) => item.id)]);
      setSelectedIds([...ids]);
    }
  };

  const toggleSelectOne = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const confirmSingle = async () => {
    if (!singleTarget) return;
    setActionLoading(true);
    try {
      await subjectCatalogService.configureSchoolSubject(
        singleTarget.item.id,
        singleTarget.nextActive,
        isSuperAdmin ? selectedSchoolId : undefined
      );
      showToast(
        'success',
        `${singleTarget.item.name} ${singleTarget.nextActive ? 'activated' : 'deactivated'} for this school.`
      );
      setSingleTarget(null);
      await loadSubjects();
    } catch (err) {
      showToast('error', extractApiError(err, 'Failed to update school subject status.'));
    } finally {
      setActionLoading(false);
    }
  };

  const confirmBulk = async () => {
    if (bulkAction === null || selectedIds.length === 0) return;
    setActionLoading(true);
    try {
      await subjectCatalogService.bulkConfigureSchoolSubjects(
        selectedIds.map((subjectId) => ({ subjectId, isActive: bulkAction })),
        isSuperAdmin ? selectedSchoolId : undefined
      );
      showToast(
        'success',
        `${selectedIds.length} subject(s) ${bulkAction ? 'activated' : 'deactivated'} for this school.`
      );
      setBulkAction(null);
      await loadSubjects();
    } catch (err) {
      showToast('error', extractApiError(err, 'Bulk subject configuration failed.'));
    } finally {
      setActionLoading(false);
    }
  };

  const activeCount = subjects.filter((s) => s.effectiveIsActive).length;
  const inactiveCount = subjects.length - activeCount;

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">School Subject Configuration</h2>
          <p className="mt-1 text-sm text-slate-600">
            Independently activate or deactivate board-assigned subjects for your school without
            affecting other schools.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadSubjects()}
          className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
        >
          <RefreshCw className="h-4 w-4" aria-hidden="true" />
          Refresh
        </button>
      </div>

      {toast && (
        <div
          role="status"
          className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm ${
            toast.type === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
              : 'border-rose-200 bg-rose-50 text-rose-900'
          }`}
        >
          <div className="flex items-center gap-2">
            {toast.type === 'success' ? (
              <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            ) : (
              <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
            )}
            <span>{toast.text}</span>
          </div>
          <button type="button" onClick={() => setToast(null)} aria-label="Dismiss notification">
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* School Selector (Super Admin) */}
      {isSuperAdmin && (
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <label className="block text-sm font-medium text-slate-700">Select School</label>
          {schoolsLoading ? (
            <p className="mt-2 flex items-center text-sm text-slate-500">
              <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />
              Loading schools...
            </p>
          ) : schools.length === 0 ? (
            <p className="mt-2 text-sm text-slate-500">No schools registered yet.</p>
          ) : (
            <select
              value={selectedSchoolId}
              onChange={(e) => {
                setSelectedSchoolId(e.target.value);
                setPage(1);
              }}
              className="mt-1.5 min-h-10 w-full max-w-md rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900"
            >
              {schools.map((sch) => (
                <option key={sch.id} value={sch.id}>
                  {sch.name} ({sch.code})
                </option>
              ))}
            </select>
          )}
        </div>
      )}

      {/* Stats */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
            Total Board Subjects
          </p>
          <p className="mt-2 text-2xl font-bold text-slate-900">{subjects.length}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
            Active for School
          </p>
          <p className="mt-2 text-2xl font-bold text-emerald-700">{activeCount}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
            Inactive for School
          </p>
          <p className="mt-2 text-2xl font-bold text-rose-700">{inactiveCount}</p>
        </div>
      </div>

      {/* Filters & Bulk Toolbar */}
      <div className="space-y-3">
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
              placeholder="Search subject name or code..."
              className="min-h-10 w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 text-sm"
            />
          </div>
          <select
            aria-label="Filter by class"
            value={gradeFilter}
            onChange={(e) => {
              setGradeFilter(e.target.value);
              setPage(1);
            }}
            className="min-h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm"
          >
            <option value="all">All classes</option>
            {[9, 10, 11, 12].map((g) => (
              <option key={g} value={String(g)}>
                Class {g}
              </option>
            ))}
          </select>
          <select
            aria-label="Filter by status"
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value as 'all' | 'active' | 'inactive');
              setPage(1);
            }}
            className="min-h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm"
          >
            <option value="all">All statuses</option>
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
          </select>
        </div>

        {canConfigure && selectedIds.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-900">
            <span className="font-medium">{selectedIds.length} subject(s) selected</span>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setBulkAction(true)}
                className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
              >
                <Power className="h-3.5 w-3.5" aria-hidden="true" />
                Activate Selected
              </button>
              <button
                type="button"
                onClick={() => setBulkAction(false)}
                className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-700"
              >
                <Power className="h-3.5 w-3.5" aria-hidden="true" />
                Deactivate Selected
              </button>
              <button
                type="button"
                onClick={() => setSelectedIds([])}
                className="inline-flex min-h-9 items-center rounded-lg border border-blue-300 bg-white px-3 py-1.5 text-xs font-medium text-blue-900"
              >
                Clear
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Content */}
      {loading ? (
        <div className="flex items-center justify-center rounded-xl border border-slate-200 bg-white py-16">
          <Loader2 className="mr-2 h-5 w-5 animate-spin text-blue-600" aria-hidden="true" />
          <span className="text-sm text-slate-600">Loading school subjects...</span>
        </div>
      ) : error ? (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-6 text-center">
          <AlertCircle className="mx-auto h-8 w-8 text-rose-600" aria-hidden="true" />
          <p className="mt-2 text-sm font-medium text-rose-900">{error}</p>
          <button
            type="button"
            onClick={() => void loadSubjects()}
            className="mt-4 inline-flex min-h-10 items-center gap-2 rounded-lg bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-700"
          >
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            Retry
          </button>
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white px-6 py-14 text-center">
          <BookMarked className="mx-auto h-10 w-10 text-slate-400" aria-hidden="true" />
          <h3 className="mt-3 text-base font-semibold text-slate-900">
            {subjects.length === 0
              ? 'No subjects available for this school yet'
              : 'No subjects match your filters'}
          </h3>
          <p className="mt-1 text-sm text-slate-500">
            {subjects.length === 0
              ? 'Once subjects are mapped to this school’s board and classes in the Subject Catalog, they will appear here.'
              : 'Adjust the search term, class filter, or status filter.'}
          </p>
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
              <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-600">
                <tr>
                  {canConfigure && (
                    <th className="w-10 px-4 py-3">
                      <input
                        type="checkbox"
                        aria-label="Select all on page"
                        checked={allPagedSelected}
                        onChange={toggleSelectAllPaged}
                        className="h-4 w-4 rounded border-slate-300 text-blue-600"
                      />
                    </th>
                  )}
                  <th className="px-4 py-3">Class</th>
                  <th className="px-4 py-3">Code</th>
                  <th className="px-4 py-3">Subject</th>
                  <th className="px-4 py-3">Canonical</th>
                  <th className="px-4 py-3">School Override</th>
                  <th className="px-4 py-3">Effective Status</th>
                  {canConfigure && <th className="px-4 py-3 text-right">Action</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {paged.map((item) => {
                  const catalogDisabled = item.catalog ? !item.catalog.isActive : false;
                  const nextSchoolActive = item.schoolConfig ? !item.schoolConfig.isActive : !item.isActive;
                  return (
                    <tr key={item.id} className="hover:bg-slate-50">
                      {canConfigure && (
                        <td className="px-4 py-3">
                          <input
                            type="checkbox"
                            aria-label={`Select ${item.name} Class ${item.gradeLevel.gradeNumber}`}
                            checked={selectedIds.includes(item.id)}
                            onChange={() => toggleSelectOne(item.id)}
                            className="h-4 w-4 rounded border-slate-300 text-blue-600"
                          />
                        </td>
                      )}
                      <td className="whitespace-nowrap px-4 py-3 text-slate-700">
                        Class {item.gradeLevel.gradeNumber}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 font-mono text-xs text-slate-800">
                        {item.code}
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-medium text-slate-900">{item.name}</p>
                        <p className="text-xs text-slate-500">
                          {item.schoolId ? 'School-specific' : 'Shared board offering'} ·{' '}
                          {item._count?.chapters ?? 0} chapter(s)
                        </p>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 font-mono text-xs text-blue-700">
                        {item.catalog ? (
                          <span>
                            {item.catalog.code}
                            {catalogDisabled && (
                              <span className="ml-1 font-sans text-rose-600">(off)</span>
                            )}
                          </span>
                        ) : (
                          <span className="font-sans text-slate-400">Unlinked</span>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-xs text-slate-600">
                        {item.schoolConfig
                          ? item.schoolConfig.isActive
                            ? 'Enabled'
                            : 'Disabled'
                          : 'Default'}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3">
                        <span
                          className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs font-medium ${
                            item.effectiveIsActive
                              ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                              : 'border-rose-200 bg-rose-50 text-rose-700'
                          }`}
                        >
                          {catalogDisabled
                            ? 'Catalog Inactive'
                            : item.effectiveIsActive
                              ? 'Active'
                              : 'Inactive'}
                        </span>
                      </td>
                      {canConfigure && (
                        <td className="whitespace-nowrap px-4 py-3 text-right">
                          <button
                            type="button"
                            onClick={() =>
                              setSingleTarget({ item, nextActive: nextSchoolActive })
                            }
                            className={`inline-flex min-h-8 items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-medium ${
                              nextSchoolActive
                                ? 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                                : 'border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100'
                            }`}
                          >
                            {nextSchoolActive ? 'Activate' : 'Deactivate'}
                          </button>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {totalPages > 1 && (
            <div className="flex items-center justify-between border-t border-slate-200 px-4 py-3 text-xs text-slate-600">
              <span>
                Page {safePage} of {totalPages} ({filtered.length} total)
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  disabled={safePage <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="inline-flex min-h-8 items-center rounded-lg border border-slate-200 px-2 disabled:opacity-40"
                >
                  <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  disabled={safePage >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="inline-flex min-h-8 items-center rounded-lg border border-slate-200 px-2 disabled:opacity-40"
                >
                  <ChevronRight className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(singleTarget)}
        title={
          singleTarget?.nextActive
            ? 'Activate Subject for School?'
            : 'Deactivate Subject for School?'
        }
        message={
          singleTarget
            ? `${singleTarget.nextActive ? 'Enable' : 'Disable'} "${singleTarget.item.name}" (Class ${singleTarget.item.gradeLevel.gradeNumber}) for this school only. Other schools sharing this board remain unaffected.`
            : ''
        }
        confirmLabel={singleTarget?.nextActive ? 'Activate' : 'Deactivate'}
        variant={singleTarget?.nextActive ? 'default' : 'danger'}
        loading={actionLoading}
        onConfirm={() => void confirmSingle()}
        onCancel={() => setSingleTarget(null)}
      />

      <ConfirmDialog
        open={bulkAction !== null}
        title={bulkAction ? 'Bulk Activate Subjects?' : 'Bulk Deactivate Subjects?'}
        message={`This will ${bulkAction ? 'activate' : 'deactivate'} ${selectedIds.length} selected subject(s) for this school atomically.`}
        confirmLabel={bulkAction ? 'Activate All' : 'Deactivate All'}
        variant={bulkAction ? 'default' : 'danger'}
        loading={actionLoading}
        onConfirm={() => void confirmBulk()}
        onCancel={() => setBulkAction(null)}
      />
    </div>
  );
}
