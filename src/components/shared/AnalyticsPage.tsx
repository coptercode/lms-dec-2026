import React from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Download, Printer } from 'lucide-react';
import { useLMS } from '../../context/LMSContext';
import { ANALYTICS_TREND, HEATMAP_TOPICS } from '../../data/mockData';
import { Badge, Button, Card, InlineAlert, SectionHeader, StatCard } from '../ui/Primitives';

export const AnalyticsPage: React.FC = () => {
  const { subjects, pushToast } = useLMS();

  const subjectChartData = subjects.map((s) => ({
    name: s.name,
    mastery: s.masteryPct,
    videoCompletion: s.videoCompletionPct,
    syllabus: s.syllabusCoveragePct,
  }));

  const exportCSV = () => {
    const rows = [
      ['Subject', 'Academic Mastery (%)', 'Video Completion (%)', 'Syllabus Coverage (%)'],
      ...subjects.map((s) => [s.name, s.masteryPct, s.videoCompletionPct, s.syllabusCoveragePct]),
    ];
    const csv = rows.map((r) => r.join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'lms-academic-analytics.csv';
    a.click();
    URL.revokeObjectURL(url);
    pushToast('CSV report exported', 'success');
  };

  const cellColor = (v: number) =>
    v >= 80 ? 'bg-emerald-600 text-white' : v > 70 ? 'bg-emerald-200 text-emerald-950' : v >= 60 ? 'bg-amber-200 text-amber-950' : 'bg-rose-200 text-rose-950';

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Analytics & Reports"
        subtitle="Academic mastery and video completion are tracked strictly as separate metrics"
        actions={
          <>
            <Button size="sm" variant="outline" onClick={exportCSV}>
              <Download className="h-3.5 w-3.5" /> Export CSV
            </Button>
            <Button size="sm" variant="outline" onClick={() => pushToast('XLSX workbook generated for authorized role', 'success')}>
              <Download className="h-3.5 w-3.5" /> Export XLSX
            </Button>
            <Button size="sm" variant="outline" onClick={() => window.print()}>
              <Printer className="h-3.5 w-3.5" /> Print / PDF
            </Button>
          </>
        }
      />

      <InlineAlert tone="info" title="Metric Separation Policy">
        <strong>Video Completion</strong> (playback progress) never inflates <strong>Academic Mastery</strong> (verified assessment &amp; topic performance). For example, Physics Chapter 2 shows 92% video completion alongside 70% original assessment mastery.
      </InlineAlert>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard label="Academic Mastery" value="78%" sublabel="Assessment-verified average" tone="blue" />
        <StatCard label="Video Completion" value="84%" sublabel="Separate playback metric" tone="slate" />
        <StatCard label="Attendance Trend" value="96%" sublabel="Up +3% since Aug" tone="green" />
        <StatCard label="Assignment Completion" value="90%" sublabel="Study consistency: 86%" tone="green" />
      </div>

      <div className="grid lg:grid-cols-2 gap-4">
        <Card className="p-5">
          <h2 className="text-sm font-semibold text-slate-900 mb-3">Mastery vs Video Completion Trend</h2>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={ANALYTICS_TREND}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2DADA" />
                <XAxis dataKey="month" tick={{ fontSize: 12, fill: '#14213D' }} />
                <YAxis domain={[50, 100]} tick={{ fontSize: 12, fill: '#64748B' }} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Line type="monotone" dataKey="mastery" name="Academic Mastery (%)" stroke="#14213D" strokeWidth={2.5} />
                <Line type="monotone" dataKey="videoCompletion" name="Video Completion (%)" stroke="#FF6B5B" strokeWidth={2} strokeDasharray="4 4" />
                <Line type="monotone" dataKey="attendance" name="Attendance (%)" stroke="#16A34A" strokeWidth={2} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card className="p-5">
          <h2 className="text-sm font-semibold text-slate-900 mb-3">Subject Mastery vs Coverage</h2>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={subjectChartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2DADA" />
                <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#14213D' }} />
                <YAxis domain={[0, 100]} tick={{ fontSize: 12, fill: '#64748B' }} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="mastery" name="Academic Mastery" fill="#14213D" radius={[4, 4, 0, 0]} />
                <Bar dataKey="videoCompletion" name="Video Completion" fill="#FF6B5B" radius={[4, 4, 0, 0]} />
                <Bar dataKey="syllabus" name="Syllabus Coverage" fill="#16A34A" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
      </div>

      {/* Topic Performance Heatmap + Intervention Recommendations */}
      <div className="grid lg:grid-cols-3 gap-4">
        <Card className="lg:col-span-2 p-5 overflow-x-auto">
          <h2 className="text-sm font-semibold text-slate-900 mb-3">Topic Performance Heatmap (Last 4 Weeks)</h2>
          <table className="w-full text-xs min-w-[460px]">
            <thead>
              <tr className="text-slate-500 uppercase">
                <th className="text-left pb-2">Topic</th>
                <th className="pb-2">Week 1</th>
                <th className="pb-2">Week 2</th>
                <th className="pb-2">Week 3</th>
                <th className="pb-2">Week 4</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white">
              {HEATMAP_TOPICS.map((row) => (
                <tr key={row.topic}>
                  <td className="py-1.5 pr-3 font-medium text-slate-800">{row.topic}</td>
                  {[row.w1, row.w2, row.w3, row.w4].map((v, i) => (
                    <td key={i} className="p-1">
                      <div className={`py-1.5 text-center rounded font-semibold tabular-nums ${cellColor(v)}`}>{v}%</div>
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </Card>

        <Card className="p-5 space-y-3">
          <h2 className="text-sm font-semibold text-slate-900">Weak Topics &amp; Interventions</h2>
          <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs">
            <Badge tone="red">Learning Gap</Badge>
            <p className="font-semibold text-rose-900 mt-1">Boron Halides (60%)</p>
            <p className="text-rose-800 mt-0.5">Recommended: Review back-bonding flashcards and solve 5 MCQ drills.</p>
          </div>
          <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs">
            <Badge tone="amber">Boundary Risk</Badge>
            <p className="font-semibold text-amber-900 mt-1">Kirchhoff&apos;s Rules (64%)</p>
            <p className="text-amber-800 mt-0.5">Recommended: Retry loop sign convention practice before retaking Ch 2 Gate.</p>
          </div>
          <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs">
            <p className="font-semibold text-slate-900">AI Tutor Usage (This Month)</p>
            <p className="text-slate-600 mt-0.5">34 grounded queries · 12 notes saved · 0 integrity violations</p>
          </div>
        </Card>
      </div>
    </div>
  );
};
