import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  Edit3,
  Layers,
  Link2,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import {
  extractApiError,
  fileToBase64,
  subjectCatalogService,
} from '../../services/subjectCatalogService';
import type {
  BoardWithGrades,
  BulkImportResult,
  SubjectCatalogDetail,
  SubjectCatalogEntry,
  SubjectOffering,
} from '../../types/subjectCatalog';

type TabKey = 'catalog' | 'offerings' | 'import' | 'preset';

const PAGE_SIZE = 10;
const PRESET_CLASSES_9_10 = ['Science', 'Social Science', 'Biology', 'Physics', 'Chemistry'];
const PRESET_CLASSES_11_12 = [...PRESET_CLASSES_9_10, 'Computer Science'];

interface OfferingRow extends SubjectOffering {
  catalogCode: string;
  catalogName: string;
  catalogIsActive: boolean;
}

export function SubjectCatalogPage() {
  const { user } = useAuth();
  const isSuperAdmin = user?.role === 'super_admin';

  const [activeTab, setActiveTab] = useState<TabKey>('catalog');
  const [boards, setBoards] = useState<BoardWithGrades[]>([]);
  const [catalog, setCatalog] = useState<SubjectCatalogEntry[]>([]);
  const [detailsCache, setDetailsCache] = useState<Record<string, SubjectCatalogDetail>>({});
  const [loading, setLoading] = useState(true);
  const [offeringsLoading, setOfferingsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Catalog filters & pagination
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [catalogPage, setCatalogPage] = useState(1);

  // Offerings filters & pagination
  const [boardFilter, setBoardFilter] = useState<string>('all');
  const [gradeFilter, setGradeFilter] = useState<string>('all');
  const [offeringSearch, setOfferingSearch] = useState('');
  const [offeringPage, setOfferingPage] = useState(1);

  // Create / Edit catalog modal
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<SubjectCatalogEntry | null>(null);
  const [formCode, setFormCode] = useState('');
  const [formName, setFormName] = useState('');
  const [formDesc, setFormDesc] = useState('');
  const [formShared, setFormShared] = useState(true);
  const [formSubmitting, setFormSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Toggle status confirmation
  const [toggleTarget, setToggleTarget] = useState<SubjectCatalogEntry | null>(null);
  const [toggleLoading, setToggleLoading] = useState(false);

  // Map offerings modal
  const [mapTarget, setMapTarget] = useState<SubjectCatalogEntry | null>(null);
  const [mapDetail, setMapDetail] = useState<SubjectCatalogDetail | null>(null);
  const [mapDetailLoading, setMapDetailLoading] = useState(false);
  const [selectedBoardCodes, setSelectedBoardCodes] = useState<string[]>([]);
  const [selectedGrades, setSelectedGrades] = useState<number[]>([9, 10, 11, 12]);
  const [mapCurriculumVersion, setMapCurriculumVersion] = useState('1.0');
  const [mapSubmitting, setMapSubmitting] = useState(false);
  const [mapError, setMapError] = useState<string | null>(null);

  // Bulk import state
  const [importFormat, setImportFormat] = useState<'csv' | 'xlsx' | 'json'>('csv');
  const [importFile, setImportFile] = useState<File | null>(null);
  const [importJsonText, setImportJsonText] = useState('');
  const [importResult, setImportResult] = useState<BulkImportResult | null>(null);
  const [importLoading, setImportLoading] = useState(false);
  const [importConfirmOpen, setImportConfirmOpen] = useState(false);
  const [templateLoading, setTemplateLoading] = useState<'csv' | 'xlsx' | null>(null);

  // Preset state
  const [presetBoardCodes, setPresetBoardCodes] = useState<string[]>([]);
  const [presetGrades, setPresetGrades] = useState<number[]>([9, 10, 11, 12]);
  const [presetResult, setPresetResult] = useState<BulkImportResult | null>(null);
  const [presetLoading, setPresetLoading] = useState(false);
  const [presetConfirmOpen, setPresetConfirmOpen] = useState(false);

  const showToast = useCallback((type: 'success' | 'error', text: string) => {
    setToast({ type, text });
    window.setTimeout(() => {
      setToast((prev) => (prev?.text === text ? null : prev));
    }, 5000);
  }, []);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [boardsData, catalogData] = await Promise.all([
        subjectCatalogService.listBoards(),
        subjectCatalogService.listCatalog(),
      ]);
      setBoards(boardsData);
      setCatalog(catalogData);
      setPresetBoardCodes((prev) =>
        prev.length > 0 ? prev : boardsData.filter((b) => b.isActive).map((b) => b.code)
      );
      setSelectedBoardCodes((prev) =>
        prev.length > 0 ? prev : boardsData.filter((b) => b.isActive).map((b) => b.code)
      );
    } catch (err) {
      setError(extractApiError(err, 'Unable to load subject catalog data.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const loadAllOfferingDetails = useCallback(
    async (force = false) => {
      if (catalog.length === 0) return;
      const missing = force ? catalog : catalog.filter((c) => !detailsCache[c.id]);
      if (missing.length === 0) return;
      setOfferingsLoading(true);
      try {
        const fetched = await Promise.all(
          missing.map((entry) => subjectCatalogService.getCatalogById(entry.id))
        );
        setDetailsCache((prev) => {
          const next = { ...prev };
          for (const d of fetched) next[d.id] = d;
          return next;
        });
      } catch (err) {
        showToast('error', extractApiError(err, 'Failed to load board and class offerings.'));
      } finally {
        setOfferingsLoading(false);
      }
    },
    [catalog, detailsCache, showToast]
  );

  useEffect(() => {
    if (activeTab === 'offerings') {
      void loadAllOfferingDetails(false);
    }
  }, [activeTab, loadAllOfferingDetails]);

  const filteredCatalog = useMemo(() => {
    const q = search.trim().toLowerCase();
    return catalog.filter((item) => {
      if (statusFilter === 'active' && !item.isActive) return false;
      if (statusFilter === 'inactive' && item.isActive) return false;
      if (!q) return true;
      return (
        item.code.toLowerCase().includes(q) ||
        item.name.toLowerCase().includes(q) ||
        (item.description || '').toLowerCase().includes(q)
      );
    });
  }, [catalog, search, statusFilter]);

  const totalCatalogPages = Math.max(1, Math.ceil(filteredCatalog.length / PAGE_SIZE));
  const safeCatalogPage = Math.min(catalogPage, totalCatalogPages);
  const pagedCatalog = filteredCatalog.slice(
    (safeCatalogPage - 1) * PAGE_SIZE,
    safeCatalogPage * PAGE_SIZE
  );

  const allOfferings: OfferingRow[] = useMemo(() => {
    const rows: OfferingRow[] = [];
    for (const detail of Object.values(detailsCache)) {
      for (const s of detail.subjects || []) {
        rows.push({
          ...s,
          catalogCode: detail.code,
          catalogName: detail.name,
          catalogIsActive: detail.isActive,
        });
      }
    }
    return rows.sort((a, b) => {
      const boardCmp = a.gradeLevel.board.name.localeCompare(b.gradeLevel.board.name);
      if (boardCmp !== 0) return boardCmp;
      if (a.gradeLevel.gradeNumber !== b.gradeLevel.gradeNumber) {
        return a.gradeLevel.gradeNumber - b.gradeLevel.gradeNumber;
      }
      return a.name.localeCompare(b.name);
    });
  }, [detailsCache]);

  const filteredOfferings = useMemo(() => {
    const q = offeringSearch.trim().toLowerCase();
    return allOfferings.filter((row) => {
      if (boardFilter !== 'all' && row.gradeLevel.board.code !== boardFilter) return false;
      if (gradeFilter !== 'all' && String(row.gradeLevel.gradeNumber) !== gradeFilter) return false;
      if (!q) return true;
      return (
        row.code.toLowerCase().includes(q) ||
        row.name.toLowerCase().includes(q) ||
        row.catalogCode.toLowerCase().includes(q) ||
        row.gradeLevel.board.name.toLowerCase().includes(q)
      );
    });
  }, [allOfferings, boardFilter, gradeFilter, offeringSearch]);

  const totalOfferingPages = Math.max(1, Math.ceil(filteredOfferings.length / PAGE_SIZE));
  const safeOfferingPage = Math.min(offeringPage, totalOfferingPages);
  const pagedOfferings = filteredOfferings.slice(
    (safeOfferingPage - 1) * PAGE_SIZE,
    safeOfferingPage * PAGE_SIZE
  );

  const openCreateModal = () => {
    setEditing(null);
    setFormCode('');
    setFormName('');
    setFormDesc('');
    setFormShared(true);
    setFormError(null);
    setFormOpen(true);
  };

  const openEditModal = (entry: SubjectCatalogEntry) => {
    setEditing(entry);
    setFormCode(entry.code);
    setFormName(entry.name);
    setFormDesc(entry.description || '');
    setFormShared(entry.isShared);
    setFormError(null);
    setFormOpen(true);
  };

  const handleSaveCatalog = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const trimmedName = formName.trim();
    const normalizedCode = formCode.trim().toUpperCase();

    if (!editing && !/^[A-Z0-9][A-Z0-9_-]{1,39}$/.test(normalizedCode)) {
      setFormError('Code must be 2–40 uppercase letters, digits, underscores, or hyphens.');
      return;
    }
    if (trimmedName.length < 2 || trimmedName.length > 120) {
      setFormError('Name must be between 2 and 120 characters.');
      return;
    }

    setFormSubmitting(true);
    try {
      if (editing) {
        await subjectCatalogService.updateCatalog(editing.id, {
          name: trimmedName,
          description: formDesc.trim() || null,
          isShared: formShared,
        });
        showToast('success', `Updated "${trimmedName}".`);
      } else {
        await subjectCatalogService.createCatalog({
          code: normalizedCode,
          name: trimmedName,
          description: formDesc.trim() || null,
          isShared: formShared,
          isActive: true,
        });
        showToast('success', `Created canonical subject "${trimmedName}" (${normalizedCode}).`);
      }
      setFormOpen(false);
      setDetailsCache({});
      await loadData();
    } catch (err) {
      setFormError(extractApiError(err, 'Failed to save canonical subject.'));
    } finally {
      setFormSubmitting(false);
    }
  };

  const handleConfirmToggle = async () => {
    if (!toggleTarget) return;
    setToggleLoading(true);
    try {
      const nextActive = !toggleTarget.isActive;
      await subjectCatalogService.updateCatalog(toggleTarget.id, { isActive: nextActive });
      showToast(
        'success',
        `${toggleTarget.name} has been ${nextActive ? 'activated' : 'deactivated'}.`
      );
      setToggleTarget(null);
      setDetailsCache({});
      await loadData();
    } catch (err) {
      showToast('error', extractApiError(err, 'Failed to update subject status.'));
    } finally {
      setToggleLoading(false);
    }
  };

  const openMapModal = async (entry: SubjectCatalogEntry) => {
    setMapTarget(entry);
    setMapDetail(null);
    setMapError(null);
    setMapCurriculumVersion('1.0');
    setMapDetailLoading(true);
    try {
      const detail = await subjectCatalogService.getCatalogById(entry.id);
      setMapDetail(detail);
      setDetailsCache((prev) => ({ ...prev, [detail.id]: detail }));
    } catch (err) {
      setMapError(extractApiError(err, 'Failed to load existing offerings.'));
    } finally {
      setMapDetailLoading(false);
    }
  };

  const handleMapSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mapTarget) return;
    if (selectedBoardCodes.length === 0 || selectedGrades.length === 0) {
      setMapError('Select at least one board and one class.');
      return;
    }
    setMapSubmitting(true);
    setMapError(null);
    try {
      const mappings = [];
      for (const boardCode of selectedBoardCodes) {
        for (const gradeNumber of selectedGrades) {
          mappings.push({
            boardCode,
            gradeNumber,
            curriculumVersion: mapCurriculumVersion.trim() || '1.0',
            isActive: true,
          });
        }
      }
      const res = await subjectCatalogService.mapOfferings(mapTarget.id, mappings);
      showToast(
        'success',
        `Mapped ${res.createdCount} new offering(s) (${res.skippedCount} already existed).`
      );
      const updatedDetail = await subjectCatalogService.getCatalogById(mapTarget.id);
      setMapDetail(updatedDetail);
      setDetailsCache((prev) => ({ ...prev, [updatedDetail.id]: updatedDetail }));
      await loadData();
    } catch (err) {
      setMapError(extractApiError(err, 'Failed to map subject offerings.'));
    } finally {
      setMapSubmitting(false);
    }
  };

  const handleDownloadTemplate = async (format: 'csv' | 'xlsx') => {
    setTemplateLoading(format);
    try {
      await subjectCatalogService.downloadTemplate(format);
    } catch (err) {
      showToast('error', extractApiError(err, `Failed to download ${format.toUpperCase()} template.`));
    } finally {
      setTemplateLoading(null);
    }
  };

  const executeBulkImport = async (previewOnly: boolean) => {
    setImportLoading(true);
    try {
      let payload: {
        format: 'csv' | 'xlsx' | 'json';
        previewOnly: boolean;
        rows?: Array<Record<string, unknown>>;
        contentBase64?: string;
      };
      if (importFormat === 'json') {
        let parsed: unknown;
        try {
          parsed = JSON.parse(importJsonText);
        } catch {
          showToast('error', 'Invalid JSON format. Provide an array of row objects.');
          setImportLoading(false);
          return;
        }
        if (!Array.isArray(parsed) || parsed.length === 0) {
          showToast('error', 'JSON payload must be a non-empty array of objects.');
          setImportLoading(false);
          return;
        }
        payload = { format: 'json', previewOnly, rows: parsed as Array<Record<string, unknown>> };
      } else {
        if (!importFile) {
          showToast('error', `Please select a .${importFormat} file first.`);
          setImportLoading(false);
          return;
        }
        const base64 = await fileToBase64(importFile);
        payload = { format: importFormat, previewOnly, contentBase64: base64 };
      }
      const res = await subjectCatalogService.bulkImport(payload);
      setImportResult(res);
      setImportConfirmOpen(false);
      if (!previewOnly && res.valid) {
        showToast(
          'success',
          `Import complete: ${res.catalogCreated ?? 0} catalog created, ${res.offeringsCreated ?? 0} offerings created.`
        );
        setDetailsCache({});
        await loadData();
      } else if (previewOnly && res.valid) {
        showToast('success', `Preview valid: ${res.validRows ?? res.totalRows} row(s) ready to import.`);
      }
    } catch (err) {
      showToast('error', extractApiError(err, 'Bulk import request failed.'));
    } finally {
      setImportLoading(false);
    }
  };

  const executePreset = async (previewOnly: boolean) => {
    if (presetBoardCodes.length === 0 || presetGrades.length === 0) {
      showToast('error', 'Select at least one board and one class.');
      return;
    }
    setPresetLoading(true);
    try {
      const res = await subjectCatalogService.applyPreset({
        boardCodes: presetBoardCodes,
        gradeNumbers: presetGrades,
        previewOnly,
      });
      setPresetResult(res);
      setPresetConfirmOpen(false);
      if (!previewOnly && res.valid) {
        showToast(
          'success',
          `Preset applied: ${res.catalogCreated ?? 0} canonical created, ${res.offeringsCreated ?? 0} offerings created, ${res.offeringsSkipped ?? 0} already existed.`
        );
        setDetailsCache({});
        await loadData();
      } else if (previewOnly && res.valid) {
        showToast('success', `Preset preview ready: ${res.totalRows} offering mapping(s) checked.`);
      }
    } catch (err) {
      showToast('error', extractApiError(err, 'Failed to apply subject preset.'));
    } finally {
      setPresetLoading(false);
    }
  };

  const toggleItem = <T,>(list: T[], value: T, setter: (next: T[]) => void) => {
    setter(list.includes(value) ? list.filter((x) => x !== value) : [...list, value]);
  };

  const activeBoards = boards.filter((b) => b.isActive);
  const totalMappingsCount = catalog.reduce((sum, c) => sum + (c._count?.subjects ?? 0), 0);

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">Subject Catalog</h2>
          <p className="mt-1 text-sm text-slate-600">
            Manage canonical shared subjects and map board-wise / class-wise offerings across
            Tamil Nadu State Board, CBSE, ICSE, and ISC (Classes 9–12).
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setDetailsCache({});
              void loadData();
            }}
            className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            Refresh
          </button>
          {isSuperAdmin && (
            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              New Canonical Subject
            </button>
          )}
        </div>
      </div>

      {!isSuperAdmin && (
        <div className="flex items-start gap-3 rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-900">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <p>
            Read-only catalog view. Use <strong>School Subjects</strong> in the sidebar to
            activate or deactivate subjects for your school.
          </p>
        </div>
      )}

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

      {/* Summary Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
            Canonical Subjects
          </p>
          <p className="mt-2 text-2xl font-bold text-slate-900">{catalog.length}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
            Active Canonical
          </p>
          <p className="mt-2 text-2xl font-bold text-emerald-700">
            {catalog.filter((c) => c.isActive).length}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
            Active Boards
          </p>
          <p className="mt-2 text-2xl font-bold text-slate-900">{activeBoards.length}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
            Mapped Offerings
          </p>
          <p className="mt-2 text-2xl font-bold text-blue-700">{totalMappingsCount}</p>
        </div>
      </div>

      {/* Tabs */}
      <div className="overflow-x-auto border-b border-slate-200">
        <nav aria-label="Subject catalog tabs" className="flex min-w-max gap-1">
          {[
            { key: 'catalog' as TabKey, label: 'Canonical Subjects', icon: BookOpen, show: true },
            { key: 'offerings' as TabKey, label: 'Board & Class Offerings', icon: Layers, show: true },
            { key: 'import' as TabKey, label: 'Bulk Import', icon: Upload, show: isSuperAdmin },
            { key: 'preset' as TabKey, label: 'Apply Preset Structure', icon: Sparkles, show: isSuperAdmin },
          ]
            .filter((t) => t.show)
            .map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setActiveTab(tab.key)}
                  className={`inline-flex min-h-11 items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-medium transition-colors ${
                    active
                      ? 'border-blue-600 text-blue-700'
                      : 'border-transparent text-slate-600 hover:border-slate-300 hover:text-slate-900'
                  }`}
                >
                  <Icon className="h-4 w-4" aria-hidden="true" />
                  {tab.label}
                </button>
              );
            })}
        </nav>
      </div>

      {/* Main Loading / Error States */}
      {loading ? (
        <div className="flex items-center justify-center rounded-xl border border-slate-200 bg-white py-16">
          <Loader2 className="mr-2 h-5 w-5 animate-spin text-blue-600" aria-hidden="true" />
          <span className="text-sm text-slate-600">Loading subject catalog...</span>
        </div>
      ) : error ? (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-6 text-center">
          <AlertCircle className="mx-auto h-8 w-8 text-rose-600" aria-hidden="true" />
          <p className="mt-2 text-sm font-medium text-rose-900">{error}</p>
          <button
            type="button"
            onClick={() => void loadData()}
            className="mt-4 inline-flex min-h-10 items-center gap-2 rounded-lg bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-700"
          >
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            Retry
          </button>
        </div>
      ) : (
        <>
          {/* TAB 1: CANONICAL CATALOG */}
          {activeTab === 'catalog' && (
            <div className="space-y-4">
              <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-center">
                <div className="relative flex-1">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
                  <input
                    type="search"
                    value={search}
                    onChange={(e) => {
                      setSearch(e.target.value);
                      setCatalogPage(1);
                    }}
                    placeholder="Search by code, name, or description..."
                    className="min-h-10 w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 text-sm text-slate-900 focus:border-blue-500 focus:outline-none"
                  />
                </div>
                <select
                  aria-label="Filter by status"
                  value={statusFilter}
                  onChange={(e) => {
                    setStatusFilter(e.target.value as 'all' | 'active' | 'inactive');
                    setCatalogPage(1);
                  }}
                  className="min-h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900"
                >
                  <option value="all">All statuses</option>
                  <option value="active">Active only</option>
                  <option value="inactive">Inactive only</option>
                </select>
              </div>

              {filteredCatalog.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-300 bg-white px-6 py-14 text-center">
                  <BookOpen className="mx-auto h-10 w-10 text-slate-400" aria-hidden="true" />
                  <h3 className="mt-3 text-base font-semibold text-slate-900">
                    {catalog.length === 0
                      ? 'No canonical subjects configured yet'
                      : 'No subjects match your filters'}
                  </h3>
                  <p className="mx-auto mt-1 max-w-md text-sm text-slate-500">
                    {catalog.length === 0 && isSuperAdmin
                      ? 'Create canonical subjects manually, upload a CSV/Excel file, or apply the Classes 9–12 preset structure.'
                      : 'Try adjusting your search query or status filter.'}
                  </p>
                  {catalog.length === 0 && isSuperAdmin && (
                    <div className="mt-5 flex flex-wrap justify-center gap-2">
                      <button
                        type="button"
                        onClick={openCreateModal}
                        className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
                      >
                        <Plus className="h-4 w-4" aria-hidden="true" />
                        Create Subject
                      </button>
                      <button
                        type="button"
                        onClick={() => setActiveTab('preset')}
                        className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                      >
                        <Sparkles className="h-4 w-4" aria-hidden="true" />
                        Apply Preset
                      </button>
                    </div>
                  )}
                </div>
              ) : (
                <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
                  <div className="overflow-x-auto">
                    <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
                      <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-600">
                        <tr>
                          <th className="px-4 py-3">Code</th>
                          <th className="px-4 py-3">Name</th>
                          <th className="px-4 py-3">Sharing</th>
                          <th className="px-4 py-3">Offerings</th>
                          <th className="px-4 py-3">Status</th>
                          <th className="px-4 py-3 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {pagedCatalog.map((entry) => (
                          <tr key={entry.id} className="hover:bg-slate-50">
                            <td className="whitespace-nowrap px-4 py-3 font-mono text-xs font-semibold text-slate-800">
                              {entry.code}
                            </td>
                            <td className="px-4 py-3">
                              <p className="font-medium text-slate-900">{entry.name}</p>
                              {entry.description && (
                                <p className="mt-0.5 line-clamp-1 text-xs text-slate-500">
                                  {entry.description}
                                </p>
                              )}
                            </td>
                            <td className="whitespace-nowrap px-4 py-3">
                              <span
                                className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs font-medium ${
                                  entry.isShared
                                    ? 'border-blue-200 bg-blue-50 text-blue-700'
                                    : 'border-slate-200 bg-slate-100 text-slate-700'
                                }`}
                              >
                                {entry.isShared ? 'Shared' : 'Dedicated'}
                              </span>
                            </td>
                            <td className="whitespace-nowrap px-4 py-3 text-slate-700">
                              {entry._count?.subjects ?? 0}
                            </td>
                            <td className="whitespace-nowrap px-4 py-3">
                              <span
                                className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs font-medium ${
                                  entry.isActive
                                    ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                                    : 'border-rose-200 bg-rose-50 text-rose-700'
                                }`}
                              >
                                {entry.isActive ? 'Active' : 'Inactive'}
                              </span>
                            </td>
                            <td className="whitespace-nowrap px-4 py-3 text-right">
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => void openMapModal(entry)}
                                  className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
                                >
                                  <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
                                  {isSuperAdmin ? 'Map' : 'View'}
                                </button>
                                {isSuperAdmin && (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => openEditModal(entry)}
                                      className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
                                    >
                                      <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                                      Edit
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setToggleTarget(entry)}
                                      className={`inline-flex min-h-8 items-center rounded-lg border px-2.5 py-1 text-xs font-medium ${
                                        entry.isActive
                                          ? 'border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100'
                                          : 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                                      }`}
                                    >
                                      {entry.isActive ? 'Deactivate' : 'Activate'}
                                    </button>
                                  </>
                                )}
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  {totalCatalogPages > 1 && (
                    <div className="flex items-center justify-between border-t border-slate-200 px-4 py-3 text-xs text-slate-600">
                      <span>
                        Page {safeCatalogPage} of {totalCatalogPages} ({filteredCatalog.length} total)
                      </span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          disabled={safeCatalogPage <= 1}
                          onClick={() => setCatalogPage((p) => Math.max(1, p - 1))}
                          className="inline-flex min-h-8 items-center rounded-lg border border-slate-200 px-2 disabled:opacity-40"
                        >
                          <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          disabled={safeCatalogPage >= totalCatalogPages}
                          onClick={() => setCatalogPage((p) => Math.min(totalCatalogPages, p + 1))}
                          className="inline-flex min-h-8 items-center rounded-lg border border-slate-200 px-2 disabled:opacity-40"
                        >
                          <ChevronRight className="h-4 w-4" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* TAB 2: BOARD & CLASS OFFERINGS */}
          {activeTab === 'offerings' && (
            <div className="space-y-4">
              <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-center">
                <div className="relative flex-1">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
                  <input
                    type="search"
                    value={offeringSearch}
                    onChange={(e) => {
                      setOfferingSearch(e.target.value);
                      setOfferingPage(1);
                    }}
                    placeholder="Search offering code, name, or board..."
                    className="min-h-10 w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 text-sm text-slate-900"
                  />
                </div>
                <select
                  aria-label="Filter by board"
                  value={boardFilter}
                  onChange={(e) => {
                    setBoardFilter(e.target.value);
                    setOfferingPage(1);
                  }}
                  className="min-h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900"
                >
                  <option value="all">All boards</option>
                  {boards.map((b) => (
                    <option key={b.id} value={b.code}>
                      {b.name} ({b.code})
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Filter by class"
                  value={gradeFilter}
                  onChange={(e) => {
                    setGradeFilter(e.target.value);
                    setOfferingPage(1);
                  }}
                  className="min-h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900"
                >
                  <option value="all">All classes</option>
                  {[9, 10, 11, 12].map((g) => (
                    <option key={g} value={String(g)}>
                      Class {g}
                    </option>
                  ))}
                </select>
              </div>

              {offeringsLoading ? (
                <div className="flex items-center justify-center rounded-xl border border-slate-200 bg-white py-14">
                  <Loader2 className="mr-2 h-5 w-5 animate-spin text-blue-600" aria-hidden="true" />
                  <span className="text-sm text-slate-600">Loading board & class offerings...</span>
                </div>
              ) : filteredOfferings.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-300 bg-white px-6 py-14 text-center">
                  <Layers className="mx-auto h-10 w-10 text-slate-400" aria-hidden="true" />
                  <h3 className="mt-3 text-base font-semibold text-slate-900">
                    No subject offerings mapped yet
                  </h3>
                  <p className="mt-1 text-sm text-slate-500">
                    Map canonical subjects to Tamil Nadu State Board, CBSE, ICSE, or ISC for Classes
                    9–12 using the Canonical Subjects tab or Apply Preset Structure.
                  </p>
                </div>
              ) : (
                <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
                  <div className="overflow-x-auto">
                    <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
                      <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-600">
                        <tr>
                          <th className="px-4 py-3">Board</th>
                          <th className="px-4 py-3">Class</th>
                          <th className="px-4 py-3">Offering Code</th>
                          <th className="px-4 py-3">Subject</th>
                          <th className="px-4 py-3">Canonical</th>
                          <th className="px-4 py-3">Scope</th>
                          <th className="px-4 py-3">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {pagedOfferings.map((row) => (
                          <tr key={row.id} className="hover:bg-slate-50">
                            <td className="px-4 py-3">
                              <span className="font-medium text-slate-900">
                                {row.gradeLevel.board.name}
                              </span>
                              <span className="ml-1.5 text-xs text-slate-500">
                                ({row.gradeLevel.board.code})
                              </span>
                            </td>
                            <td className="whitespace-nowrap px-4 py-3 text-slate-700">
                              Class {row.gradeLevel.gradeNumber}
                            </td>
                            <td className="whitespace-nowrap px-4 py-3 font-mono text-xs text-slate-800">
                              {row.code}
                            </td>
                            <td className="px-4 py-3 font-medium text-slate-900">{row.name}</td>
                            <td className="whitespace-nowrap px-4 py-3 font-mono text-xs text-blue-700">
                              {row.catalogCode}
                            </td>
                            <td className="whitespace-nowrap px-4 py-3 text-xs text-slate-600">
                              {row.schoolId ? 'School-specific' : 'Global board'}
                            </td>
                            <td className="whitespace-nowrap px-4 py-3">
                              <span
                                className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs font-medium ${
                                  row.isActive && row.catalogIsActive && !row.isArchived
                                    ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                                    : 'border-rose-200 bg-rose-50 text-rose-700'
                                }`}
                              >
                                {row.isArchived
                                  ? 'Archived'
                                  : !row.catalogIsActive
                                    ? 'Catalog Inactive'
                                    : row.isActive
                                      ? 'Active'
                                      : 'Inactive'}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  {totalOfferingPages > 1 && (
                    <div className="flex items-center justify-between border-t border-slate-200 px-4 py-3 text-xs text-slate-600">
                      <span>
                        Page {safeOfferingPage} of {totalOfferingPages} ({filteredOfferings.length} total)
                      </span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          disabled={safeOfferingPage <= 1}
                          onClick={() => setOfferingPage((p) => Math.max(1, p - 1))}
                          className="inline-flex min-h-8 items-center rounded-lg border border-slate-200 px-2 disabled:opacity-40"
                        >
                          <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          disabled={safeOfferingPage >= totalOfferingPages}
                          onClick={() => setOfferingPage((p) => Math.min(totalOfferingPages, p + 1))}
                          className="inline-flex min-h-8 items-center rounded-lg border border-slate-200 px-2 disabled:opacity-40"
                        >
                          <ChevronRight className="h-4 w-4" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* TAB 3: BULK IMPORT */}
          {activeTab === 'import' && isSuperAdmin && (
            <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-6">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h3 className="text-base font-semibold text-slate-900">
                    Bulk Subject Catalog Import
                  </h3>
                  <p className="mt-1 text-sm text-slate-600">
                    Upload CSV, Excel (.xlsx), or JSON to register canonical subjects and map
                    board/class offerings atomically. Templates are header-only.
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={templateLoading !== null}
                    onClick={() => void handleDownloadTemplate('csv')}
                    className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <Download className="h-4 w-4" aria-hidden="true" />
                    {templateLoading === 'csv' ? 'Downloading...' : 'CSV Template'}
                  </button>
                  <button
                    type="button"
                    disabled={templateLoading !== null}
                    onClick={() => void handleDownloadTemplate('xlsx')}
                    className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <Download className="h-4 w-4" aria-hidden="true" />
                    {templateLoading === 'xlsx' ? 'Downloading...' : 'Excel Template'}
                  </button>
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-sm font-medium text-slate-700">Format</label>
                  <select
                    value={importFormat}
                    onChange={(e) => {
                      setImportFormat(e.target.value as 'csv' | 'xlsx' | 'json');
                      setImportResult(null);
                    }}
                    className="mt-1.5 min-h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
                  >
                    <option value="csv">CSV (.csv)</option>
                    <option value="xlsx">Excel (.xlsx)</option>
                    <option value="json">JSON array</option>
                  </select>
                </div>
              </div>

              {importFormat === 'json' ? (
                <div>
                  <label className="block text-sm font-medium text-slate-700">JSON Rows</label>
                  <textarea
                    rows={6}
                    value={importJsonText}
                    onChange={(e) => setImportJsonText(e.target.value)}
                    placeholder='[{"catalogCode":"PHYSICS","catalogName":"Physics","boardCode":"CBSE","gradeNumber":11}]'
                    className="mt-1.5 w-full rounded-lg border border-slate-300 p-3 font-mono text-xs text-slate-900"
                  />
                </div>
              ) : (
                <div>
                  <label className="block text-sm font-medium text-slate-700">
                    Upload {importFormat.toUpperCase()} File
                  </label>
                  <input
                    type="file"
                    accept={importFormat === 'csv' ? '.csv,text/csv' : '.xlsx'}
                    onChange={(e) => {
                      setImportFile(e.target.files?.[0] || null);
                      setImportResult(null);
                    }}
                    className="mt-1.5 block w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm text-slate-700 file:mr-4 file:rounded-lg file:border-0 file:bg-blue-600 file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-white hover:file:bg-blue-700"
                  />
                </div>
              )}

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={importLoading}
                  onClick={() => void executeBulkImport(true)}
                  className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                >
                  {importLoading && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                  Validate Preview
                </button>
                <button
                  type="button"
                  disabled={importLoading || (importResult !== null && !importResult.valid)}
                  onClick={() => setImportConfirmOpen(true)}
                  className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
                >
                  <Upload className="h-4 w-4" aria-hidden="true" />
                  Commit Import
                </button>
              </div>

              {importResult && (
                <div
                  className={`rounded-xl border p-4 text-sm ${
                    importResult.valid
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                      : 'border-rose-200 bg-rose-50 text-rose-900'
                  }`}
                >
                  <p className="font-semibold">
                    {importResult.valid
                      ? importResult.previewOnly
                        ? `Preview valid: ${importResult.validRows ?? importResult.totalRows} row(s) passed validation.`
                        : `Committed: ${importResult.catalogCreated ?? 0} catalog created, ${importResult.catalogSkipped ?? 0} skipped, ${importResult.offeringsCreated ?? 0} offerings created, ${importResult.offeringsSkipped ?? 0} skipped.`
                      : `Validation failed with ${importResult.errorCount ?? importResult.errors?.length ?? 0} error(s).`}
                  </p>
                  {importResult.errors && importResult.errors.length > 0 && (
                    <ul className="mt-3 max-h-56 space-y-1 overflow-y-auto text-xs">
                      {importResult.errors.map((err, idx) => (
                        <li key={`${err.rowNumber}-${err.field}-${idx}`}>
                          Row {err.rowNumber} ({err.field}): {err.message}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>
          )}

          {/* TAB 4: APPLY PRESET STRUCTURE */}
          {activeTab === 'preset' && isSuperAdmin && (
            <div className="space-y-5 rounded-xl border border-slate-200 bg-white p-6">
              <div>
                <h3 className="text-base font-semibold text-slate-900">
                  Apply Standard Classes 9–12 Subject Structure
                </h3>
                <p className="mt-1 text-sm text-slate-600">
                  Idempotently creates shared canonical subjects and global offerings without
                  duplicating master records or inserting syllabus, chapter, topic, or question data.
                </p>
              </div>

              <div className="grid gap-4 md:grid-cols-2">
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                    Classes 9 & 10 ({PRESET_CLASSES_9_10.length} subjects)
                  </p>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {PRESET_CLASSES_9_10.map((s) => (
                      <span
                        key={s}
                        className="rounded-full border border-slate-200 bg-white px-2.5 py-0.5 text-xs font-medium text-slate-700"
                      >
                        {s}
                      </span>
                    ))}
                  </div>
                </div>
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                    Classes 11 & 12 ({PRESET_CLASSES_11_12.length} subjects)
                  </p>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {PRESET_CLASSES_11_12.map((s) => (
                      <span
                        key={s}
                        className="rounded-full border border-blue-200 bg-blue-50 px-2.5 py-0.5 text-xs font-medium text-blue-800"
                      >
                        {s}
                      </span>
                    ))}
                  </div>
                </div>
              </div>

              <div className="grid gap-6 md:grid-cols-2">
                <div>
                  <p className="text-sm font-medium text-slate-700">Target Boards</p>
                  <div className="mt-2 space-y-2">
                    {activeBoards.map((b) => (
                      <label key={b.id} className="flex items-center gap-2.5 text-sm text-slate-700">
                        <input
                          type="checkbox"
                          checked={presetBoardCodes.includes(b.code)}
                          onChange={() =>
                            toggleItem(presetBoardCodes, b.code, setPresetBoardCodes)
                          }
                          className="h-4 w-4 rounded border-slate-300 text-blue-600"
                        />
                        <span>
                          {b.name} <span className="text-xs text-slate-500">({b.code})</span>
                        </span>
                      </label>
                    ))}
                  </div>
                </div>
                <div>
                  <p className="text-sm font-medium text-slate-700">Target Classes</p>
                  <div className="mt-2 flex flex-wrap gap-3">
                    {[9, 10, 11, 12].map((g) => (
                      <label key={g} className="flex items-center gap-2 text-sm text-slate-700">
                        <input
                          type="checkbox"
                          checked={presetGrades.includes(g)}
                          onChange={() => toggleItem(presetGrades, g, setPresetGrades)}
                          className="h-4 w-4 rounded border-slate-300 text-blue-600"
                        />
                        Class {g}
                      </label>
                    ))}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={presetLoading || presetBoardCodes.length === 0 || presetGrades.length === 0}
                  onClick={() => void executePreset(true)}
                  className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                >
                  {presetLoading && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                  Preview Preset
                </button>
                <button
                  type="button"
                  disabled={presetLoading || presetBoardCodes.length === 0 || presetGrades.length === 0}
                  onClick={() => setPresetConfirmOpen(true)}
                  className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
                >
                  <Sparkles className="h-4 w-4" aria-hidden="true" />
                  Apply Preset Structure
                </button>
              </div>

              {presetResult && (
                <div
                  className={`rounded-xl border p-4 text-sm ${
                    presetResult.valid
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                      : 'border-rose-200 bg-rose-50 text-rose-900'
                  }`}
                >
                  {presetResult.previewOnly
                    ? `Preview OK: ${presetResult.totalRows} board/class subject mapping(s) validated across ${presetBoardCodes.length} board(s). No records written.`
                    : `Applied: ${presetResult.catalogCreated ?? 0} canonical subject(s) created, ${presetResult.catalogSkipped ?? 0} reused, ${presetResult.offeringsCreated ?? 0} new offering(s) created, ${presetResult.offeringsSkipped ?? 0} already existed.`}
                </div>
              )}
            </div>
          )}
        </>
      )}

      {/* Create / Edit Modal */}
      {formOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => !formSubmitting && setFormOpen(false)}
        >
          <div
            className="w-full max-w-lg rounded-xl border border-slate-200 bg-white p-6 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-semibold text-slate-900">
                {editing ? 'Edit Canonical Subject' : 'Create Canonical Subject'}
              </h3>
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                aria-label="Close modal"
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            <form onSubmit={handleSaveCatalog} className="mt-4 space-y-4">
              {formError && (
                <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
                  {formError}
                </div>
              )}
              <div>
                <label className="block text-sm font-medium text-slate-700">Canonical Code</label>
                <input
                  type="text"
                  required
                  disabled={Boolean(editing)}
                  value={formCode}
                  onChange={(e) => setFormCode(e.target.value.toUpperCase())}
                  placeholder="e.g. PHYSICS"
                  className="mt-1 min-h-10 w-full rounded-lg border border-slate-300 px-3 font-mono text-sm uppercase disabled:bg-slate-100 disabled:text-slate-500"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700">Subject Name</label>
                <input
                  type="text"
                  required
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  placeholder="e.g. Physics"
                  className="mt-1 min-h-10 w-full rounded-lg border border-slate-300 px-3 text-sm"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700">
                  Description <span className="text-slate-400">(optional)</span>
                </label>
                <textarea
                  rows={2}
                  value={formDesc}
                  onChange={(e) => setFormDesc(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <label className="flex items-center gap-2 text-sm text-slate-700">
                <input
                  type="checkbox"
                  checked={formShared}
                  onChange={(e) => setFormShared(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-blue-600"
                />
                Shared across multiple boards and classes
              </label>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  disabled={formSubmitting}
                  onClick={() => setFormOpen(false)}
                  className="min-h-10 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={formSubmitting}
                  className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
                >
                  {formSubmitting && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                  {editing ? 'Save Changes' : 'Create Subject'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Map / View Offerings Modal */}
      {mapTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => !mapSubmitting && setMapTarget(null)}
        >
          <div
            className="max-h-[90dvh] w-full max-w-2xl overflow-y-auto rounded-xl border border-slate-200 bg-white p-6 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-lg font-semibold text-slate-900">
                  {mapTarget.name}{' '}
                  <span className="font-mono text-sm font-normal text-slate-500">
                    ({mapTarget.code})
                  </span>
                </h3>
                <p className="text-xs text-slate-500">
                  Existing board/class offerings and mapping controls
                </p>
              </div>
              <button
                type="button"
                onClick={() => setMapTarget(null)}
                aria-label="Close modal"
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            {mapError && (
              <div className="mt-4 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
                {mapError}
              </div>
            )}

            <div className="mt-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Mapped Offerings ({mapDetail?.subjects.length ?? 0})
              </p>
              {mapDetailLoading ? (
                <p className="mt-2 flex items-center text-sm text-slate-500">
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />
                  Loading offerings...
                </p>
              ) : !mapDetail || mapDetail.subjects.length === 0 ? (
                <p className="mt-2 text-sm text-slate-500">No offerings mapped yet.</p>
              ) : (
                <div className="mt-2 flex flex-wrap gap-2">
                  {mapDetail.subjects.map((sub) => (
                    <span
                      key={sub.id}
                      className="inline-flex items-center rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700"
                    >
                      {sub.gradeLevel.board.code} · Class {sub.gradeLevel.gradeNumber} ({sub.code})
                    </span>
                  ))}
                </div>
              )}
            </div>

            {isSuperAdmin && (
              <form onSubmit={handleMapSubmit} className="mt-6 space-y-4 border-t border-slate-200 pt-5">
                <p className="text-sm font-semibold text-slate-900">Map to Boards & Classes</p>
                <div>
                  <p className="text-xs font-medium text-slate-600">Boards</p>
                  <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {activeBoards.map((b) => (
                      <label key={b.id} className="flex items-center gap-2 text-sm text-slate-700">
                        <input
                          type="checkbox"
                          checked={selectedBoardCodes.includes(b.code)}
                          onChange={() =>
                            toggleItem(selectedBoardCodes, b.code, setSelectedBoardCodes)
                          }
                          className="h-4 w-4 rounded border-slate-300 text-blue-600"
                        />
                        {b.name} ({b.code})
                      </label>
                    ))}
                  </div>
                </div>
                <div>
                  <p className="text-xs font-medium text-slate-600">Classes</p>
                  <div className="mt-2 flex flex-wrap gap-3">
                    {[9, 10, 11, 12].map((g) => (
                      <label key={g} className="flex items-center gap-2 text-sm text-slate-700">
                        <input
                          type="checkbox"
                          checked={selectedGrades.includes(g)}
                          onChange={() => toggleItem(selectedGrades, g, setSelectedGrades)}
                          className="h-4 w-4 rounded border-slate-300 text-blue-600"
                        />
                        Class {g}
                      </label>
                    ))}
                  </div>
                </div>
                <div className="max-w-xs">
                  <label className="block text-xs font-medium text-slate-600">
                    Curriculum Version
                  </label>
                  <input
                    type="text"
                    value={mapCurriculumVersion}
                    onChange={(e) => setMapCurriculumVersion(e.target.value)}
                    className="mt-1 min-h-9 w-full rounded-lg border border-slate-300 px-3 text-sm"
                  />
                </div>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setMapTarget(null)}
                    className="min-h-10 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700"
                  >
                    Close
                  </button>
                  <button
                    type="submit"
                    disabled={mapSubmitting}
                    className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
                  >
                    {mapSubmitting && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                    Map Offerings
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* Confirm Activate / Deactivate */}
      <ConfirmDialog
        open={Boolean(toggleTarget)}
        title={toggleTarget?.isActive ? 'Deactivate Canonical Subject?' : 'Activate Canonical Subject?'}
        message={
          toggleTarget?.isActive
            ? `Deactivating "${toggleTarget?.name}" hides all linked board/class offerings from students and teachers without deleting existing records.`
            : `Activating "${toggleTarget?.name}" restores visibility for active board/class offerings.`
        }
        confirmLabel={toggleTarget?.isActive ? 'Deactivate' : 'Activate'}
        variant={toggleTarget?.isActive ? 'danger' : 'default'}
        loading={toggleLoading}
        onConfirm={() => void handleConfirmToggle()}
        onCancel={() => setToggleTarget(null)}
      />

      {/* Confirm Bulk Import Commit */}
      <ConfirmDialog
        open={importConfirmOpen}
        title="Commit Bulk Subject Import?"
        message="This will atomically create valid canonical subjects and map board/class offerings. Existing matching entries will be skipped safely."
        confirmLabel="Commit Import"
        loading={importLoading}
        onConfirm={() => void executeBulkImport(false)}
        onCancel={() => setImportConfirmOpen(false)}
      />

      {/* Confirm Apply Preset */}
      <ConfirmDialog
        open={presetConfirmOpen}
        title="Apply Standard Subject Preset?"
        message={`Map the Classes 9–12 canonical subjects to ${presetBoardCodes.join(', ')} for classes ${presetGrades.join(', ')}. Existing records are preserved and zero chapters/topics/questions are created.`}
        confirmLabel="Apply Preset"
        loading={presetLoading}
        onConfirm={() => void executePreset(false)}
        onCancel={() => setPresetConfirmOpen(false)}
      />
    </div>
  );
}
