import React, { useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Calendar,
  CheckSquare,
  ClipboardCheck,
  ClipboardList,
  FilePlus2,
  ShieldCheck,
  Upload,
  Users,
  Video,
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
import { TIMETABLE_TODAY } from '../../data/mockData';
import { Badge, Button, Card, ProgressBar, SectionHeader, Tabs } from '../ui/Primitives';
import {
  AcademicCalendarWidget,
  ChartCard,
  CompactFeedWidget,
  DashboardHeader,
  PastelStatCard,
  SummaryDonutWidget,
} from '../shared/DashboardWidgets';

const CLASS_PERF_DATA = [
  { section: '12-A', submitted: 34, pending: 4, remediation: 2 },
  { section: '12-B', submitted: 29, pending: 7, remediation: 4 },
  { section: '11-A', submitted: 36, pending: 2, remediation: 1 },
  { section: '11-B', submitted: 27, pending: 8, remediation: 5 },
];

export const TeacherDashboard: React.FC = () => {
  const { user, assignments, overrides, navigate } = useLMS();
  const pendingGrading = assignments.filter((a) => a.status === 'Submitted').length;
  const pendingOverrides = overrides.filter((o) => o.status === 'pending').length;

  const quickActions = [
    { label: 'Create Lesson', icon: <FilePlus2 className="h-4 w-4" />, route: 'curriculum' },
    { label: 'Upload Notes', icon: <Upload className="h-4 w-4" />, route: 'library' },
    { label: 'Concept Video', icon: <Video className="h-4 w-4" />, route: 'video_studio' },
    { label: 'Assessment', icon: <ClipboardCheck className="h-4 w-4" />, route: 'question_bank' },
    { label: 'Assignment', icon: <ClipboardList className="h-4 w-4" />, route: 'grading' },
    { label: 'Live Class', icon: <Calendar className="h-4 w-4" />, route: 'live_class' },
    { label: 'Attendance', icon: <CheckSquare className="h-4 w-4" />, route: 'attendance' },
    { label: 'Overrides', icon: <ShieldCheck className="h-4 w-4" />, route: 'overrides' },
  ];

  return (
    <div className="space-y-4 sm:space-y-5">
      <DashboardHeader
        title="Teacher / Faculty Dashboard"
        subtitle={`${user.name} · ${user.title} · ${user.school}`}
        meta={<Badge tone="slate">{user.academicYear}</Badge>}
        actions={
          <>
            <Button variant="outline" size="sm" onClick={() => navigate('video_studio')}>
              <Video className="h-3.5 w-3.5" /> AI Video Studio
            </Button>
            <Button size="sm" onClick={() => navigate('overrides')}>
              <ShieldCheck className="h-3.5 w-3.5" /> Overrides ({pendingOverrides})
            </Button>
          </>
        }
      />

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 sm:gap-5 items-start">
        <div className="xl:col-span-8 space-y-4 sm:space-y-5 min-w-0">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-3.5">
            <PastelStatCard title="Assigned Classes" value="4" subtitle="Class 11 & 12 Physics" trend="Active" icon={<BookOpen className="h-4 w-4" />} tone="blue" onClick={() => navigate('classes')} />
            <PastelStatCard title="Total Students" value="154" subtitle="Across 4 sections" trend="+3 new" icon={<Users className="h-4 w-4" />} tone="purple" onClick={() => navigate('classes')} />
            <PastelStatCard title="Pending Evaluations" value={pendingGrading} subtitle="Submissions awaiting rubric" trend="Due" icon={<ClipboardCheck className="h-4 w-4" />} tone="orange" onClick={() => navigate('grading')} />
            <PastelStatCard title="Active Assignments" value={assignments.length} subtitle="Worksheets & lab projects" trend="Term 2" icon={<ClipboardList className="h-4 w-4" />} tone="cyan" onClick={() => navigate('grading')} />
            <PastelStatCard title="Student Attendance" value="94.2%" subtitle="Today across batches" trend="+1.1%" icon={<CheckSquare className="h-4 w-4" />} tone="teal" onClick={() => navigate('attendance')} />
            <PastelStatCard title="Override Alerts" value={pendingOverrides} subtitle="Chapter gates (≤70%)" trend="Review" icon={<AlertTriangle className="h-4 w-4" />} tone="green" onClick={() => navigate('overrides')} />
          </div>

          <ChartCard title="Class Submissions & Evaluation" subtitle="Assignments submitted, pending, and remediation cases">
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={CLASS_PERF_DATA} margin={{ top: 4, right: 8, left: -18, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#EFEAEA" vertical={false} />
                  <XAxis dataKey="section" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                  <Tooltip contentStyle={{ borderRadius: '12px', border: '1px solid #EAE3E3', fontSize: '12px' }} />
                  <Legend wrapperStyle={{ fontSize: '11px' }} />
                  <Bar dataKey="submitted" name="Submitted" stackId="s" fill="#14213D" maxBarSize={40} />
                  <Bar dataKey="pending" name="Pending" stackId="s" fill="#3B82F6" maxBarSize={40} />
                  <Bar dataKey="remediation" name="Remediation" stackId="s" fill="#FF6B5B" radius={[6, 6, 0, 0]} maxBarSize={40} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </ChartCard>

          <ChartCard title="Quick Actions" subtitle="Common faculty workflows">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {quickActions.map((qa) => (
                <button
                  key={qa.label}
                  onClick={() => navigate(qa.route)}
                  className="flex items-center gap-2 px-3 py-2.5 rounded-xl border border-[#EAE3E3] bg-[#FAF7F7] hover:bg-white hover:border-[#FF6B5B] text-[#14213D] text-left transition-colors"
                >
                  <span className="text-[#FF6B5B] shrink-0">{qa.icon}</span>
                  <span className="text-xs font-semibold truncate">{qa.label}</span>
                </button>
              ))}
            </div>
          </ChartCard>

          <div className="grid md:grid-cols-2 gap-4">
            <ChartCard title="Syllabus Coverage" subtitle="Section-wise completion">
              <div className="space-y-3">
                <ProgressBar value={74} color="blue" label="Class 12-A · Physics (TN State)" showLabel />
                <ProgressBar value={68} color="blue" label="Class 12-B · Physics (TN State)" showLabel />
                <ProgressBar value={81} color="green" label="Class 11-A · Physics (CBSE)" showLabel />
                <ProgressBar value={62} color="amber" label="Class 11-B · Physics (TN State)" showLabel />
              </div>
            </ChartCard>

            <ChartCard title="Performance Alerts" subtitle="Requires faculty attention">
              <div className="space-y-2.5">
                <div className="p-3 rounded-xl bg-[#FFF0E5] border border-[#FDE0C8] text-xs">
                  <p className="font-bold text-[#14213D]">Kavya Subramanian · Exact 70%</p>
                  <p className="text-[#64748B] mt-0.5">Physics Ch 2 boundary score — Ch 3 locked pending retry or review.</p>
                </div>
                <div className="p-3 rounded-xl bg-[#F3E8FF] border border-[#E6D1FF] text-xs">
                  <p className="font-bold text-[#14213D]">6 Students Below 60% in KVR</p>
                  <p className="text-[#64748B] mt-0.5">Recommended remedial session on loop sign conventions.</p>
                  <button onClick={() => navigate('remediation')} className="text-[#7E22CE] font-semibold underline mt-1">
                    Open Remediation Plan →
                  </button>
                </div>
              </div>
            </ChartCard>
          </div>
        </div>

        <div className="xl:col-span-4 space-y-4 sm:space-y-5 min-w-0">
          <SummaryDonutWidget
            title="Class Attendance"
            centerValue="94%"
            centerLabel="Present"
            data={[
              { name: 'Present', value: 145, color: '#16A34A' },
              { name: 'Late', value: 4, color: '#F59E0B' },
              { name: 'Absent', value: 5, color: '#FF6B5B' },
            ]}
          />
          <AcademicCalendarWidget title="Teaching Calendar" />
          <CompactFeedWidget
            title="Today's Teaching Schedule"
            items={TIMETABLE_TODAY.slice(0, 3).map((r) => ({
              title: `Class 12-A · ${r.topic}`,
              meta: `${r.time} · ${r.room}`,
              badge: r.status,
              tone: r.status === 'Upcoming' ? 'blue' : 'teal',
              onClick: () => navigate('live_class'),
            }))}
            actionLabel="Live Studio"
            onAction={() => navigate('live_class')}
          />
        </div>
      </div>
    </div>
  );
};

export const TeacherClassesPage: React.FC = () => {
  const { navigate, activeRoute } = useLMS();
  const [query, setQuery] = useState('');
  const [selectedStudent, setSelectedStudent] = useState<string | null>(null);
  const roster = [
    { id: 'stu-101', name: 'Kavya Subramanian', section: '12-A', attendance: 96, mastery: 76, ch2Score: 70, status: 'Boundary Locked' },
    { id: 'stu-102', name: 'Arjun Krishnan', section: '12-A', attendance: 94, mastery: 77, ch2Score: 68, status: 'Override Pending' },
    { id: 'stu-103', name: 'Nandhini R.', section: '12-A', attendance: 89, mastery: 85, ch2Score: 84, status: 'Unlocked' },
    { id: 'stu-104', name: 'Siddharth M.', section: '12-A', attendance: 92, mastery: 61, ch2Score: 58, status: 'Remediation' },
  ];
  return (
    <div className="space-y-5">
      <SectionHeader title={activeRoute === 'students' ? 'Student roster' : 'Classes & Student Roster'} subtitle="Class 12 · Section A (TN State Board · Physics)" />
      {activeRoute === 'students' && <input type="search" className="w-full p-3 rounded-xl border bg-white" aria-label="Find student" placeholder="Search by student name or ID" value={query} onChange={e => setQuery(e.target.value)} />}
      <Card className="overflow-x-auto">
        <table className="w-full text-left text-xs min-w-[650px]">
          <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase">
            <tr>
              <th className="p-3.5">Student</th>
              <th className="p-3.5">Attendance</th>
              <th className="p-3.5">Topic Mastery</th>
              <th className="p-3.5">Ch 2 Original Score</th>
              <th className="p-3.5">Progression Status</th>
              <th className="p-3.5 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {roster.filter(student => (student.name+' '+student.id).toLowerCase().includes(query.trim().toLowerCase())).map((st) => (
              <tr key={st.id} className="hover:bg-slate-50">
                <td className="p-3.5 font-semibold text-slate-900">{st.name}<p className="text-[11px] font-normal text-slate-500">{st.section}</p></td>
                <td className="p-3.5 tabular-nums">{st.attendance}%</td>
                <td className="p-3.5 tabular-nums">{st.mastery}%</td>
                <td className="p-3.5 tabular-nums font-semibold">{st.ch2Score}%</td>
                <td className="p-3.5">
                  <Badge tone={st.status === 'Unlocked' ? 'green' : st.status === 'Override Pending' ? 'amber' : 'red'}>{st.status}</Badge>
                </td>
                <td className="p-3.5 text-right space-x-2">
                  <Button size="sm" variant="outline" onClick={() => setSelectedStudent(st.name)}>Performance</Button>
                  {st.ch2Score <= 70 && <Button size="sm" variant="ghost" onClick={() => navigate('overrides')}>Override</Button>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
      {selectedStudent && (
        <Card className="p-5 bg-blue-50/40 border-blue-200">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900">Individual Student Snapshot: {selectedStudent}</h3>
            <Button size="sm" variant="ghost" onClick={() => setSelectedStudent(null)}>Close</Button>
          </div>
          <div className="mt-3 grid sm:grid-cols-3 gap-3 text-xs">
            <div className="p-3 bg-white rounded-lg border border-slate-200"><strong>Video Completion:</strong> 92% (tracked separately)</div>
            <div className="p-3 bg-white rounded-lg border border-slate-200"><strong>Academic Mastery:</strong> 76%</div>
            <div className="p-3 bg-white rounded-lg border border-slate-200"><strong>Weak Topic:</strong> KVR Loop Sign Convention</div>
          </div>
        </Card>
      )}
    </div>
  );
};

export const TeacherCurriculumPage: React.FC = () => {
  const { pushToast, activeRoute } = useLMS();
  const [tab, setTab] = useState(activeRoute === 'lesson_planner' ? 'editor' : 'planner');
  const [lessonTitle, setLessonTitle] = useState("Kirchhoff's Voltage Law & Applications");
  return (
    <div className="space-y-5">
      <SectionHeader title="Curriculum, Lesson Planner & Editor" subtitle="Board-separated syllabus planning and study material curation" />
      <Tabs tabs={[{ id: 'planner', label: 'Lesson Planner' }, { id: 'editor', label: 'Lesson Editor' }, { id: 'materials', label: 'Study Materials' }]} active={tab} onChange={setTab} />
      {tab === 'planner' && (
        <Card className="divide-y divide-slate-100">
          {['Week 1: Electrostatics & Gauss Law', 'Week 2: Ohm’s Law & Drift Velocity', 'Week 3: Kirchhoff’s Rules & Wheatstone Bridge', 'Week 4: Biot-Savart Law (Upcoming)'].map((wk, i) => (
            <div key={wk} className="p-4 flex items-center justify-between">
              <span className="text-sm font-medium text-slate-900">{wk}</span>
              <Badge tone={i < 2 ? 'green' : i === 2 ? 'blue' : 'slate'}>{i < 2 ? 'Completed' : i === 2 ? 'Active' : 'Planned'}</Badge>
            </div>
          ))}
        </Card>
      )}
      {tab === 'editor' && (
        <Card className="p-5 space-y-3">
          <input value={lessonTitle} onChange={(e) => setLessonTitle(e.target.value)} className="w-full px-3 py-2 text-sm font-semibold border border-slate-300 rounded-lg" />
          <textarea rows={6} defaultValue="Learning Objective: Apply KCR and KVR to derive Wheatstone Bridge balance P/Q = R/S." className="w-full p-3 text-sm border border-slate-300 rounded-lg" />
          <div className="flex gap-2">
            <Button size="sm" onClick={() => pushToast('Lesson saved as Draft', 'info')}>Save Draft</Button>
            <Button size="sm" variant="success" onClick={() => pushToast('Submitted for Content Reviewer approval', 'success')}>Submit for Review</Button>
          </div>
        </Card>
      )}
      {tab === 'materials' && (
        <Card className="p-5 text-sm text-slate-600">
          Manage PDFs, notes, lab manuals, and worksheets with curriculum tags directly in the <strong>Content &amp; Media Library</strong> module.
        </Card>
      )}
    </div>
  );
};

export const TeacherQuestionBankPage: React.FC = () => {
  const { pushToast } = useLMS();
  return (
    <div className="space-y-5">
      <SectionHeader
        title="Question Bank & Assessment Builder"
        subtitle="Build chapter gate exams (>70% rule) with all 7 supported question formats"
        actions={<Button size="sm" onClick={() => pushToast('Assessment draft created', 'success')}>+ New Assessment</Button>}
      />
      <div className="grid md:grid-cols-2 gap-4">
        <Card className="p-5 space-y-2">
          <Badge tone="blue">MCQ · 2 Marks · Physics Ch 2</Badge>
          <p className="text-sm font-medium text-slate-900">Which conservation law underlies Kirchhoff&apos;s Voltage Rule?</p>
          <p className="text-xs text-slate-500">Difficulty: Medium · Board: TN State · Verified</p>
        </Card>
        <Card className="p-5 space-y-2">
          <Badge tone="violet">Numerical · 4 Marks · Physics Ch 2</Badge>
          <p className="text-sm font-medium text-slate-900">Compute current through a 10 Ω wire connected across a 25 V supply.</p>
          <p className="text-xs text-slate-500">Difficulty: Easy · Board: CBSE / TN State · Verified</p>
        </Card>
      </div>
    </div>
  );
};

export const RemediationPage: React.FC = () => {
  const { pushToast } = useLMS();
  return (
    <div className="space-y-5">
      <SectionHeader title="Remediation Management" subtitle="Targeted academic interventions for students below the >70% gate threshold" />
      <Card className="divide-y divide-slate-100">
        {[
          { student: 'Kavya Subramanian', gap: 'KVR Sign Convention (Ch 2: 70%)', action: 'Practice Set B + Viva Check', status: 'Assigned' },
          { student: 'Siddharth M.', gap: 'Drift Velocity & Resistivity (58%)', action: '1-on-1 Concept Tutoring', status: 'Scheduled' },
          { student: 'Arjun Krishnan', gap: 'Loop Equations (68%)', action: 'Lab Practical Verification', status: 'Completed' },
        ].map((r) => (
          <div key={r.student} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <p className="text-sm font-semibold text-slate-900">{r.student}</p>
              <p className="text-xs text-slate-600">{r.gap} · Intervention: {r.action}</p>
            </div>
            <div className="flex items-center gap-2">
              <Badge tone={r.status === 'Completed' ? 'green' : 'amber'}>{r.status}</Badge>
              <Button size="sm" variant="outline" onClick={() => pushToast('Reminder sent to student & guardian', 'info')}>Notify</Button>
            </div>
          </div>
        ))}
      </Card>
    </div>
  );
};
