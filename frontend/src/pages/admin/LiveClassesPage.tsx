import { useCallback, useEffect, useState } from 'react';
import { ExternalLink, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { DataTable, type DataColumn } from '../../components/ui/DataTable';
import { useToast } from '../../components/ui/toastContext';
import { platformService, type SchoolRecord } from '../../services/platformService';
import { sa3Service } from '../../services/sa3Service';
import {
  adminService,
  type LiveClassRecord,
  type SectionItem,
  type SubjectItem,
} from '../../services/adminService';
import { extractApiError } from '../../services/subjectCatalogService';
import type { UserProfile } from '../../types/auth';

export function LiveClassesPage() {
  const { showToast } = useToast();
  const [schools, setSchools] = useState<SchoolRecord[]>([]);
  const [schoolId, setSchoolId] = useState('');
  const [classes, setClasses] = useState<LiveClassRecord[]>([]);
  const [sections, setSections] = useState<SectionItem[]>([]);
  const [subjects, setSubjects] = useState<SubjectItem[]>([]);
  const [faculty, setFaculty] = useState<UserProfile[]>([]);
  const [loading, setLoading] = useState(false);

  const [title, setTitle] = useState('');
  const [meetingUrl, setMeetingUrl] = useState('');
  const [sectionId, setSectionId] = useState('');
  const [subjectId, setSubjectId] = useState('');
  const [teacherId, setTeacherId] = useState('');
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');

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
      const [lc, sec, sub, fac] = await Promise.all([
        adminService.listLiveClasses({ schoolId, page: 1, limit: 50 }),
        adminService.listSections(schoolId),
        adminService.listSubjects({ schoolId }),
        sa3Service.listUsers({ schoolId, role: 'teacher', limit: 100 }),
      ]);
      setClasses(lc.items);
      setSections(sec);
      setSubjects(sub);
      setFaculty(fac.items);
    } catch (err) {
      showToast('error', extractApiError(err, 'Failed to load live classes.'));
    } finally {
      setLoading(false);
    }
  }, [schoolId, showToast]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const cols: Array<DataColumn<LiveClassRecord>> = [
    {
      key: 'title',
      header: 'Session',
      render: (c) => (
        <div>
          <p className="font-medium text-slate-900">{c.title}</p>
          <p className="text-xs text-slate-500">
            {c.section?.classRoom?.name} {c.section?.name} · {c.subject?.name}
          </p>
        </div>
      ),
    },
    { key: 'teacher', header: 'Faculty', className: 'text-xs text-slate-700', render: (c) => c.teacher?.user?.fullName || '—' },
    {
      key: 'time',
      header: 'Schedule',
      className: 'text-xs text-slate-600',
      render: (c) => `${new Date(c.scheduledStart).toLocaleString()} → ${new Date(c.scheduledEnd).toLocaleTimeString()}`,
    },
    {
      key: 'link',
      header: 'Meeting',
      render: (c) => (
        <a href={c.meetingUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:underline">
          Join <ExternalLink className="h-3 w-3" />
        </a>
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      headerClassName: 'text-right',
      className: 'text-right',
      render: (c) => (
        <button
          type="button"
          onClick={async () => {
            await adminService.deleteLiveClass(c.id, schoolId);
            showToast('success', 'Live class removed.');
            await loadAll();
          }}
          className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2 py-1 text-xs text-rose-700"
        >
          <Trash2 className="h-3.5 w-3.5" /> Delete
        </button>
      ),
    },
  ];

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">Live Classes</h2>
          <p className="mt-1 text-sm text-slate-600">
            Schedule live sessions with real meeting links (Zoom / Google Meet / Jitsi / LiveKit).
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
              await adminService.createLiveClass({
                schoolId,
                title: title.trim(),
                meetingUrl: meetingUrl.trim(),
                sectionId,
                subjectId,
                ...(teacherId ? { teacherId } : {}),
                scheduledStart: new Date(start).toISOString(),
                scheduledEnd: new Date(end).toISOString(),
              });
              setTitle('');
              setMeetingUrl('');
              showToast('success', 'Live class scheduled.');
              await loadAll();
            } catch (err) {
              showToast('error', extractApiError(err, 'Failed to schedule live class.'));
            }
          }}
          className="grid gap-3 rounded-xl border border-slate-200 bg-white p-5 sm:grid-cols-2 lg:grid-cols-4"
        >
          <input type="text" required placeholder="Class title" value={title} onChange={(e) => setTitle(e.target.value)} className="min-h-10 rounded-lg border border-slate-300 px-3 text-sm" />
          <input type="url" required placeholder="https://meet..." value={meetingUrl} onChange={(e) => setMeetingUrl(e.target.value)} className="min-h-10 rounded-lg border border-slate-300 px-3 text-sm" />
          <select required value={sectionId} onChange={(e) => setSectionId(e.target.value)} className="min-h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm">
            <option value="">Section...</option>
            {sections.map((s) => <option key={s.id} value={s.id}>{s.classRoom?.name} – {s.name}</option>)}
          </select>
          <select required value={subjectId} onChange={(e) => setSubjectId(e.target.value)} className="min-h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm">
            <option value="">Subject...</option>
            {subjects.map((sub) => <option key={sub.id} value={sub.id}>{sub.name}</option>)}
          </select>
          <select value={teacherId} onChange={(e) => setTeacherId(e.target.value)} className="min-h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm">
            <option value="">Faculty (opt)</option>
            {faculty.map((f) => f.teacherProfile ? <option key={f.teacherProfile.id} value={f.teacherProfile.id}>{f.fullName}</option> : null)}
          </select>
          <input type="datetime-local" required value={start} onChange={(e) => setStart(e.target.value)} className="min-h-10 rounded-lg border border-slate-300 px-3 text-sm" />
          <input type="datetime-local" required value={end} onChange={(e) => setEnd(e.target.value)} className="min-h-10 rounded-lg border border-slate-300 px-3 text-sm" />
          <button type="submit" className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 text-sm font-semibold text-white">
            <Plus className="h-4 w-4" /> Schedule Class
          </button>
        </form>
      )}

      <DataTable columns={cols} rows={classes} rowKey={(c) => c.id} loading={loading} emptyTitle="No live classes scheduled" emptyDescription="Schedule a session with a real external meeting URL above." />
    </div>
  );
}
