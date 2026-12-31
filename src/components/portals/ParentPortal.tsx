import React, { useState } from 'react';
import {
  BookOpen,
  Calendar,
  CheckCircle2,
  Lock,
  MessageSquare,
  ShieldCheck,
  TrendingUp,
  UserCheck,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useLMS } from '../../context/LMSContext';
import { BOARDS } from '../../data/boards';
import { PARENT_LEARNERS } from '../../data/mockData';
import { Badge, Button, Card, InlineAlert, ProgressBar, SectionHeader } from '../ui/Primitives';
import {
  AcademicCalendarWidget,
  ChartCard,
  CompactFeedWidget,
  DashboardHeader,
  PastelStatCard,
  SummaryDonutWidget,
} from '../shared/DashboardWidgets';

const PROGRESS_TREND = [
  { test: 'Unit 1', score: 74, avg: 69 },
  { test: 'Unit 2', score: 78, avg: 71 },
  { test: 'Mid-Term', score: 70, avg: 72 },
  { test: 'Unit 3', score: 82, avg: 74 },
  { test: 'Revision', score: 86, avg: 75 },
];

export const ParentDashboard: React.FC = () => {
  const { subjects, pushToast, navigate } = useLMS();
  const [selectedId, setSelectedId] = useState(PARENT_LEARNERS[0].id);
  const ward = PARENT_LEARNERS.find((w) => w.id === selectedId) || PARENT_LEARNERS[0];

  return (
    <div className="space-y-4 sm:space-y-5">
      <DashboardHeader
        title="Parent / Guardian Dashboard"
        subtitle="Authorized overview of your linked learners only — private AI tutor chats remain protected."
        actions={
          <div className="flex flex-wrap gap-1.5">
            {PARENT_LEARNERS.map((w) => (
              <button
                key={w.id}
                onClick={() => setSelectedId(w.id)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-xl border transition-colors ${
                  selectedId === w.id
                    ? 'bg-[#14213D] text-white border-[#14213D]'
                    : 'bg-white text-[#14213D] border-[#EAE3E3] hover:bg-[#F4EDED]'
                }`}
              >
                {w.name} ({BOARDS[w.board].shortName} · Cl {w.classLevel})
              </button>
            ))}
          </div>
        }
      />

      <InlineAlert tone="info" title="Guardian Privacy Boundary Enforced">
        Viewing authorized academic records for <strong>{ward.name}</strong> only. Private student AI Tutor conversations are never exposed.
      </InlineAlert>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 sm:gap-5 items-start">
        <div className="xl:col-span-8 space-y-4 sm:space-y-5 min-w-0">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-3.5">
            <PastelStatCard title="Attendance" value={`${ward.attendancePct}%`} subtitle="Current term" trend="Good" icon={<UserCheck className="h-4 w-4" />} tone="teal" onClick={() => navigate('attendance')} />
            <PastelStatCard title="Assessment Average" value={`${ward.avgScore}%`} subtitle="Last 5 graded tests" trend="+3.4%" icon={<CheckCircle2 className="h-4 w-4" />} tone="blue" onClick={() => navigate('assessments')} />
            <PastelStatCard title="Chapters Completed" value={`${ward.chaptersCompleted}/${ward.totalChapters}`} subtitle="Board syllabus" trend="Active" icon={<ShieldCheck className="h-4 w-4" />} tone="green" onClick={() => navigate('assessments')} />
            <PastelStatCard title="Pending Assignments" value={ward.pendingAssignments} subtitle="Due within 7 days" trend="Upcoming" icon={<Calendar className="h-4 w-4" />} tone="orange" onClick={() => navigate('assignments')} />
            <PastelStatCard title="Active Subjects" value={subjects.length} subtitle={`Class ${ward.classLevel} · ${BOARDS[ward.board].shortName}`} icon={<BookOpen className="h-4 w-4" />} tone="purple" />
            <PastelStatCard title="Progress Trend" value="+8%" subtitle="Compared to last term" trend="Rising" icon={<TrendingUp className="h-4 w-4" />} tone="cyan" onClick={() => navigate('analytics')} />
          </div>

          <ChartCard title="Academic Progress Trend" subtitle={`${ward.name}'s assessment score vs class average`}>
            <div className="h-60 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={PROGRESS_TREND} margin={{ top: 4, right: 8, left: -18, bottom: 0 }}>
                  <defs>
                    <linearGradient id="parentScoreFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#14213D" stopOpacity={0.22} />
                      <stop offset="95%" stopColor="#14213D" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#EFEAEA" vertical={false} />
                  <XAxis dataKey="test" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                  <YAxis domain={[50, 100]} tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                  <Tooltip contentStyle={{ borderRadius: '12px', border: '1px solid #EAE3E3', fontSize: '12px' }} />
                  <Area type="monotone" dataKey="score" name={ward.name} stroke="#14213D" strokeWidth={2.5} fill="url(#parentScoreFill)" />
                  <Area type="monotone" dataKey="avg" name="Class Avg" stroke="#FF6B5B" strokeWidth={2} fill="none" strokeDasharray="4 4" />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </ChartCard>

          <div className="grid md:grid-cols-2 gap-4">
            <ChartCard title="Subject-Wise Unlock Status" subtitle="Strict >70% chapter progression rule">
              <div className="space-y-2.5">
                {subjects.map((sub) => {
                  const lockedCount = sub.chapters.filter((c) => c.status === 'locked').length;
                  return (
                    <div key={sub.id} className="p-3 rounded-xl bg-[#FAF7F7] border border-[#EFEAEA] space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-[#14213D]">{sub.name}</span>
                        {lockedCount > 0 ? (
                          <Badge tone="amber"><Lock className="h-3 w-3" /> {lockedCount} locked</Badge>
                        ) : (
                          <Badge tone="green">Progressing</Badge>
                        )}
                      </div>
                      <ProgressBar value={sub.masteryPct} color={sub.masteryPct > 70 ? 'green' : 'amber'} label="Mastery" showLabel />
                    </div>
                  );
                })}
              </div>
            </ChartCard>

            <ChartCard title="Teacher Feedback & Actions" subtitle="Recent remarks & communication">
              <div className="space-y-2.5">
                <div className="p-3 rounded-xl bg-[#FFF0E5] border border-[#FDE0C8] text-xs">
                  <p className="font-bold text-[#14213D]">Physics Chapter 2 Boundary Alert (70%)</p>
                  <p className="text-[#64748B] mt-0.5">Next chapter unlocks once score strictly exceeds 70% or faculty review is approved.</p>
                </div>
                <div className="p-3 rounded-xl bg-[#E9F8E8] border border-[#CEEED0] text-xs">
                  <p className="font-bold text-[#14213D]">Mathematics — Mrs. Revathi Sundaram</p>
                  <p className="text-[#64748B] mt-0.5">&ldquo;Clear row-reduction steps in Matrix Inversion sheet (19/20).&rdquo;</p>
                </div>
                <div className="pt-1 flex flex-wrap gap-2">
                  <Button size="sm" onClick={() => pushToast('Meeting request sent to class teacher', 'success')}>
                    <Calendar className="h-3.5 w-3.5" /> Request Meeting
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => navigate('teacher_contact')}>
                    <MessageSquare className="h-3.5 w-3.5" /> Contact Teacher
                  </Button>
                </div>
              </div>
            </ChartCard>
          </div>
        </div>

        <div className="xl:col-span-4 space-y-4 sm:space-y-5 min-w-0">
          <SummaryDonutWidget
            title="Ward Attendance"
            centerValue={`${ward.attendancePct}%`}
            centerLabel="Present"
            data={[
              { name: 'Present', value: ward.attendancePct, color: '#16A34A' },
              { name: 'Absent', value: Math.max(0, 100 - ward.attendancePct), color: '#FF6B5B' },
            ]}
          />
          <AcademicCalendarWidget title="Upcoming Activities" />
          <CompactFeedWidget
            title="Guardian Alerts"
            items={[
              { title: 'Parent-Teacher Connect', meta: '12 Jan · 02:30 PM', badge: 'Event', tone: 'purple' },
              { title: 'Physics Practical Schedule', meta: 'Starts 18 Jan 2027', badge: 'Exam', tone: 'orange' },
              { title: 'Monthly Report Published', meta: 'Available in Analytics', badge: 'Ready', tone: 'green', onClick: () => navigate('analytics') },
            ]}
          />
        </div>
      </div>
    </div>
  );
};

export const TeacherContactPage: React.FC = () => {
  const { pushToast } = useLMS();
  const [msg, setMsg] = useState('');
  return (
    <div className="space-y-5 max-w-2xl">
      <SectionHeader title="Contact Teacher & Request Meeting" subtitle="Direct academic communication channel with authorized subject faculty" />
      <Card className="p-5 space-y-4">
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">Select Faculty</label>
          <select className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
            <option>Dr. Aravind Narayanan — Physics (Class 12-A)</option>
            <option>Mrs. Revathi Sundaram — Mathematics (Class 12-A)</option>
            <option>Mr. Vigneshwaran K. — Chemistry (Class 12-A)</option>
          </select>
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">Message / Meeting Agenda</label>
          <textarea rows={4} value={msg} onChange={(e) => setMsg(e.target.value)} placeholder="Write your academic query or preferred time slot..." className="w-full p-3 text-sm border border-slate-300 rounded-lg" />
        </div>
        <Button onClick={() => { pushToast('Message delivered to faculty', 'success'); setMsg(''); }}>
          Send Message
        </Button>
      </Card>
    </div>
  );
};
