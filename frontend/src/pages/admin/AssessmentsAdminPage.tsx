import { useCallback, useEffect, useState } from 'react';
import { RefreshCw, Trash2 } from 'lucide-react';
import { DataTable, type DataColumn } from '../../components/ui/DataTable';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { useToast } from '../../components/ui/toastContext';
import { platformService, type SchoolRecord } from '../../services/platformService';
import {
  adminService,
  type AssessmentRecord,
  type AssignmentRecord,
  type QuestionBankRecord,
} from '../../services/adminService';
import { extractApiError } from '../../services/subjectCatalogService';

export function AssessmentsAdminPage() {
  const { showToast } = useToast();
  const [tab, setTab] = useState<'assessments' | 'bank' | 'assignments'>('assessments');
  const [schools, setSchools] = useState<SchoolRecord[]>([]);
  const [schoolId, setSchoolId] = useState('');
  const [assessments, setAssessments] = useState<AssessmentRecord[]>([]);
  const [bank, setBank] = useState<QuestionBankRecord[]>([]);
  const [assignments, setAssignments] = useState<AssignmentRecord[]>([]);
  const [loading, setLoading] = useState(false);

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
      const [a, q, asg] = await Promise.all([
        adminService.listAssessments({ schoolId, page: 1, limit: 50 }),
        adminService.listQuestionBank({ schoolId, page: 1, limit: 50 }),
        adminService.listAssignments({ schoolId, page: 1, limit: 50 }),
      ]);
      setAssessments(a.items);
      setBank(q.items);
      setAssignments(asg.items);
    } catch (err) {
      showToast('error', extractApiError(err, 'Failed to load assessment records.'));
    } finally {
      setLoading(false);
    }
  }, [schoolId, showToast]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const assCols: Array<DataColumn<AssessmentRecord>> = [
    {
      key: 'title',
      header: 'Assessment',
      render: (a) => (
        <div>
          <p className="font-medium text-slate-900">{a.title}</p>
          <p className="text-xs text-slate-500">
            {a.subject?.name} · {a.type} · {a.durationMinutes} min · {a.totalMarks} marks
          </p>
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (a) => (
        <div className="flex flex-wrap gap-1">
          <StatusBadge label={a.isPublished ? 'Published' : 'Draft'} variant={a.isPublished ? 'success' : 'neutral'} />
          {a.isPublished && (
            <StatusBadge label={a.resultsPublished ? 'Results Out' : 'Results Hidden'} variant={a.resultsPublished ? 'info' : 'warning'} />
          )}
        </div>
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      headerClassName: 'text-right',
      className: 'whitespace-nowrap text-right',
      render: (a) => (
        <div className="inline-flex gap-1.5">
          {!a.isPublished && (
            <button
              type="button"
              onClick={async () => {
                try {
                  await adminService.publishAssessment(a.id, schoolId);
                  showToast('success', 'Assessment published.');
                  await loadAll();
                } catch (err) {
                  showToast('error', extractApiError(err, 'Failed to publish assessment.'));
                }
              }}
              className="rounded-lg border border-emerald-200 bg-emerald-50 px-2 py-1 text-xs font-medium text-emerald-700"
            >
              Publish
            </button>
          )}
          {a.isPublished && !a.resultsPublished && (
            <button
              type="button"
              onClick={async () => {
                await adminService.publishResults(a.id, schoolId);
                showToast('success', 'Results published.');
                await loadAll();
              }}
              className="rounded-lg border border-blue-200 bg-blue-50 px-2 py-1 text-xs font-medium text-blue-700"
            >
              Publish Results
            </button>
          )}
          <button
            type="button"
            onClick={async () => {
              try {
                await adminService.deleteAssessment(a.id, schoolId);
                showToast('success', 'Assessment deleted.');
                await loadAll();
              } catch (err) {
                showToast('error', extractApiError(err, 'Cannot delete assessment.'));
              }
            }}
            className="rounded-lg border border-rose-200 bg-rose-50 px-2 py-1 text-xs text-rose-700"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      ),
    },
  ];

  const qCols: Array<DataColumn<QuestionBankRecord>> = [
    { key: 'prompt', header: 'Question', render: (q) => <p className="max-w-md truncate text-sm text-slate-900">{q.prompt}</p> },
    { key: 'type', header: 'Type', className: 'text-xs text-slate-600', render: (q) => q.questionType },
    { key: 'diff', header: 'Difficulty', render: (q) => <StatusBadge label={q.difficulty} variant="neutral" /> },
    { key: 'marks', header: 'Marks', className: 'text-xs text-slate-700', render: (q) => q.marks },
  ];

  const asgCols: Array<DataColumn<AssignmentRecord>> = [
    {
      key: 'title',
      header: 'Assignment',
      render: (a) => (
        <div>
          <p className="font-medium text-slate-900">{a.title}</p>
          <p className="text-xs text-slate-500">
            {a.subject?.name} · {a.section?.classRoom?.name} {a.section?.name}
          </p>
        </div>
      ),
    },
    { key: 'due', header: 'Due Date', className: 'text-xs text-slate-600', render: (a) => new Date(a.dueDate).toLocaleDateString() },
    { key: 'max', header: 'Max Marks', className: 'text-xs text-slate-700', render: (a) => a.maxMarks },
    {
      key: 'actions',
      header: 'Actions',
      headerClassName: 'text-right',
      className: 'text-right',
      render: (a) => (
        <button
          type="button"
          onClick={async () => {
            await adminService.deleteAssignment(a.id, schoolId);
            showToast('success', 'Assignment deleted.');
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
          <h2 className="text-2xl font-bold text-slate-900">Assessments, Question Bank & Assignments</h2>
          <p className="mt-1 text-sm text-slate-600">
            Oversee examinations, result publication, reusable question bank, and homework assignments.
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

      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-2">
        <button type="button" onClick={() => setTab('assessments')} className={`min-h-9 rounded-lg px-3.5 text-sm font-medium ${tab === 'assessments' ? 'bg-blue-600 text-white' : 'border border-slate-200 bg-white text-slate-700'}`}>
          Assessments ({assessments.length})
        </button>
        <button type="button" onClick={() => setTab('bank')} className={`min-h-9 rounded-lg px-3.5 text-sm font-medium ${tab === 'bank' ? 'bg-blue-600 text-white' : 'border border-slate-200 bg-white text-slate-700'}`}>
          Question Bank ({bank.length})
        </button>
        <button type="button" onClick={() => setTab('assignments')} className={`min-h-9 rounded-lg px-3.5 text-sm font-medium ${tab === 'assignments' ? 'bg-blue-600 text-white' : 'border border-slate-200 bg-white text-slate-700'}`}>
          Assignments ({assignments.length})
        </button>
      </div>

      {!schoolId ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500">
          Select a school to view assessments, question bank items, and assignments.
        </div>
      ) : tab === 'assessments' ? (
        <DataTable columns={assCols} rows={assessments} rowKey={(a) => a.id} loading={loading} emptyTitle="No assessments yet" />
      ) : tab === 'bank' ? (
        <DataTable columns={qCols} rows={bank} rowKey={(q) => q.id} loading={loading} emptyTitle="No question bank items yet" />
      ) : (
        <DataTable columns={asgCols} rows={assignments} rowKey={(a) => a.id} loading={loading} emptyTitle="No assignments yet" />
      )}
    </div>
  );
}
