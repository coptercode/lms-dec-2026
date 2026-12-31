import { useCallback, useEffect, useState } from 'react';
import { Megaphone, RefreshCw, Trash2 } from 'lucide-react';
import { DataTable, type DataColumn } from '../../components/ui/DataTable';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { useToast } from '../../components/ui/toastContext';
import { ROLE_CONFIG } from '../../config/roles';
import { platformService, type SchoolRecord } from '../../services/platformService';
import { adminService, type AnnouncementRecord, type SectionItem } from '../../services/adminService';
import { extractApiError } from '../../services/subjectCatalogService';
import type { Role } from '../../types/auth';

export function AnnouncementsPage() {
  const { showToast } = useToast();
  const [schools, setSchools] = useState<SchoolRecord[]>([]);
  const [schoolId, setSchoolId] = useState('');
  const [sections, setSections] = useState<SectionItem[]>([]);
  const [items, setItems] = useState<AnnouncementRecord[]>([]);
  const [loading, setLoading] = useState(false);

  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [targetRole, setTargetRole] = useState<'' | Role>('');
  const [sectionId, setSectionId] = useState('');

  useEffect(() => {
    void platformService
      .listSchools({ page: 1, limit: 100 })
      .then((res) => {
        setSchools(res.items);
        if (res.items.length > 0 && !schoolId) setSchoolId(res.items[0].id);
      })
      .catch(() => {});
  }, [schoolId]);

  const loadAll = useCallback(async () => {
    if (!schoolId) return;
    setLoading(true);
    try {
      const [ann, sec] = await Promise.all([
        adminService.listAnnouncements({ schoolId, page: 1, limit: 50 }),
        adminService.listSections(schoolId),
      ]);
      setItems(ann.items);
      setSections(sec);
    } catch (err) {
      showToast('error', extractApiError(err, 'Failed to load announcements.'));
    } finally {
      setLoading(false);
    }
  }, [schoolId, showToast]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const cols: Array<DataColumn<AnnouncementRecord>> = [
    {
      key: 'title',
      header: 'Announcement',
      render: (a) => (
        <div>
          <p className="font-medium text-slate-900">{a.title}</p>
          <p className="mt-0.5 max-w-xl truncate text-xs text-slate-600">{a.body}</p>
        </div>
      ),
    },
    {
      key: 'target',
      header: 'Audience',
      render: (a) => (
        <div className="flex flex-wrap gap-1">
          <StatusBadge label={a.targetRole ? ROLE_CONFIG[a.targetRole]?.label || a.targetRole : 'All Roles'} variant="info" />
          {a.section && <StatusBadge label={`${a.section.classRoom?.name || ''} ${a.section.name}`} variant="neutral" />}
        </div>
      ),
    },
    { key: 'date', header: 'Posted', className: 'whitespace-nowrap text-xs text-slate-500', render: (a) => new Date(a.createdAt).toLocaleString() },
    {
      key: 'actions',
      header: 'Actions',
      headerClassName: 'text-right',
      className: 'text-right',
      render: (a) => (
        <button
          type="button"
          onClick={async () => {
            await adminService.deleteAnnouncement(a.id, schoolId);
            showToast('success', 'Announcement deleted.');
            await loadAll();
          }}
          className="rounded-lg border border-rose-200 bg-rose-50 px-2 py-1 text-xs text-rose-700"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      ),
    },
  ];

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">Announcements & Notifications</h2>
          <p className="mt-1 text-sm text-slate-600">
            Broadcast targeted announcements to schools, sections, or roles. Dispatches internal notifications automatically.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <select aria-label="Select school" value={schoolId} onChange={(e) => setSchoolId(e.target.value)} className="min-h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm">
            <option value="">Select school...</option>
            {schools.map((s) => <option key={s.id} value={s.id}>{s.name} ({s.code})</option>)}
          </select>
          <button type="button" onClick={() => void loadAll()} className="inline-flex min-h-10 items-center rounded-lg border border-slate-300 bg-white px-3">
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {schoolId && (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            try {
              await adminService.createAnnouncement({
                schoolId,
                title: title.trim(),
                body: body.trim(),
                targetRole: targetRole || null,
                sectionId: sectionId || null,
              });
              setTitle('');
              setBody('');
              showToast('success', 'Announcement published.');
              await loadAll();
            } catch (err) {
              showToast('error', extractApiError(err, 'Failed to publish announcement.'));
            }
          }}
          className="space-y-3 rounded-xl border border-slate-200 bg-white p-5"
        >
          <div className="grid gap-3 sm:grid-cols-3">
            <input type="text" required placeholder="Announcement title" value={title} onChange={(e) => setTitle(e.target.value)} className="min-h-10 rounded-lg border border-slate-300 px-3 text-sm" />
            <select value={targetRole} onChange={(e) => setTargetRole(e.target.value as '' | Role)} className="min-h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm">
              <option value="">All active roles</option>
              <option value="student">Students</option>
              <option value="teacher">Faculty</option>
              <option value="parent">Parents</option>
              <option value="super_admin">Admins</option>
            </select>
            <select value={sectionId} onChange={(e) => setSectionId(e.target.value)} className="min-h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm">
              <option value="">All sections (school-wide)</option>
              {sections.map((s) => <option key={s.id} value={s.id}>{s.classRoom?.name} – {s.name}</option>)}
            </select>
          </div>
          <textarea required rows={3} placeholder="Announcement message..." value={body} onChange={(e) => setBody(e.target.value)} className="w-full rounded-lg border border-slate-300 p-3 text-sm" />
          <button type="submit" className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-blue-600 px-4 text-sm font-semibold text-white">
            <Megaphone className="h-4 w-4" /> Publish Announcement
          </button>
        </form>
      )}

      <DataTable columns={cols} rows={items} rowKey={(a) => a.id} loading={loading} emptyTitle="No announcements published yet" />
    </div>
  );
}
