import React, { useState } from 'react';
import {
  Building2,
  CheckSquare,
  CreditCard,
  Download,
  GraduationCap,
  ShieldCheck,
  Upload,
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
import { BOARDS } from '../../data/boards';
import { BoardId } from '../../types/lms';
import { Badge, Button, Card, InlineAlert, SectionHeader } from '../ui/Primitives';
import {
  AcademicCalendarWidget,
  ChartCard,
  CompactFeedWidget,
  DashboardHeader,
  PastelStatCard,
  SummaryDonutWidget,
} from '../shared/DashboardWidgets';

const SCHOOL_METRICS = [
  { month: 'Sep', attendance: 93, performance: 76 },
  { month: 'Oct', attendance: 95, performance: 78 },
  { month: 'Nov', attendance: 92, performance: 75 },
  { month: 'Dec', attendance: 94, performance: 81 },
];

export const SchoolAdminDashboard: React.FC = () => {
  const { navigate, overrides, user } = useLMS();
  const pendingOverrides = overrides.filter((o) => o.status === 'pending').length;

  return (
    <div className="space-y-4 sm:space-y-5">
      <DashboardHeader
        title="School Administrator Dashboard"
        subtitle="Chennai Vidya Mandir Higher Secondary School · TN State Board & CBSE"
        meta={<Badge tone="slate">{user.academicYear}</Badge>}
        actions={
          <Button size="sm" onClick={() => navigate('policies')}>
            <ShieldCheck className="h-3.5 w-3.5" /> Progression Policies
          </Button>
        }
      />

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 sm:gap-5 items-start">
        <div className="xl:col-span-8 space-y-4 sm:space-y-5 min-w-0">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-3.5">
            <PastelStatCard title="Total Students" value="1,240" subtitle="Classes 9–12 enrolled" trend="+4.2%" icon={<GraduationCap className="h-4 w-4" />} tone="blue" onClick={() => navigate('users_mgmt')} />
            <PastelStatCard title="Teachers & Staff" value="68" subtitle="42 teaching · 26 academic" trend="Active" icon={<Users className="h-4 w-4" />} tone="purple" onClick={() => navigate('users_mgmt')} />
            <PastelStatCard title="Active Classes" value="28" subtitle="2 campuses active" trend="Full" icon={<Building2 className="h-4 w-4" />} tone="cyan" onClick={() => navigate('campus')} />
            <PastelStatCard title="School Attendance" value="94.1%" subtitle="Current term average" trend="+0.8%" icon={<CheckSquare className="h-4 w-4" />} tone="teal" onClick={() => navigate('analytics')} />
            <PastelStatCard title="Fee Collection" value="92%" subtitle="Term 2 invoices settled" trend="₹18.4L" icon={<CreditCard className="h-4 w-4" />} tone="green" onClick={() => navigate('billing')} />
            <PastelStatCard title="Override Approvals" value={pendingOverrides} subtitle="Pending institutional review" trend="Action" icon={<ShieldCheck className="h-4 w-4" />} tone="orange" onClick={() => navigate('overrides')} />
          </div>

          <ChartCard title="School Attendance & Performance" subtitle="Monthly institutional averages across Classes 9–12">
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={SCHOOL_METRICS} margin={{ top: 4, right: 8, left: -18, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#EFEAEA" vertical={false} />
                  <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                  <YAxis domain={[60, 100]} tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                  <Tooltip contentStyle={{ borderRadius: '12px', border: '1px solid #EAE3E3', fontSize: '12px' }} />
                  <Legend wrapperStyle={{ fontSize: '11px' }} />
                  <Bar dataKey="attendance" name="Attendance %" fill="#0D9488" radius={[6, 6, 0, 0]} maxBarSize={36} />
                  <Bar dataKey="performance" name="Avg Performance %" fill="#14213D" radius={[6, 6, 0, 0]} maxBarSize={36} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </ChartCard>

          <div className="grid md:grid-cols-2 gap-4">
            <ChartCard title="Active Boards & Policy" subtitle="Separate curriculum mappings preserved">
              <p className="text-xs text-[#64748B] mb-3">
                Academic Year 2026–2027 · Independent syllabi for TN State Board &amp; CBSE with strict progression rules.
              </p>
              <div className="flex flex-wrap gap-2">
                <Badge tone="blue">TN State Board</Badge>
                <Badge tone="blue">CBSE</Badge>
                <Badge tone="green">Gate: &gt; 70%</Badge>
                <Badge tone="slate">1,195 Linked Guardians</Badge>
              </div>
            </ChartCard>

            <ChartCard title="Bulk Data Operations" subtitle="CSV / XLSX roster & exam imports">
              <p className="text-xs text-[#64748B] mb-3">
                Manage student rosters, guardian OTP links, and institutional exam calendars.
              </p>
              <div className="flex flex-wrap gap-2">
                <Button size="sm" variant="outline"><Upload className="h-3.5 w-3.5" /> Bulk Import CSV</Button>
                <Button size="sm" variant="outline"><Download className="h-3.5 w-3.5" /> Export Roster</Button>
              </div>
            </ChartCard>
          </div>
        </div>

        <div className="xl:col-span-4 space-y-4 sm:space-y-5 min-w-0">
          <SummaryDonutWidget
            title="Guardian Linkage"
            centerValue="96%"
            centerLabel="Verified"
            data={[
              { name: 'Verified', value: 1195, color: '#16A34A' },
              { name: 'Pending OTP', value: 45, color: '#FF6B5B' },
            ]}
          />
          <AcademicCalendarWidget title="School Calendar" />
          <CompactFeedWidget
            title="Administrative Notices"
            items={[
              { title: 'Term 2 Invoice Settlement', meta: '92% collected', badge: 'Finance', tone: 'green', onClick: () => navigate('billing') },
              { title: 'Half-Yearly Practical Schedule', meta: 'Starts 18 Jan 2027', badge: 'Exams', tone: 'orange' },
              { title: 'Annual Compliance Audit', meta: 'Zero unresolved issues', badge: 'Verified', tone: 'blue', onClick: () => navigate('audit_logs') },
            ]}
          />
        </div>
      </div>
    </div>
  );
};

export const CampusManagementPage: React.FC = () => (
  <div className="space-y-5">
    <SectionHeader title="School, Campus, Class & Section Management" subtitle="Manage campuses, streams, and academic year enrollment" />
    <div className="grid md:grid-cols-2 gap-4">
      {[
        { name: 'Main Campus — Mylapore', classes: 'Classes 9–12 (20 sections)', boards: 'TN State Board, CBSE' },
        { name: 'Annex Campus — Adyar', classes: 'Classes 9–10 (8 sections)', boards: 'CBSE' },
      ].map((c) => (
        <Card key={c.name} className="p-5 space-y-1.5">
          <h2 className="text-base font-semibold text-slate-900">{c.name}</h2>
          <p className="text-xs text-slate-600">{c.classes}</p>
          <Badge tone="blue">{c.boards}</Badge>
        </Card>
      ))}
    </div>
  </div>
);

export const UsersManagementPage: React.FC = () => {
  const { pushToast } = useLMS();
  const [filter, setFilter] = useState('All');
  const users = [
    { name: 'Kavya Subramanian', role: 'Student', scope: 'TN State · Class 12-A', status: 'Active' },
    { name: 'Dr. Aravind Narayanan', role: 'Teacher', scope: 'Physics · Classes 11–12', status: 'Active' },
    { name: 'Meenakshi Subramanian', role: 'Parent', scope: '2 Linked Wards', status: 'Verified' },
    { name: 'Prof. Lakshmi Venkataraman', role: 'Coordinator', scope: 'Senior Secondary', status: 'Active' },
  ];
  return (
    <div className="space-y-5">
      <SectionHeader
        title="Users, Accounts & RBAC Permissions"
        subtitle="Manage students, teachers, guardians, and role-scoped permissions"
        actions={<Button size="sm" onClick={() => pushToast('Bulk import template downloaded', 'info')}>Import / Export</Button>}
      />
      <div className="flex gap-1.5">
        {['All', 'Student', 'Teacher', 'Parent', 'Coordinator'].map((f) => (
          <button key={f} onClick={() => setFilter(f)} className={`px-3 py-1.5 text-xs rounded-lg border ${filter === f ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-600 border-slate-200'}`}>{f}</button>
        ))}
      </div>
      <Card className="overflow-x-auto">
        <table className="w-full text-left text-xs min-w-[560px]">
          <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase">
            <tr><th className="p-3.5">Name</th><th className="p-3.5">Role</th><th className="p-3.5">Authorized Scope</th><th className="p-3.5">Status</th></tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {users.filter((u) => filter === 'All' || u.role === filter).map((u) => (
              <tr key={u.name}>
                <td className="p-3.5 font-semibold text-slate-900">{u.name}</td>
                <td className="p-3.5"><Badge tone="blue">{u.role}</Badge></td>
                <td className="p-3.5 text-slate-600">{u.scope}</td>
                <td className="p-3.5"><Badge tone="green">{u.status}</Badge></td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
};

export const BoardsConfigPage: React.FC = () => (
  <div className="space-y-5">
    <SectionHeader title="Board & Curriculum Configuration" subtitle="Separate, non-merged curriculum structures for TN State Board, CBSE, ICSE & ISC" />
    <div className="grid md:grid-cols-2 gap-4">
      {(Object.keys(BOARDS) as BoardId[]).map((bId) => {
        const b = BOARDS[bId];
        return (
          <Card key={bId} className="p-5 space-y-2.5">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-900">{b.name}</h2>
              <Badge tone="blue">{b.shortName}</Badge>
            </div>
            <p className="text-xs text-slate-600"><strong>Classes:</strong> {b.classes.join(', ')}</p>
            <p className="text-xs text-slate-600"><strong>Assessment Pattern:</strong> {b.assessmentStructure}</p>
            <p className="text-xs text-slate-600"><strong>Grading Scale:</strong> {b.gradingScale}</p>
          </Card>
        );
      })}
    </div>
  </div>
);

export const PoliciesPage: React.FC = () => (
  <div className="space-y-5 max-w-3xl">
    <SectionHeader title="Grading & Progression Policies" subtitle="Institutional enforcement rules across all boards" />
    <InlineAlert tone="warning" title="Mandatory Chapter Progression Gate (Immutable Rule)">
      Automatic chapter unlocking requires a score <strong>strictly greater than 70%</strong> (71%+). A score of <strong>exactly 70% or below</strong> keeps the next chapter locked.
    </InlineAlert>
    <Card className="p-5 space-y-3 text-xs text-slate-700">
      <div className="flex items-center justify-between py-2 border-b border-slate-100">
        <span className="font-semibold text-slate-900">Chapter Unlock Operator</span>
        <Badge tone="blue">Strict Greater Than (&gt; 70%)</Badge>
      </div>
      <div className="flex items-center justify-between py-2 border-b border-slate-100">
        <span className="font-semibold text-slate-900">Override Mutates Original Score?</span>
        <Badge tone="red">No — Strictly Read-Only</Badge>
      </div>
      <div className="flex items-center justify-between py-2 border-b border-slate-100">
        <span className="font-semibold text-slate-900">AI Tutor During Graded Exams</span>
        <Badge tone="red">Blocked Automatically</Badge>
      </div>
      <div className="flex items-center justify-between py-2">
        <span className="font-semibold text-slate-900">AI-Generated Video Publication</span>
        <Badge tone="green">Human Review Mandatory</Badge>
      </div>
    </Card>
  </div>
);
