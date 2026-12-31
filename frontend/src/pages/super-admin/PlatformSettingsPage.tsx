import { useCallback, useEffect, useMemo, useState } from 'react';
import { Edit3, Loader2, Plus, RefreshCw, Search, Settings2 } from 'lucide-react';
import { DataTable, type DataColumn } from '../../components/ui/DataTable';
import { Modal } from '../../components/ui/Modal';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { useToast } from '../../components/ui/toastContext';
import { platformService, type PlatformSettingRecord } from '../../services/platformService';
import { extractApiError } from '../../services/subjectCatalogService';

export function PlatformSettingsPage() {
  const { showToast } = useToast();
  const [settings, setSettings] = useState<PlatformSettingRecord[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Modal state
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<PlatformSettingRecord | null>(null);
  const [formKey, setFormKey] = useState('');
  const [formJson, setFormJson] = useState('{}');
  const [formError, setFormError] = useState<string | null>(null);

  // Save confirmation state
  const [pendingSave, setPendingSave] = useState<{ key: string; value: unknown } | null>(null);
  const [saveBusy, setSaveBusy] = useState(false);

  const loadSettings = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await platformService.listPlatformSettings();
      setSettings(list);
    } catch (err) {
      setError(extractApiError(err, 'Unable to load platform settings.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSettings();
  }, [loadSettings]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return settings;
    return settings.filter(
      (s) =>
        s.key.toLowerCase().includes(q) ||
        JSON.stringify(s.value).toLowerCase().includes(q)
    );
  }, [settings, search]);

  const openCreate = () => {
    setEditing(null);
    setFormKey('');
    setFormJson('{\n  \n}');
    setFormError(null);
    setFormOpen(true);
  };

  const openEdit = (setting: PlatformSettingRecord) => {
    setEditing(setting);
    setFormKey(setting.key);
    setFormJson(JSON.stringify(setting.value, null, 2));
    setFormError(null);
    setFormOpen(true);
  };

  const handleValidateBeforeConfirm = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const key = formKey.trim();
    if (!/^[a-zA-Z0-9._:-]{2,100}$/.test(key)) {
      setFormError('Key must be 2–100 characters (letters, digits, dot, underscore, colon, or hyphen).');
      return;
    }
    let parsedValue: unknown;
    try {
      parsedValue = JSON.parse(formJson);
    } catch {
      setFormError('Invalid JSON value. Enter valid JSON (object, array, string, number, boolean, or null).');
      return;
    }
    setPendingSave({ key, value: parsedValue });
  };

  const handleConfirmSave = async () => {
    if (!pendingSave) return;
    setSaveBusy(true);
    try {
      await platformService.upsertPlatformSetting(pendingSave.key, pendingSave.value);
      showToast('success', `Saved setting "${pendingSave.key}".`);
      setPendingSave(null);
      setFormOpen(false);
      await loadSettings();
    } catch (err) {
      showToast('error', extractApiError(err, 'Failed to save platform setting.'));
      setPendingSave(null);
    } finally {
      setSaveBusy(false);
    }
  };

  const columns: Array<DataColumn<PlatformSettingRecord>> = [
    {
      key: 'key',
      header: 'Setting Key',
      render: (s) => (
        <span className="font-mono text-xs font-semibold text-slate-900">{s.key}</span>
      ),
    },
    {
      key: 'value',
      header: 'JSON Value',
      render: (s) => (
        <pre className="max-w-lg overflow-x-auto rounded-lg bg-slate-50 px-2.5 py-1.5 font-mono text-xs text-slate-700">
          {JSON.stringify(s.value)}
        </pre>
      ),
    },
    {
      key: 'updatedAt',
      header: 'Last Updated',
      className: 'whitespace-nowrap text-xs text-slate-500',
      render: (s) => new Date(s.updatedAt).toLocaleString(),
    },
    {
      key: 'actions',
      header: 'Action',
      headerClassName: 'text-right',
      className: 'whitespace-nowrap text-right',
      render: (s) => (
        <button
          type="button"
          onClick={() => openEdit(s)}
          className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
        >
          <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
          Edit
        </button>
      ),
    },
  ];

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">Platform Settings</h2>
          <p className="mt-1 text-sm text-slate-600">
            View and update global JSON configuration keys stored in the backend database.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => void loadSettings()}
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
            Add Setting
          </button>
        </div>
      </div>

      <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-4">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by key or JSON content..."
            className="min-h-10 w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 text-sm"
          />
        </div>
      </div>

      <DataTable
        columns={columns}
        rows={filtered}
        rowKey={(s) => s.id}
        loading={loading}
        loadingMessage="Loading platform settings..."
        error={error}
        onRetry={() => void loadSettings()}
        emptyTitle="No platform settings found"
        emptyDescription="Add configuration keys using the Add Setting button."
        emptyAction={
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-1.5 text-xs font-semibold text-white"
          >
            <Settings2 className="h-3.5 w-3.5" aria-hidden="true" />
            Add Setting
          </button>
        }
      />

      <Modal
        open={formOpen}
        title={editing ? `Edit Setting: ${editing.key}` : 'Add Platform Setting'}
        subtitle="Value must be valid JSON. Changes are audited in security logs."
        busy={saveBusy}
        onClose={() => setFormOpen(false)}
      >
        <form onSubmit={handleValidateBeforeConfirm} className="space-y-4">
          {formError && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
              {formError}
            </div>
          )}
          <div>
            <label className="block text-sm font-medium text-slate-700">Key</label>
            <input
              type="text"
              required
              disabled={Boolean(editing)}
              value={formKey}
              onChange={(e) => setFormKey(e.target.value)}
              placeholder="e.g. default_storage_limit_mb"
              className="mt-1 min-h-10 w-full rounded-lg border border-slate-300 px-3 font-mono text-sm disabled:bg-slate-100 disabled:text-slate-500"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700">JSON Value</label>
            <textarea
              rows={8}
              required
              value={formJson}
              onChange={(e) => setFormJson(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 p-3 font-mono text-xs text-slate-900"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="min-h-10 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
            >
              {saveBusy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
              Validate & Save
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(pendingSave)}
        title="Save Platform Setting?"
        message={`Persist setting "${pendingSave?.key || ''}" to the platform database? This affects global application configuration.`}
        confirmLabel="Confirm Save"
        loading={saveBusy}
        onConfirm={() => void handleConfirmSave()}
        onCancel={() => setPendingSave(null)}
      />
    </div>
  );
}
