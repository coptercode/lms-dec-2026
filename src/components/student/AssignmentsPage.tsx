import React, { useState } from 'react';
import {
  CheckCircle2,
  ClipboardList,
  FileUp,
  FolderGit2,
  Save,
  Send,
} from 'lucide-react';
import { useLMS } from '../../context/LMSContext';
import { AssignmentItem } from '../../types/lms';
import { Badge, Button, Card, Modal, SectionHeader, Tabs } from '../ui/Primitives';

export const AssignmentsPage: React.FC = () => {
  const { role, assignments, updateAssignmentStatus, gradeAssignment } = useLMS();
  const [tab, setTab] = useState<'all' | 'Assignment' | 'Group Project' | 'Practical Record' | 'Portfolio'>('all');
  const [active, setActive] = useState<AssignmentItem | null>(null);
  const [fileName, setFileName] = useState('');
  const [marksInput, setMarksInput] = useState('18');
  const [feedbackInput, setFeedbackInput] = useState('');

  const filtered =
    tab === 'all' || tab === 'Portfolio'
      ? assignments
      : assignments.filter((a) => a.type === tab);

  return (
    <div className="space-y-5">
      <SectionHeader
        title={role === 'teacher' ? 'Assignments & Grading' : 'Assignments, Projects & Portfolio'}
        subtitle="Track instructions, deadlines, drafts, file uploads, practical records, marks & faculty feedback"
      />

      <Tabs
        tabs={[
          { id: 'all', label: 'All Work', badge: assignments.length },
          { id: 'Assignment', label: 'Assignments' },
          { id: 'Group Project', label: 'Group Projects' },
          { id: 'Practical Record', label: 'Practical Records' },
          { id: 'Portfolio', label: 'Student Portfolio' },
        ]}
        active={tab}
        onChange={(id) => setTab(id as typeof tab)}
      />

      {tab === 'Portfolio' ? (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {assignments.filter((a) => a.status === 'Graded' || a.status === 'Submitted').map((item) => (
            <Card key={item.id} className="p-4 space-y-2">
              <div className="flex items-center justify-between">
                <Badge tone="green"><FolderGit2 className="h-3 w-3" /> {item.type}</Badge>
                {item.obtainedMarks !== undefined && (
                  <span className="text-sm font-semibold tabular-nums text-emerald-700">{item.obtainedMarks}/{item.maxMarks}</span>
                )}
              </div>
              <h3 className="text-sm font-semibold text-slate-900">{item.title}</h3>
              <p className="text-xs text-slate-500">{item.subject} · {item.submittedFile}</p>
              {item.feedback && <p className="text-xs text-slate-700 bg-slate-50 p-2 rounded border border-slate-100">{item.feedback}</p>}
            </Card>
          ))}
        </div>
      ) : (
        <div className="grid md:grid-cols-2 gap-4">
          {filtered.map((a) => (
            <Card key={a.id} className="p-5 flex flex-col justify-between gap-4">
              <div>
                <div className="flex items-center justify-between gap-2 mb-2">
                  <Badge tone="slate">{a.type}</Badge>
                  <Badge
                    tone={
                      a.status === 'Graded'
                        ? 'green'
                        : a.status === 'Submitted'
                        ? 'blue'
                        : a.status === 'Draft'
                        ? 'amber'
                        : 'slate'
                    }
                  >
                    {a.status}
                  </Badge>
                </div>
                <h2 className="text-base font-semibold text-slate-900">{a.title}</h2>
                <p className="text-xs text-slate-500 mt-0.5">{a.subject} · {a.chapter} · Due {a.dueDate} · {a.maxMarks} marks</p>
                <p className="text-xs text-slate-700 mt-2.5 leading-relaxed">{a.instructions}</p>
                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  {a.references.map((r) => (
                    <span key={r} className="text-[11px] px-2 py-0.5 rounded bg-slate-100 text-slate-600">{r}</span>
                  ))}
                </div>
                {a.obtainedMarks !== undefined && (
                  <div className="mt-3 p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-900">
                    <p className="font-semibold flex items-center gap-1.5">
                      <CheckCircle2 className="h-4 w-4" /> Score: {a.obtainedMarks} / {a.maxMarks}
                    </p>
                    <p className="mt-1">{a.feedback}</p>
                  </div>
                )}
              </div>
              <div className="flex justify-end gap-2">
                <Button size="sm" variant="outline" onClick={() => {
                  setActive(a);
                  setFileName(a.submittedFile || '');
                  setMarksInput(String(a.obtainedMarks ?? 18));
                  setFeedbackInput(a.feedback || '');
                }}>
                  <ClipboardList className="h-3.5 w-3.5" />
                  {role === 'teacher' ? 'Review & Grade' : a.status === 'Graded' ? 'View Feedback' : 'Open Submission'}
                </Button>
              </div>
            </Card>
          ))}
        </div>
      )}

      <Modal
        open={!!active}
        onClose={() => setActive(null)}
        title={active?.title || ''}
        subtitle={active ? `${active.subject} · Due ${active.dueDate}` : ''}
        footer={
          active && role === 'teacher' ? (
            <>
              <Button variant="outline" onClick={() => setActive(null)}>Cancel</Button>
              <Button onClick={() => {
                gradeAssignment(active.id, Number(marksInput) || 0, feedbackInput || 'Good structured submission.');
                setActive(null);
              }}>Publish Marks &amp; Feedback</Button>
            </>
          ) : active && role === 'student' && active.status !== 'Graded' ? (
            <>
              <Button variant="outline" onClick={() => { updateAssignmentStatus(active.id, 'Draft', fileName || 'draft-solution.pdf'); setActive(null); }}>
                <Save className="h-3.5 w-3.5" /> Save Draft
              </Button>
              <Button onClick={() => { updateAssignmentStatus(active.id, 'Submitted', fileName || 'final-solution.pdf'); setActive(null); }}>
                <Send className="h-3.5 w-3.5" /> Submit Assignment
              </Button>
            </>
          ) : (
            <Button variant="outline" onClick={() => setActive(null)}>Close</Button>
          )
        }
      >
        {active && (
          <div className="space-y-4">
            <p className="text-xs text-slate-700 leading-relaxed">{active.instructions}</p>
            {role === 'teacher' ? (
              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Submitted File</label>
                  <p className="text-xs text-blue-700 font-medium">{active.submittedFile || 'kavya-submission.pdf'}</p>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Marks (out of {active.maxMarks})</label>
                  <input type="number" max={active.maxMarks} min={0} value={marksInput} onChange={(e) => setMarksInput(e.target.value)} className="w-32 px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Teacher Feedback</label>
                  <textarea rows={3} value={feedbackInput} onChange={(e) => setFeedbackInput(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" placeholder="Provide constructive rubric-aligned feedback..." />
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="p-5 border-2 border-dashed border-slate-300 rounded-xl text-center bg-slate-50">
                  <FileUp className="h-6 w-6 text-slate-400 mx-auto mb-1.5" />
                  <p className="text-xs font-medium text-slate-700">Upload PDF, DOCX, PPTX, or Lab Scan (Max 25 MB)</p>
                  <input
                    type="text"
                    value={fileName}
                    onChange={(e) => setFileName(e.target.value)}
                    placeholder="e.g., wheatstone-solutions.pdf"
                    className="mt-3 w-full max-w-xs px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
};
