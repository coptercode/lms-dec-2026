import React, { useState } from 'react';
import {
  ArrowRight,
  Award,
  BarChart3,
  BookOpen,
  Calendar,
  CheckCircle2,
  ClipboardList,
  FileCheck2,
  FileText,
  Gem,
  Lock,
  Play,
  Sparkles,
  Target,
  UserCheck,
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
import { useTreasureHunt } from '../../hooks/useTreasureHunt';
import { BOARDS } from '../../data/boards';
import { TIMETABLE_TODAY } from '../../data/mockData';
import { t } from '../../data/i18n';
import { Badge, Button, InlineAlert, ProgressBar } from '../ui/Primitives';
import {
  AcademicCalendarWidget,
  ChartCard,
  CompactFeedWidget,
  DashboardHeader,
  PastelStatCard,
  SummaryDonutWidget,
} from '../shared/DashboardWidgets';

const LEARNING_SERIES: Record<'Week' | 'Month' | 'Term', Array<{ label: string; lessons: number; practice: number; quiz: number }>> = {
  Week: [
    { label: 'Mon', lessons: 4, practice: 3, quiz: 2 },
    { label: 'Tue', lessons: 5, practice: 4, quiz: 1 },
    { label: 'Wed', lessons: 3, practice: 2, quiz: 3 },
    { label: 'Thu', lessons: 6, practice: 4, quiz: 2 },
    { label: 'Fri', lessons: 4, practice: 5, quiz: 2 },
    { label: 'Sat', lessons: 3, practice: 3, quiz: 3 },
  ],
  Month: [
    { label: 'W1', lessons: 18, practice: 14, quiz: 8 },
    { label: 'W2', lessons: 22, practice: 17, quiz: 10 },
    { label: 'W3', lessons: 19, practice: 15, quiz: 9 },
    { label: 'W4', lessons: 25, practice: 20, quiz: 12 },
  ],
  Term: [
    { label: 'Sep', lessons: 62, practice: 48, quiz: 24 },
    { label: 'Oct', lessons: 71, practice: 54, quiz: 28 },
    { label: 'Nov', lessons: 68, practice: 52, quiz: 26 },
    { label: 'Dec', lessons: 79, practice: 61, quiz: 31 },
  ],
};

export const StudentDashboard: React.FC = () => {
  const { user, subjects, assignments, assessments, navigate, language } = useLMS();
  const { progress } = useTreasureHunt();
  const [period, setPeriod] = useState<'Week' | 'Month' | 'Term'>('Week');

  const { collectedKeys, totalKeys } = Object.values(progress).reduce(
    (acc, subj) => {
      const units = Object.values(subj.units);
      acc.totalKeys += units.length;
      acc.collectedKeys += units.filter((u) => u.keyCollected).length;
      return acc;
    },
    { collectedKeys: 0, totalKeys: 0 }
  );

  const totalChapters = subjects.reduce((a, s) => a + s.chapters.length, 0);
  const completedChapters = subjects.reduce(
    (a, s) => a + s.chapters.filter((c) => c.status === 'completed').length,
    0
  );
  const pendingAssignments = assignments.filter(
    (a) => a.status === 'Not Started' || a.status === 'Draft'
  ).length;
  const lockedBoundaryCh = subjects[0]?.chapters.find((c) => c.status === 'locked');

  const quickActions = [
    { label: t('mySubjects', language), icon: <BookOpen className="h-4 w-4" />, route: 'subjects' },
    { label: t('askAiTutor', language), icon: <Sparkles className="h-4 w-4" />, route: 'ai_tutor' },
    { label: t('takeAssessment', language), icon: <FileCheck2 className="h-4 w-4" />, route: 'assessments' },
    { label: 'Quiz Games', icon: <Gem className="h-4 w-4" />, route: 'quiz_games' },
    { label: t('joinLiveClass', language), icon: <Video className="h-4 w-4" />, route: 'live_class' },
    { label: t('timetable', language), icon: <Calendar className="h-4 w-4" />, route: 'timetable' },
    { label: t('assignments', language), icon: <ClipboardList className="h-4 w-4" />, route: 'assignments' },
    { label: t('notes', language), icon: <FileText className="h-4 w-4" />, route: 'library' },
  ];

  const upcomingFeed = [
    { title: 'Physics: Kirchhoff’s Rules Live', meta: 'Today · 10:30 AM', badge: 'Live', tone: 'teal' as const, onClick: () => navigate('live_class') },
    ...assessments.filter((a) => a.status !== 'Completed' || a.scorePct === 70).slice(0, 2).map((asm) => ({
      title: asm.title,
      meta: `Due ${asm.dueDate} · ${asm.durationMin}m`,
      badge: asm.type,
      tone: 'orange' as const,
      onClick: () => navigate('assessments'),
    })),
    { title: 'Chemistry Boron Worksheet', meta: 'Due 06 Jan · Assignment', badge: 'Pending', tone: 'blue' as const, onClick: () => navigate('assignments') },
  ];

  const recentAchievements = [
    { title: 'Ruby Gemstone Key', meta: 'Chemistry · Unit 1 (100%)', badge: 'Earned', tone: 'purple' as const, onClick: () => navigate('quiz_games') },
    { title: 'Sapphire Key Unlocked', meta: 'Physics · Unit 1 Quiz', badge: 'Earned', tone: 'cyan' as const, onClick: () => navigate('quiz_games') },
    { title: '12-Day Study Streak', meta: 'Consistent learning log', badge: '+150 XP', tone: 'green' as const, onClick: () => navigate('achievements') },
  ];

  return (
    <div className="space-y-4 sm:space-y-5">
      <DashboardHeader
        title={`Welcome back, ${user.name.split(' ')[0]}`}
        subtitle={`${user.school} · Track your lessons, assessments, attendance, and achievements.`}
        meta={
          <div className="flex flex-wrap gap-1.5">
            <Badge tone="blue">{BOARDS[user.board].shortName}</Badge>
            <Badge tone="slate">Class {user.classLevel}</Badge>
            <Badge tone="slate">{user.academicYear}</Badge>
          </div>
        }
        actions={
          <>
            <Button variant="outline" size="sm" onClick={() => navigate('planner')}>
              <Calendar className="h-3.5 w-3.5" /> Study Plan
            </Button>
            <Button
              size="sm"
              onClick={() =>
                navigate('topic_learn', { subjectId: 'sub-phy-12', chapterId: 'ch-phy-2', topicId: 'tp-phy-2-2' })
              }
            >
              <Play className="h-3.5 w-3.5" /> {t('continueLearning', language)}
            </Button>
          </>
        }
      />

      {lockedBoundaryCh && (
        <InlineAlert tone="warning" title="Chapter Progression Gate Active (Strict > 70% Rule)">
          Physics Chapter 2 (<em>Current Electricity</em>) original score is <strong>70%</strong>. Chapter 3 remains locked until score strictly exceeds <strong>70%</strong>.{' '}
          <button
            onClick={() => navigate('subjects', { subjectId: 'sub-phy-12' })}
            className="font-semibold underline hover:text-amber-950"
          >
            View options &amp; retry →
          </button>
        </InlineAlert>
      )}

      {/* Main 70 / 30 Split */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 sm:gap-5 items-start">
        {/* Left Area (~70%) */}
        <div className="xl:col-span-8 space-y-4 sm:space-y-5 min-w-0">
          {/* 6 Pastel Stat Cards (3x2) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-3.5">
            <PastelStatCard
              title="Enrolled Subjects"
              value={subjects.length}
              subtitle={`${BOARDS[user.board].shortName} Class ${user.classLevel}`}
              trend="Active"
              icon={<BookOpen className="h-4 w-4" />}
              tone="blue"
              onClick={() => navigate('subjects')}
            />
            <PastelStatCard
              title="Completed Chapters"
              value={`${completedChapters}/${totalChapters}`}
              subtitle={`${Math.round((completedChapters / Math.max(1, totalChapters)) * 100)}% syllabus done`}
              trend="+2 this mo"
              icon={<CheckCircle2 className="h-4 w-4" />}
              tone="green"
              onClick={() => navigate('subjects')}
            />
            <PastelStatCard
              title="Avg Assessment Score"
              value="78%"
              subtitle="Gate threshold: > 70%"
              trend="+4.2%"
              icon={<Target className="h-4 w-4" />}
              tone="orange"
              onClick={() => navigate('assessments')}
            />
            <PastelStatCard
              title="Attendance Percentage"
              value="96%"
              subtitle="48 of 50 school days"
              trend="On Track"
              icon={<UserCheck className="h-4 w-4" />}
              tone="teal"
              onClick={() => navigate('attendance')}
            />
            <PastelStatCard
              title="Pending Assignments"
              value={pendingAssignments}
              subtitle="Due within 7 days"
              trend="Action"
              icon={<ClipboardList className="h-4 w-4" />}
              tone="cyan"
              onClick={() => navigate('assignments')}
            />
            <PastelStatCard
              title="Treasure Hunt Keys"
              value={`${collectedKeys}/${totalKeys}`}
              subtitle="Gemstone keys collected"
              trend="Play"
              icon={<Gem className="h-4 w-4" />}
              tone="purple"
              onClick={() => navigate('quiz_games')}
            />
          </div>

          {/* Learning Statistics Stacked Bar Chart */}
          <ChartCard
            title="Learning Statistics"
            subtitle="Lessons viewed, practice sets, and quiz attempts"
            right={
              <div className="inline-flex rounded-xl bg-[#F4EDED] p-0.5 text-[11px] font-semibold">
                {(['Week', 'Month', 'Term'] as const).map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setPeriod(p)}
                    className={`px-2.5 py-1 rounded-lg transition-colors ${
                      period === p ? 'bg-[#14213D] text-white' : 'text-[#64748B] hover:text-[#14213D]'
                    }`}
                  >
                    {p}
                  </button>
                ))}
              </div>
            }
          >
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={LEARNING_SERIES[period]} margin={{ top: 4, right: 8, left: -18, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#EFEAEA" vertical={false} />
                  <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                  <Tooltip
                    contentStyle={{
                      borderRadius: '12px',
                      border: '1px solid #EAE3E3',
                      fontSize: '12px',
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: '11px' }} />
                  <Bar dataKey="lessons" name="Lessons" stackId="a" fill="#14213D" radius={[0, 0, 0, 0]} maxBarSize={36} />
                  <Bar dataKey="practice" name="Practice" stackId="a" fill="#0D9488" maxBarSize={36} />
                  <Bar dataKey="quiz" name="Quizzes" stackId="a" fill="#FF6B5B" radius={[6, 6, 0, 0]} maxBarSize={36} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </ChartCard>

          {/* Continue Learning + Quick Actions */}
          <div className="bg-white rounded-2xl border border-[#EAE3E3] p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-[#14213D]">{t('continueLearning', language)}</h2>
              <Badge tone="blue">Saved at 21:08 / 31:00</Badge>
            </div>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-3.5 rounded-xl bg-[#FAF7F7] border border-[#EAE3E3]">
              <div className="space-y-1 flex-1 min-w-0">
                <p className="text-[11px] font-semibold text-[#FF6B5B]">Physics · Chapter 2: Current Electricity</p>
                <h3 className="text-sm sm:text-base font-bold text-[#14213D]">
                  {language === 'ta' ? 'கிர்ச்ஹாஃப் விதிகள் & வீட்ஸ்டோன் சமனச்சுற்று' : "Kirchhoff's Rules & Wheatstone Bridge"}
                </h3>
                <div className="pt-2 grid sm:grid-cols-2 gap-3">
                  <ProgressBar value={68} color="slate" label="Video Completion" />
                  <ProgressBar value={64} color="amber" label="Academic Mastery" />
                </div>
              </div>
              <div className="flex sm:flex-col gap-2 shrink-0">
                <Button
                  size="sm"
                  onClick={() =>
                    navigate('topic_learn', { subjectId: 'sub-phy-12', chapterId: 'ch-phy-2', topicId: 'tp-phy-2-2' })
                  }
                >
                  <Play className="h-3.5 w-3.5" /> Resume
                </Button>
                <Button size="sm" variant="outline" onClick={() => navigate('ai_tutor')}>
                  <Sparkles className="h-3.5 w-3.5" /> AI Tutor
                </Button>
              </div>
            </div>

            <div>
              <p className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B] mb-2">
                {t('quickActions', language)}
              </p>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {quickActions.map((qa) => (
                  <button
                    key={qa.label}
                    onClick={() => navigate(qa.route)}
                    className="flex items-center gap-2 px-3 py-2 rounded-xl border border-[#EAE3E3] bg-white hover:bg-[#F4EDED] hover:border-[#FF6B5B] text-[#14213D] transition-colors text-left"
                  >
                    <span className="text-[#FF6B5B] shrink-0">{qa.icon}</span>
                    <span className="text-[11px] font-semibold truncate">{qa.label}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Subject Mastery + Today's Timetable */}
          <div className="grid md:grid-cols-2 gap-4">
            <ChartCard
              title="Subject Mastery"
              subtitle="Board-wise progress across active subjects"
              right={
                <button
                  onClick={() => navigate('subjects')}
                  className="text-[11px] font-semibold text-[#FF6B5B] inline-flex items-center gap-1 hover:underline"
                >
                  All <ArrowRight className="h-3 w-3" />
                </button>
              }
            >
              <div className="space-y-3">
                {subjects.map((sub) => {
                  const lockedCount = sub.chapters.filter((c) => c.status === 'locked').length;
                  return (
                    <button
                      key={sub.id}
                      onClick={() => navigate('subjects', { subjectId: sub.id })}
                      className="w-full text-left p-2.5 rounded-xl bg-[#FAF7F7] border border-[#EFEAEA] hover:border-[#FF6B5B] transition-colors space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-[#14213D] truncate">
                          {language === 'ta' ? sub.nameTa : sub.name}
                        </span>
                        {lockedCount > 0 ? (
                          <Badge tone="amber"><Lock className="h-3 w-3" /> {lockedCount} locked</Badge>
                        ) : (
                          <Badge tone="green">On Track</Badge>
                        )}
                      </div>
                      <ProgressBar value={sub.masteryPct} color={sub.masteryPct > 70 ? 'green' : 'amber'} label="Mastery" showLabel />
                    </button>
                  );
                })}
              </div>
            </ChartCard>

            <ChartCard
              title="Today's Timetable"
              subtitle="Scheduled periods & sessions"
              right={
                <button
                  onClick={() => navigate('timetable')}
                  className="text-[11px] font-semibold text-[#FF6B5B] hover:underline"
                >
                  Full view
                </button>
              }
            >
              <div className="space-y-2">
                {TIMETABLE_TODAY.map((row, idx) => (
                  <div key={idx} className="flex items-start justify-between gap-2 p-2.5 rounded-xl bg-[#FAF7F7] border border-[#EFEAEA]">
                    <div className="min-w-0">
                      <p className="text-[10px] font-semibold text-[#64748B] tabular-nums">{row.time}</p>
                      <p className="text-xs font-bold text-[#14213D] truncate">{row.subject} — {row.topic}</p>
                      <p className="text-[11px] text-[#64748B] truncate">{row.room} · {row.teacher}</p>
                    </div>
                    <Badge tone={row.status === 'Upcoming' ? 'blue' : row.status === 'Completed' ? 'green' : 'slate'}>
                      {row.status}
                    </Badge>
                  </div>
                ))}
              </div>
            </ChartCard>
          </div>
        </div>

        {/* Right Area (~30%) */}
        <div className="xl:col-span-4 space-y-4 sm:space-y-5 min-w-0">
          <SummaryDonutWidget
            title="Attendance Summary"
            centerValue="96%"
            centerLabel="Present"
            data={[
              { name: 'Present', value: 48, color: '#16A34A' },
              { name: 'Late', value: 1, color: '#F59E0B' },
              { name: 'Absent', value: 1, color: '#FF6B5B' },
            ]}
          />
          <AcademicCalendarWidget />
          <CompactFeedWidget
            title="Upcoming Tasks & Classes"
            items={upcomingFeed}
            actionLabel="Assignments"
            onAction={() => navigate('assignments')}
          />
          <CompactFeedWidget
            title="Recent Achievements"
            items={recentAchievements}
            actionLabel="All"
            onAction={() => navigate('achievements')}
          />
        </div>
      </div>

      {/* Subtle shortcut row for analytics / awards */}
      <div className="hidden sm:flex items-center justify-between px-4 py-2.5 rounded-2xl bg-[#FFF0E5] border border-[#FDE0C8] text-xs text-[#14213D]">
        <span className="inline-flex items-center gap-2 font-medium">
          <Award className="h-4 w-4 text-[#F97316]" />
          Earn your next gemstone key in <strong>Treasure Hunt Quiz Games</strong> to unlock the subject chest reward.
        </span>
        <button
          onClick={() => navigate('quiz_games')}
          className="font-bold text-[#C2410C] hover:underline inline-flex items-center gap-1"
        >
          <BarChart3 className="h-3.5 w-3.5" /> Open Quiz Games
        </button>
      </div>
    </div>
  );
};
