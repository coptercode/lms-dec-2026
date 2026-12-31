import React from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  ShieldCheck,
  TrendingUp,
  Users,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useLMS } from '../../context/LMSContext';
import { Badge, Button, Card, ProgressBar, SectionHeader } from '../ui/Primitives';
import {
  AcademicCalendarWidget,
  ChartCard,
  CompactFeedWidget,
  DashboardHeader,
  PastelStatCard,
  SummaryDonutWidget,
} from '../shared/DashboardWidgets';

const BOARD_COVERAGE = [
  { board: 'TN State', coverage: 74, mastery: 76 },
  { board: 'CBSE', coverage: 70, mastery: 79 },
  { board: 'ICSE', coverage: 68, mastery: 73 },
  { board: 'ISC', coverage: 72, mastery: 77 },
];

export const CoordinatorDashboard: React.FC = () => {
  const { overrides, navigate, user } = useLMS();
  const pendingCount = overrides.filter((o) => o.status === 'pending').length;
  const approvedCount = overrides.filter((o) => o.status === 'approved').length;

  return (
    <div className="space-y-4 sm:space-y-5">
      <DashboardHeader
        title="Academic Coordinator Dashboard"
        subtitle="Cross-board curriculum monitoring, teacher performance & faculty override governance."
        meta={<Badge tone="slate">{user.academicYear}</Badge>}
        actions={
          <Button size="sm" onClick={() => navigate('overrides')}>
            <ShieldCheck className="h-3.5 w-3.5" /> Review Overrides ({pendingCount})
          </Button>
        }
      />

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 sm:gap-5 items-start">
        <div className="xl:col-span-8 space-y-4 sm:space-y-5 min-w-0">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-3.5">
            <PastelStatCard title="Curriculum Coverage" value="71%" subtitle="Classes 9–12 (All Boards)" trend="+5%" icon={<TrendingUp className="h-4 w-4" />} tone="blue" onClick={() => navigate('curriculum')} />
            <PastelStatCard title="Active Teachers" value="42" subtitle="100% classes allocated" trend="Full" icon={<Users className="h-4 w-4" />} tone="teal" onClick={() => navigate('teacher_allocation')} />
            <PastelStatCard title="Pending Overrides" value={pendingCount} subtitle="Awaiting approval" trend="Queue" icon={<ShieldCheck className="h-4 w-4" />} tone="orange" onClick={() => navigate('overrides')} />
            <PastelStatCard title="Approved Overrides" value={approvedCount} subtitle="Original marks preserved" trend="Dec" icon={<CheckCircle2 className="h-4 w-4" />} tone="green" onClick={() => navigate('audit_logs')} />
            <PastelStatCard title="Academic Reviews" value="14" subtitle="Scheduled this term" trend="Active" icon={<ClipboardCheck className="h-4 w-4" />} tone="purple" onClick={() => navigate('assessments')} />
            <PastelStatCard title="Interventions" value="6" subtitle="Remediation plans active" trend="Monitor" icon={<AlertTriangle className="h-4 w-4" />} tone="cyan" onClick={() => navigate('remediation')} />
          </div>

          <ChartCard title="Board-Wise Coverage & Mastery" subtitle="Separate non-merged board tracking (Classes 9–12)">
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={BOARD_COVERAGE} margin={{ top: 4, right: 8, left: -18, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#EFEAEA" vertical={false} />
                  <XAxis dataKey="board" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                  <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                  <Tooltip contentStyle={{ borderRadius: '12px', border: '1px solid #EAE3E3', fontSize: '12px' }} />
                  <Legend wrapperStyle={{ fontSize: '11px' }} />
                  <Bar dataKey="coverage" name="Syllabus Coverage %" fill="#14213D" radius={[6, 6, 0, 0]} maxBarSize={36} />
                  <Bar dataKey="mastery" name="Avg Mastery %" fill="#0D9488" radius={[6, 6, 0, 0]} maxBarSize={36} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </ChartCard>

          <div className="grid md:grid-cols-2 gap-4">
            <ChartCard title="Syllabus Coverage by Board" subtitle="Target: 75% by mid-January">
              <div className="space-y-3">
                <ProgressBar value={74} color="blue" label="TN State Board (Classes 9–12)" showLabel />
                <ProgressBar value={70} color="blue" label="CBSE (Classes 9–12)" showLabel />
                <ProgressBar value={68} color="amber" label="ICSE (Classes 9–10)" showLabel />
                <ProgressBar value={72} color="green" label="ISC (Classes 11–12)" showLabel />
              </div>
            </ChartCard>

            <ChartCard
              title="Faculty Override Queue"
              subtitle="Recent progression gate requests"
              right={
                <button onClick={() => navigate('overrides')} className="text-[11px] font-semibold text-[#FF6B5B] hover:underline">
                  Full Queue
                </button>
              }
            >
              <div className="space-y-2">
                {overrides.slice(0, 3).map((o) => (
                  <div key={o.id} className="p-2.5 rounded-xl bg-[#FAF7F7] border border-[#EFEAEA] flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-[#14213D] truncate">{o.studentName} · {o.subjectName}</p>
                      <p className="text-[11px] text-[#64748B] truncate">Score: {o.originalScore}% → {o.targetChapterTitle}</p>
                    </div>
                    <Badge tone={o.status === 'pending' ? 'amber' : o.status === 'approved' ? 'green' : 'red'}>{o.status}</Badge>
                  </div>
                ))}
              </div>
            </ChartCard>
          </div>
        </div>

        <div className="xl:col-span-4 space-y-4 sm:space-y-5 min-w-0">
          <SummaryDonutWidget
            title="Teacher Allocation"
            centerValue="100%"
            centerLabel="Assigned"
            data={[
              { name: 'TN State', value: 18, color: '#14213D' },
              { name: 'CBSE', value: 12, color: '#3B82F6' },
              { name: 'ICSE / ISC', value: 12, color: '#0D9488' },
            ]}
          />
          <AcademicCalendarWidget title="Review Calendar" />
          <CompactFeedWidget
            title="Academic Alerts"
            items={[
              { title: 'ICSE Class 10 Coverage Review', meta: 'Scheduled 05 Jan', badge: 'Review', tone: 'orange' },
              { title: 'Override Audit Log Export', meta: 'Updated today', badge: 'Ready', tone: 'green', onClick: () => navigate('audit_logs') },
              { title: 'Remediation Outcome Check', meta: '6 students tracked', badge: 'Monitor', tone: 'purple', onClick: () => navigate('remediation') },
            ]}
          />
        </div>
      </div>
    </div>
  );
};

export const TeacherAllocationPage: React.FC = () => (
  <div className="space-y-5">
    <SectionHeader title="Teacher Allocation" subtitle="Subject, board, class & section assignments for 2026–2027" />
    <Card className="overflow-x-auto">
      <table className="w-full text-left text-xs min-w-[600px]">
        <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase">
          <tr>
            <th className="p-3.5">Teacher</th>
            <th className="p-3.5">Board</th>
            <th className="p-3.5">Class &amp; Sections</th>
            <th className="p-3.5">Subject</th>
            <th className="p-3.5">Coverage</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {[
            { name: 'Dr. Aravind Narayanan', board: 'TN State / CBSE', cls: '11-A, 12-A, 12-B', sub: 'Physics', cov: '74%' },
            { name: 'Mrs. Revathi Sundaram', board: 'TN State', cls: '12-A, 12-C', sub: 'Mathematics', cov: '78%' },
            { name: 'Mr. Vigneshwaran K.', board: 'TN State / ICSE', cls: '10-B, 12-A', sub: 'Chemistry', cov: '65%' },
            { name: 'Mr. Karthikeyan P.', board: 'TN State', cls: '11-A, 12-A', sub: 'Computer Science', cov: '82%' },
          ].map((r) => (
            <tr key={r.name}>
              <td className="p-3.5 font-semibold text-slate-900">{r.name}</td>
              <td className="p-3.5">{r.board}</td>
              <td className="p-3.5">{r.cls}</td>
              <td className="p-3.5">{r.sub}</td>
              <td className="p-3.5 tabular-nums font-medium">{r.cov}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Card>
  </div>
);

export const AuditLogsPage: React.FC = () => {
  const { overrides } = useLMS();
  const entries = overrides.flatMap((o) =>
    o.auditHistory.map((h) => ({ ...h, ref: o.id, student: o.studentName }))
  );
  return (
    <div className="space-y-5">
      <SectionHeader title="Approval & Audit Records" subtitle="Immutable audit trail of progression overrides, policy events, and access approvals" />
      <Card className="divide-y divide-slate-100">
        {entries.map((e, i) => (
          <div key={i} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
            <div>
              <p className="font-semibold text-slate-900 flex items-center gap-2">
                <ClipboardCheck className="h-3.5 w-3.5 text-blue-700" />
                {e.action} · <span className="font-mono text-slate-500">{e.ref}</span>
              </p>
              <p className="text-slate-600 mt-0.5">{e.detail}</p>
              <p className="text-slate-400 mt-0.5">Actor: {e.actor} · Student: {e.student}</p>
            </div>
            <span className="text-slate-500 tabular-nums shrink-0">{e.timestamp}</span>
          </div>
        ))}
      </Card>
    </div>
  );
};
