import React, { useState } from 'react';
import {
  CheckCircle2,
  Eye,
  History,
  Lock,
  MessageSquare,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { useLMS } from '../../context/LMSContext';
import { OverrideRequest } from '../../types/lms';
import {
  Badge,
  Button,
  Card,
  InlineAlert,
  Modal,
  SectionHeader,
} from '../ui/Primitives';

export const FacultyOverridePage: React.FC = () => {
  const { role, user, overrides, submitOverrideRequest, decideOverrideRequest } = useLMS();
  const canDecide = role === 'coordinator' || role === 'school_admin';

  // Teacher New Override Form State
  const [showNewForm, setShowNewForm] = useState(false);
  const [targetChapter, setTargetChapter] = useState('Chapter 3: Magnetism & Magnetic Effects');
  const [reason, setReason] = useState('');
  const [evidence, setEvidence] = useState('');

  // Coordinator Decision Modal State
  const [inspecting, setInspecting] = useState<OverrideRequest | null>(null);
  const [decisionModal, setDecisionModal] = useState<{
    req: OverrideRequest;
    type: 'approved' | 'rejected' | 'info_requested';
  } | null>(null);
  const [decisionReason, setDecisionReason] = useState('');

  const handleTeacherSubmit = () => {
    submitOverrideRequest({
      studentId: 'stu-101',
      studentName: 'Kavya Subramanian',
      studentClass: 'Class 12 · Section A',
      board: 'TN_STATE',
      subjectId: 'sub-phy-12',
      subjectName: 'Physics',
      chapterId: 'ch-phy-2',
      chapterTitle: 'Chapter 2: Current Electricity',
      targetChapterId: 'ch-phy-3',
      targetChapterTitle: targetChapter,
      originalScore: 70, // Immutable original mark!
      requiredThreshold: 70,
      previousAttempts: [
        { date: '2026-12-16', score: 62 },
        { date: '2026-12-22', score: 70 },
      ],
      topicMasteryPct: 74,
      assignmentScorePct: 90,
      attendancePct: 96,
      overallPerformancePct: 79,
      requestedBy: user.name,
      requestedRole: 'teacher',
      reason: reason || 'Demonstrated strong conceptual accuracy during lab verification; boundary score 70%.',
      supportingEvidence: evidence || 'Meter Bridge Lab Record (19/20), Viva Notes.',
    });
    setShowNewForm(false);
    setReason('');
    setEvidence('');
  };

  return (
    <div className="space-y-5">
      <SectionHeader
        title={canDecide ? 'Faculty Override Approvals' : 'Faculty Override & Progression Review'}
        subtitle="Unlock target chapters with evidence & full audit history — original marks are strictly read-only"
        actions={
          role === 'teacher' && (
            <Button size="sm" onClick={() => setShowNewForm(true)}>
              + Submit Override Request
            </Button>
          )
        }
      />

      <InlineAlert tone="warning" title="Immutable Marks Guarantee">
        Neither teachers nor coordinators can modify a student&apos;s original assessment score through the override interface. Approving an override unlocks chapter access while preserving the exact original mark (e.g., <strong>68%</strong> or <strong>70%</strong>) for academic records.
      </InlineAlert>

      {/* Queue List */}
      <div className="space-y-4">
        {overrides.map((ovr) => (
          <Card key={ovr.id} className="p-5 space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-3">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-mono text-slate-500">{ovr.id}</span>
                  <Badge
                    tone={
                      ovr.status === 'approved'
                        ? 'green'
                        : ovr.status === 'rejected'
                        ? 'red'
                        : ovr.status === 'info_requested'
                        ? 'blue'
                        : 'amber'
                    }
                  >
                    {ovr.status === 'pending' ? 'Pending Approval' : ovr.status.replace('_', ' ')}
                  </Badge>
                  <Badge tone="slate">{ovr.board}</Badge>
                </div>
                <h2 className="text-base font-semibold text-slate-900">
                  {ovr.studentName} · <span className="text-slate-600 font-normal">{ovr.studentClass}</span>
                </h2>
                <p className="text-xs text-slate-600">
                  {ovr.subjectName}: <strong>{ovr.chapterTitle}</strong> → Unlock <strong>{ovr.targetChapterTitle}</strong>
                </p>
              </div>

              {/* Read-only Score Strip */}
              <div className="flex flex-wrap gap-2 shrink-0">
                <div className="px-3 py-2 rounded-lg bg-slate-100 border border-slate-300 text-center">
                  <p className="text-[10px] font-semibold uppercase text-slate-500 flex items-center gap-1 justify-center">
                    <Lock className="h-3 w-3" /> Original Marks
                  </p>
                  <p className="text-lg font-semibold tabular-nums text-slate-900">{ovr.originalScore}%</p>
                </div>
                <div className="px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 text-center">
                  <p className="text-[10px] font-semibold uppercase text-slate-500">Threshold</p>
                  <p className="text-lg font-semibold tabular-nums text-slate-700">&gt; {ovr.requiredThreshold}%</p>
                </div>
                <div className="px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 text-center">
                  <p className="text-[10px] font-semibold uppercase text-slate-500">Attendance</p>
                  <p className="text-lg font-semibold tabular-nums text-emerald-700">{ovr.attendancePct}%</p>
                </div>
              </div>
            </div>

            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-2 text-xs">
              <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-100"><strong>Topic Mastery:</strong> {ovr.topicMasteryPct}%</div>
              <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-100"><strong>Assignments:</strong> {ovr.assignmentScorePct}%</div>
              <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-100"><strong>Overall Perf.:</strong> {ovr.overallPerformancePct}%</div>
              <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-100"><strong>Prev Attempts:</strong> {ovr.previousAttempts.map((a) => `${a.score}%`).join(', ')}</div>
            </div>

            <div className="text-xs text-slate-700 space-y-1">
              <p><strong>Override Reason:</strong> {ovr.reason}</p>
              <p><strong>Supporting Evidence:</strong> {ovr.supportingEvidence}</p>
              <p className="text-slate-500">Requested by {ovr.requestedBy} ({ovr.requestedRole}) · {ovr.requestedAt}</p>
            </div>

            {ovr.decisionReason && (
              <InlineAlert tone={ovr.status === 'approved' ? 'success' : 'error'} title={`Decision by ${ovr.decisionBy} (${ovr.decisionAt})`}>
                {ovr.decisionReason}
              </InlineAlert>
            )}

            {/* Required Actions */}
            <div className="pt-3 border-t border-slate-100 flex flex-wrap gap-2">
              <Button size="sm" variant="outline" onClick={() => setInspecting(ovr)}>
                <Eye className="h-3.5 w-3.5" /> View Evidence
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setInspecting(ovr)}>
                <History className="h-3.5 w-3.5" /> View Audit
              </Button>
              {canDecide && ovr.status === 'pending' && (
                <>
                  <Button size="sm" variant="success" onClick={() => { setDecisionModal({ req: ovr, type: 'approved' }); setDecisionReason(''); }}>
                    <CheckCircle2 className="h-3.5 w-3.5" /> Approve
                  </Button>
                  <Button size="sm" variant="danger" onClick={() => { setDecisionModal({ req: ovr, type: 'rejected' }); setDecisionReason(''); }}>
                    <XCircle className="h-3.5 w-3.5" /> Reject with Reason
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => { setDecisionModal({ req: ovr, type: 'info_requested' }); setDecisionReason(''); }}>
                    <MessageSquare className="h-3.5 w-3.5" /> Request More Information
                  </Button>
                </>
              )}
            </div>
          </Card>
        ))}
      </div>

      {/* Teacher New Override Form Modal */}
      <Modal
        open={showNewForm}
        onClose={() => setShowNewForm(false)}
        title="Submit Faculty Override Request"
        subtitle="Original marks are locked read-only and cannot be edited here."
        size="lg"
        footer={
          <>
            <Button variant="outline" onClick={() => setShowNewForm(false)}>Cancel</Button>
            <Button onClick={handleTeacherSubmit}><ShieldCheck className="h-4 w-4" /> Submit Override</Button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="grid sm:grid-cols-2 gap-3 text-xs">
            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
              <p className="text-slate-500">Student</p>
              <p className="font-semibold text-slate-900 mt-0.5">Kavya Subramanian (Class 12-A)</p>
            </div>
            <div className="p-3 rounded-lg bg-slate-100 border border-slate-300">
              <p className="text-slate-500 flex items-center gap-1"><Lock className="h-3 w-3" /> Assessment Marks (Read-Only)</p>
              <p className="font-semibold text-slate-900 mt-0.5 tabular-nums">70% (Attempts: 62%, 70%)</p>
            </div>
          </div>
          <div className="grid sm:grid-cols-3 gap-2 text-xs">
            <div className="p-2.5 rounded bg-slate-50 border border-slate-200"><strong>Topic Mastery:</strong> 74%</div>
            <div className="p-2.5 rounded bg-slate-50 border border-slate-200"><strong>Assignments:</strong> 90%</div>
            <div className="p-2.5 rounded bg-slate-50 border border-slate-200"><strong>Attendance:</strong> 96%</div>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Target Chapter to Unlock</label>
            <select value={targetChapter} onChange={(e) => setTargetChapter(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
              <option>Chapter 3: Magnetism &amp; Magnetic Effects</option>
              <option>Chapter 4: Electromagnetic Induction</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Override Reason</label>
            <textarea rows={3} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="State academic rationale for unlocking target chapter..." className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Supporting Evidence</label>
            <input value={evidence} onChange={(e) => setEvidence(e.target.value)} placeholder="Lab record, remedial viva sheet, worksheet reference..." className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
          </div>
        </div>
      </Modal>

      {/* Evidence & Audit Modal */}
      <Modal
        open={!!inspecting}
        onClose={() => setInspecting(null)}
        title="Supporting Evidence & Audit History"
        subtitle={inspecting ? `${inspecting.id} · ${inspecting.studentName}` : ''}
        size="lg"
        footer={<Button variant="outline" onClick={() => setInspecting(null)}>Close</Button>}
      >
        {inspecting && (
          <div className="space-y-4">
            <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 text-xs space-y-1">
              <p><strong>Evidence Attached:</strong> {inspecting.supportingEvidence}</p>
              <p><strong>Original Assessment Score (Unchanged):</strong> {inspecting.originalScore}%</p>
            </div>
            <div className="space-y-2">
              <h4 className="text-xs font-semibold uppercase text-slate-500">Audit Trail</h4>
              {inspecting.auditHistory.map((ev, i) => (
                <div key={i} className="p-3 rounded-lg border border-slate-200 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-slate-900">{ev.action}</span>
                    <span className="text-slate-400 tabular-nums">{ev.timestamp}</span>
                  </div>
                  <p className="text-slate-600 mt-0.5">{ev.detail}</p>
                  <p className="text-slate-400 mt-0.5">Actor: {ev.actor}</p>
                </div>
              ))}
            </div>
          </div>
        )}
      </Modal>

      {/* Coordinator Decision Modal */}
      <Modal
        open={!!decisionModal}
        onClose={() => setDecisionModal(null)}
        title={
          decisionModal?.type === 'approved'
            ? 'Approve Override (Marks Unchanged)'
            : decisionModal?.type === 'rejected'
            ? 'Reject Override with Reason'
            : 'Request More Information'
        }
        footer={
          <>
            <Button variant="outline" onClick={() => setDecisionModal(null)}>Cancel</Button>
            <Button
              variant={decisionModal?.type === 'approved' ? 'success' : decisionModal?.type === 'rejected' ? 'danger' : 'primary'}
              onClick={() => {
                if (!decisionModal) return;
                decideOverrideRequest(
                  decisionModal.req.id,
                  decisionModal.type,
                  decisionReason || (decisionModal.type === 'approved' ? 'Competency verified. Target chapter unlocked; original score preserved.' : 'Additional remediation evidence required.'),
                  user.name
                );
                setDecisionModal(null);
              }}
            >
              Confirm Decision
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          {decisionModal && (
            <InlineAlert tone="info">
              Original score of <strong>{decisionModal.req.originalScore}%</strong> will remain unchanged in all records and transcripts.
            </InlineAlert>
          )}
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Permitted Explanation / Audit Note</label>
            <textarea
              rows={3}
              value={decisionReason}
              onChange={(e) => setDecisionReason(e.target.value)}
              placeholder="Write a clear explanation visible in the progression history..."
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
        </div>
      </Modal>
    </div>
  );
};
