import React, { useState } from 'react';
import {
  Activity,
  Building2,
  CheckCircle2,
  Clock,
  CreditCard,
  Database,
  Flag,
  Headphones,
  Lock,
  ShieldAlert,
  Sparkles,
  Users,
} from 'lucide-react';
import {
  Area,
  AreaChart,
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
import { SCHOOLS } from '../../data/boards';
import { Badge, Button, Card, InlineAlert, ProgressBar } from '../ui/Primitives';
import {
  AcademicCalendarWidget,
  ChartCard,
  CompactFeedWidget,
  DashboardHeader,
  PastelStatCard,
  SummaryDonutWidget,
} from '../shared/DashboardWidgets';

const AI_USAGE_SERIES = [
  { day: 'Mon', calls: 38200, renders: 110 },
  { day: 'Tue', calls: 41500, renders: 124 },
  { day: 'Wed', calls: 39800, renders: 102 },
  { day: 'Thu', calls: 44100, renders: 136 },
  { day: 'Fri', calls: 42810, renders: 128 },
];

const SUPPORT_VOLUME = [
  { day: 'Mon', open: 6, resolved: 14 },
  { day: 'Tue', open: 4, resolved: 18 },
  { day: 'Wed', open: 5, resolved: 16 },
  { day: 'Thu', open: 3, resolved: 15 },
  { day: 'Fri', open: 4, resolved: 12 },
];

export const SuperAdminDashboard: React.FC = () => {
  const { pushToast, activeRoute } = useLMS();
  const overview = activeRoute === 'dashboard';
  const titles: Record<string,string> = {tenants:'School management', ai_monitoring:'AI usage', service_health:'Service health', feature_flags:'Feature flags'};
  const [tenants, setTenants] = useState(
    SCHOOLS.map((s, i) => ({
      ...s,
      students: [1240, 820, 960, 640][i] || 500,
      plan: ['Enterprise', 'Institutional', 'Enterprise', 'Standard'][i],
      active: true,
    }))
  );
  const [flags, setFlags] = useState([
    { key: 'ai_tutor_tamil_v2', label: 'AI Tutor Tamil Speech & Citations v2', enabled: true },
    { key: 'ai_video_studio_beta', label: 'AI Animated Video Studio (Human QA Gated)', enabled: true },
    { key: 'low_bandwidth_auto', label: 'Auto Low-Bandwidth Fallback on 3G', enabled: true },
    { key: 'strict_exam_proctor_v2', label: 'Enhanced Exam Integrity Lock v2', enabled: false },
  ]);

  const totalStudents = tenants.reduce((s, t) => s + t.students, 0);

  return (
    <div className="space-y-4 sm:space-y-5">
      <DashboardHeader
        title={titles[activeRoute] ?? "Platform Super Admin Dashboard"}
        subtitle="Sample operational data · Changes apply to this session only."
        actions={
          <Button size="sm" onClick={() => pushToast('School onboarding wizard launched', 'info')}>
            + Onboard School
          </Button>
        }
      />

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 sm:gap-5 items-start">
        <div className="xl:col-span-8 space-y-4 sm:space-y-5 min-w-0">
{overview && (<>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-3.5">
            <PastelStatCard title="Active Schools" value={tenants.filter((t) => t.active).length} subtitle="4 tenant clusters" trend="Healthy" icon={<Building2 className="h-4 w-4" />} tone="blue" />
            <PastelStatCard title="Total Users" value={totalStudents.toLocaleString()} subtitle="Students across tenants" trend="+6.4%" icon={<Users className="h-4 w-4" />} tone="purple" />
            <PastelStatCard title="Subscriptions" value="4 Active" subtitle="2 Enterprise · 1 Inst · 1 Std" trend="100%" icon={<CreditCard className="h-4 w-4" />} tone="green" />
            <PastelStatCard title="AI Usage (24h)" value="42,810" subtitle="99.4% citation grounded" trend="+8%" icon={<Sparkles className="h-4 w-4" />} tone="orange" />
            <PastelStatCard title="Storage Used" value="1.84 TB" subtitle="of 5.0 TB allocated" trend="37%" icon={<Database className="h-4 w-4" />} tone="cyan" />
            <PastelStatCard title="Platform Health" value="99.96%" subtitle="30-day API uptime" trend="SLA" icon={<Activity className="h-4 w-4" />} tone="teal" />
          </div>
</>)}

{overview || activeRoute === 'ai_monitoring' && (<>
          <ChartCard title="AI Tutor Calls Trend" subtitle="Daily grounded AI requests across all tenant schools">
            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={AI_USAGE_SERIES} margin={{ top: 4, right: 8, left: -10, bottom: 0 }}>
                  <defs>
                    <linearGradient id="aiCallsFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#9333EA" stopOpacity={0.22} />
                      <stop offset="95%" stopColor="#9333EA" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#EFEAEA" vertical={false} />
                  <XAxis dataKey="day" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                  <Tooltip contentStyle={{ borderRadius: '12px', border: '1px solid #EAE3E3', fontSize: '12px' }} />
                  <Area type="monotone" dataKey="calls" name="AI Calls" stroke="#9333EA" strokeWidth={2.5} fill="url(#aiCallsFill)" />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </ChartCard>
</>)}

{activeRoute !== 'ai_monitoring' && (<>
          <div className={overview ? "grid lg:grid-cols-2 gap-4" : "space-y-4"}>
{overview || activeRoute === 'tenants' && (<>
            <ChartCard title="School & Tenant Management" subtitle="Manage active school environments">
              <div className="space-y-2">
                {tenants.map((ten) => (
                  <div key={ten.id} className="p-2.5 rounded-xl border border-[#EFEAEA] bg-[#FAF7F7] flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-[#14213D] truncate">{ten.name}</p>
                      <p className="text-[11px] text-[#64748B]">{ten.city} · {ten.students} · {ten.plan}</p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <Badge tone={ten.active ? 'green' : 'red'}>{ten.active ? 'Active' : 'Paused'}</Badge>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setTenants((p) => p.map((x) => (x.id === ten.id ? { ...x, active: !x.active } : x)));
                          pushToast(`${ten.name} ${ten.active ? 'suspended' : 'activated'}`, 'warning');
                        }}
                      >
                        {ten.active ? 'Suspend' : 'Activate'}
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            </ChartCard>
</>)}

{(overview || activeRoute === 'service_health' || activeRoute === 'feature_flags') && (<>
            <ChartCard title={titles[activeRoute] ?? "Service Health & Feature Flags"} subtitle="Session overview">
{(overview || activeRoute === 'service_health') && (<>
              <div className="space-y-2.5 mb-3">
                <ProgressBar value={99} color="green" label="Core LMS API Uptime (99.96%)" showLabel />
                <ProgressBar value={96} color="green" label="AI Grounding Guardrail Service" showLabel />
                <ProgressBar value={88} color="amber" label="Video Narration Render Pool" showLabel />
              </div>
</>)}
{(overview || activeRoute === 'feature_flags') && (<>
              <div className="pt-2.5 border-t border-[#EAE3E3] space-y-1.5">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B] flex items-center gap-1">
                  <Flag className="h-3 w-3 text-[#FF6B5B]" /> Feature Flags
                </p>
                {flags.map((fl) => (
                  <label key={fl.key} className="flex items-center justify-between text-xs p-2 rounded-xl bg-[#FAF7F7] border border-[#EFEAEA] cursor-pointer">
                    <span className="truncate pr-2">{fl.label}</span>
                    <input
                      type="checkbox"
                      checked={fl.enabled}
                      onChange={() => setFlags((p) => p.map((x) => (x.key === fl.key ? { ...x, enabled: !x.enabled } : x)))}
                      className="accent-[#14213D]"
                    />
                  </label>
                ))}
              </div>
</>)}
            </ChartCard>
</>)}
          </div>
</>)}
        </div>

{overview && (<>
        <div className="xl:col-span-4 space-y-4 sm:space-y-5 min-w-0">
          <SummaryDonutWidget
            title="Storage Allocation"
            centerValue="37%"
            centerLabel="Used"
            data={[
              { name: 'Videos', value: 1.1, color: '#14213D' },
              { name: 'Docs & PDFs', value: 0.54, color: '#0D9488' },
              { name: 'Backups', value: 0.2, color: '#FF6B5B' },
              { name: 'Available', value: 3.16, color: '#E2DADA' },
            ]}
          />
          <AcademicCalendarWidget title="Ops Calendar" />
          <div className="bg-white rounded-2xl border border-[#EAE3E3] p-4">
            <h3 className="text-sm font-bold text-[#14213D] mb-2">Security Alerts</h3>
            <InlineAlert tone="warning">
              <span className="inline-flex items-center gap-1">
                <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
                1 Support Access Approval pending for Ticket TKT-4079 (time-boxed 2h read-only).
              </span>
            </InlineAlert>
          </div>
        </div>
</>)}
      </div>
    </div>
  );
};

export const SupportPortal: React.FC = () => {
  const { tickets: allTickets, updateTicket, activeRoute } = useLMS();
  const titles: Record<string,string> = {tickets:'Active tickets', support_access:'Access requests', resolution_history:'Resolved tickets'};
  const tickets = allTickets.filter(ticket => {
    if (activeRoute === 'resolution_history') return ticket.status === 'Resolved';
    if (activeRoute === 'tickets') return ticket.status !== 'Resolved';
    if (activeRoute === 'support_access') return ticket.accessApproval !== 'Not Requested';
    return true;
  });
  const openCount = tickets.filter((t) => t.status === 'Open').length;
  const resolvedCount = tickets.filter((t) => t.status === 'Resolved').length;
  const pendingAccess = tickets.filter((t) => t.accessApproval === 'Pending').length;

  return (
    <div className="space-y-4 sm:space-y-5">
      <DashboardHeader
        title={titles[activeRoute] ?? "Support Agent Dashboard"}
        subtitle="Masked sensitive information & authorized time-boxed support access only."
      />

      <InlineAlert tone="info" title="Sensitive Data Masking Enforced">
        Requester emails, phone numbers, and student records are masked by default. Accessing tenant context requires explicit approval.
      </InlineAlert>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 sm:gap-5 items-start">
        <div className="xl:col-span-8 space-y-4 sm:space-y-5 min-w-0">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-3.5">
            <PastelStatCard title="Open Tickets" value={openCount} subtitle="Assigned helpdesk queue" trend="Active" icon={<Headphones className="h-4 w-4" />} tone="blue" />
            <PastelStatCard title="Resolved Tickets" value={resolvedCount} subtitle="Closed this week" trend="Done" icon={<CheckCircle2 className="h-4 w-4" />} tone="green" />
            <PastelStatCard title="Pending Requests" value={pendingAccess} subtitle="Awaiting access approval" trend="Hold" icon={<Lock className="h-4 w-4" />} tone="orange" />
            <PastelStatCard title="Avg Response Time" value="18m" subtitle="Target SLA < 30m" trend="-4m" icon={<Clock className="h-4 w-4" />} tone="teal" />
            <PastelStatCard title="SLA Compliance" value="98.2%" subtitle="Last 30 days" trend="Healthy" icon={<Activity className="h-4 w-4" />} tone="cyan" />
            <PastelStatCard title="Data Exposure" value="Masked" subtitle="Zero unmasked PII" trend="Secure" icon={<ShieldAlert className="h-4 w-4" />} tone="purple" />
          </div>

          <ChartCard title="Ticket Volume & Resolution" subtitle="Daily open vs resolved tickets">
            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={SUPPORT_VOLUME} margin={{ top: 4, right: 8, left: -18, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#EFEAEA" vertical={false} />
                  <XAxis dataKey="day" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                  <Tooltip contentStyle={{ borderRadius: '12px', border: '1px solid #EAE3E3', fontSize: '12px' }} />
                  <Legend wrapperStyle={{ fontSize: '11px' }} />
                  <Bar dataKey="resolved" name="Resolved" fill="#16A34A" radius={[6, 6, 0, 0]} maxBarSize={32} />
                  <Bar dataKey="open" name="Open" fill="#FF6B5B" radius={[6, 6, 0, 0]} maxBarSize={32} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </ChartCard>

          <div className="space-y-3">
            {!tickets.length && <p role="status">No matching tickets.</p>}
            {tickets.map((tkt) => (
              <Card key={tkt.id} className="p-4 sm:p-5 space-y-3 rounded-2xl border-[#EAE3E3]">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-xs font-mono text-[#64748B]">{tkt.id}</span>
                      <Badge tone={tkt.priority === 'High' ? 'red' : tkt.priority === 'Medium' ? 'amber' : 'slate'}>{tkt.priority}</Badge>
                      <Badge tone={tkt.status === 'Resolved' ? 'green' : tkt.status === 'Awaiting Approval' ? 'amber' : 'blue'}>{tkt.status}</Badge>
                      <Badge tone={tkt.accessApproval === 'Approved' ? 'green' : tkt.accessApproval === 'Pending' ? 'amber' : 'slate'}>
                        Access: {tkt.accessApproval}
                      </Badge>
                    </div>
                    <h3 className="text-sm font-bold text-[#14213D] mt-1">{tkt.subject}</h3>
                    <p className="text-xs text-[#64748B] mt-0.5">{tkt.description}</p>
                  </div>
                  <div className="text-[11px] text-[#64748B] bg-[#FAF7F7] border border-[#EFEAEA] p-2.5 rounded-xl shrink-0 space-y-0.5">
                    <p><strong>Requester:</strong> {tkt.requesterName} ({tkt.role})</p>
                    <p><strong>Email:</strong> {tkt.maskedEmail}</p>
                    <p><strong>Phone:</strong> {tkt.maskedPhone}</p>
                  </div>
                </div>
                {tkt.resolutionNotes && (
                  <p className="text-xs text-emerald-800 bg-[#E9F8E8] border border-[#CEEED0] p-2.5 rounded-xl">
                    <strong>Resolution:</strong> {tkt.resolutionNotes}
                  </p>
                )}
                <div className="flex flex-wrap gap-2 pt-2 border-t border-[#EFEAEA]">
                  {tkt.accessApproval === 'Not Requested' && tkt.status !== 'Resolved' && (
                    <Button size="sm" variant="outline" onClick={() => updateTicket(tkt.id, { accessApproval: 'Pending', status: 'Awaiting Approval' })}>
                      Request Authorized Access
                    </Button>
                  )}
                  {tkt.status !== 'Resolved' && (
                    <Button size="sm" variant="success" onClick={() => updateTicket(tkt.id, { status: 'Resolved', accessApproval: 'Expired', resolutionNotes: 'Resolved with documented policy guidance. Support token revoked.' })}>
                      Mark Resolved
                    </Button>
                  )}
                </div>
              </Card>
            ))}
          </div>
        </div>

        <div className="xl:col-span-4 space-y-4 sm:space-y-5 min-w-0">
          <SummaryDonutWidget
            title="Ticket Status"
            centerValue={`${tickets.length}`}
            centerLabel="Total"
            data={[
              { name: 'Resolved', value: Math.max(1, resolvedCount), color: '#16A34A' },
              { name: 'Open', value: Math.max(1, openCount), color: '#3B82F6' },
              { name: 'Pending Access', value: Math.max(1, pendingAccess), color: '#FF6B5B' },
            ]}
          />
          <AcademicCalendarWidget title="Support Schedule" />
          <CompactFeedWidget
            title="Response Highlights"
            items={[
              { title: 'First Response SLA', meta: 'Avg 18m (target 30m)', badge: 'Met', tone: 'green' },
              { title: 'Zero PII Exposure Audit', meta: 'Verified daily', badge: 'Secure', tone: 'teal' },
              { title: 'Escalation Window', meta: '2h time-boxed tokens', badge: 'Policy', tone: 'blue' },
            ]}
          />
        </div>
      </div>
    </div>
  );
};
