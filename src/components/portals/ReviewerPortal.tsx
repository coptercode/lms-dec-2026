import React, { useState } from 'react';
import {
  CheckCircle2,
  ClipboardCheck,
  FileCheck2,
  ShieldCheck,
  Video,
  XCircle,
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
import { ContentLifecycle } from '../../types/lms';
import { Badge, Button, Card, Modal } from '../ui/Primitives';
import {
  AcademicCalendarWidget,
  ChartCard,
  CompactFeedWidget,
  DashboardHeader,
  PastelStatCard,
  SummaryDonutWidget,
} from '../shared/DashboardWidgets';

const LIFECYCLE_STAGES: ContentLifecycle[] = [
  'Draft',
  'Review',
  'Approved',
  'Scheduled',
  'Published',
  'Archived',
];

const REVIEW_VOLUME = [
  { week: 'W1', approved: 14, rejected: 2 },
  { week: 'W2', approved: 18, rejected: 3 },
  { week: 'W3', approved: 12, rejected: 1 },
  { week: 'W4', approved: 21, rejected: 2 },
];

export const ReviewerDashboard: React.FC = () => {
  const { media: assets, activeRoute, updateMediaLifecycle, pushToast } = useLMS();
  const media = assets.filter(item => activeRoute === 'video_review' ? item.contentType === 'Video'
    : activeRoute === 'review_queue' ? item.lifecycle === 'Review' : true);
  const [feedbackAssetId, setFeedbackAssetId] = useState<string | null>(null);
  const [feedbackText, setFeedbackText] = useState('');
  const [rejectedCount, setRejectedCount] = useState(2);

  const counts = {
    review: media.filter((m) => m.lifecycle === 'Review').length,
    approved: media.filter((m) => m.lifecycle === 'Approved').length,
    ai: media.filter((m) => m.aiGenerated).length,
    published: media.filter((m) => m.lifecycle === 'Published').length,
    verified: media.filter((m) => m.sourceVerified).length,
  };

  const nextStage = (cur: ContentLifecycle): ContentLifecycle => {
    const idx = LIFECYCLE_STAGES.indexOf(cur);
    return LIFECYCLE_STAGES[Math.min(LIFECYCLE_STAGES.length - 1, idx + 1)];
  };

  return (
    <div className="space-y-4 sm:space-y-5">
      <DashboardHeader
        title={activeRoute === 'video_review' ? 'Video review' : activeRoute === 'review_queue' ? 'Pending reviews' : 'Content Reviewer Dashboard'}
        subtitle="Academic QA queue, source verification, AI video review & lifecycle governance."
      />

      {/* Lifecycle pipeline strip */}
      <div className="bg-white rounded-2xl border border-[#EAE3E3] p-3.5 overflow-x-auto">
        <div className="flex items-center gap-2 min-w-max">
          {LIFECYCLE_STAGES.map((stage, i) => (
            <React.Fragment key={stage}>
              <div className="px-3 py-1.5 rounded-xl bg-[#FAF7F7] border border-[#EAE3E3] text-xs flex items-center gap-2">
                <span className="font-semibold text-[#14213D]">{stage}</span>
                <Badge tone="slate">{media.filter((m) => m.lifecycle === stage).length}</Badge>
              </div>
              {i < LIFECYCLE_STAGES.length - 1 && <span className="text-[#64748B]">→</span>}
            </React.Fragment>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 sm:gap-5 items-start">
        <div className="xl:col-span-8 space-y-4 sm:space-y-5 min-w-0">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-3.5">
            <PastelStatCard title="Pending Reviews" value={counts.review} subtitle="Awaiting QA sign-off" trend="Queue" icon={<ClipboardCheck className="h-4 w-4" />} tone="orange" />
            <PastelStatCard title="Approved Content" value={counts.approved} subtitle="Ready for schedule" trend="Active" icon={<CheckCircle2 className="h-4 w-4" />} tone="green" />
            <PastelStatCard title="Rejected / Returned" value={rejectedCount} subtitle="Sent back to Draft" trend="Dec" icon={<XCircle className="h-4 w-4" />} tone="purple" />
            <PastelStatCard title="AI-Generated Items" value={counts.ai} subtitle="Human QA mandatory" trend="Verify" icon={<Video className="h-4 w-4" />} tone="blue" />
            <PastelStatCard title="Published Assets" value={counts.published} subtitle="Live for learners" trend="Live" icon={<ShieldCheck className="h-4 w-4" />} tone="teal" />
            <PastelStatCard title="Source Verified" value={`${counts.verified}/${media.length}`} subtitle="Citations validated" trend="QA" icon={<FileCheck2 className="h-4 w-4" />} tone="cyan" />
          </div>

          <ChartCard title="Review Throughput" subtitle="Weekly approved vs returned content items">
            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={REVIEW_VOLUME} margin={{ top: 4, right: 8, left: -18, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#EFEAEA" vertical={false} />
                  <XAxis dataKey="week" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                  <Tooltip contentStyle={{ borderRadius: '12px', border: '1px solid #EAE3E3', fontSize: '12px' }} />
                  <Legend wrapperStyle={{ fontSize: '11px' }} />
                  <Bar dataKey="approved" name="Approved" fill="#16A34A" radius={[6, 6, 0, 0]} maxBarSize={36} />
                  <Bar dataKey="rejected" name="Returned" fill="#FF6B5B" radius={[6, 6, 0, 0]} maxBarSize={36} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </ChartCard>

          {/* Assigned Review Queue */}
          <div className="space-y-2.5">
            {!media.length && <p role="status">No matching content.</p>}
            {media.map((item) => (
              <Card key={item.id} className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3 rounded-2xl border-[#EAE3E3]">
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge tone={item.lifecycle === 'Published' ? 'green' : item.lifecycle === 'Review' ? 'amber' : item.lifecycle === 'Approved' ? 'blue' : 'slate'}>
                      {item.lifecycle}
                    </Badge>
                    <Badge tone="slate">{item.board}</Badge>
                    <Badge tone="slate">{item.contentType}</Badge>
                    {item.aiGenerated && <Badge tone="violet">AI Generated</Badge>}
                    <Badge tone={item.sourceVerified ? 'green' : 'red'}>
                      {item.sourceVerified ? 'Source Verified' : 'Needs Check'}
                    </Badge>
                  </div>
                  <h3 className="text-sm font-bold text-[#14213D]">{item.title}</h3>
                  <p className="text-[11px] text-[#64748B]">
                    {item.subject} · {item.chapter} · {item.language} · {item.version} · By {item.uploadedBy}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2 shrink-0">
                  <Button size="sm" variant="outline" onClick={() => { setFeedbackAssetId(item.id); setFeedbackText(''); }}>
                    Reject / Feedback
                  </Button>
                  {item.lifecycle !== 'Published' && item.lifecycle !== 'Archived' && (
                    <Button size="sm" variant="success" onClick={() => updateMediaLifecycle(item.id, nextStage(item.lifecycle))}>
                      Advance to {nextStage(item.lifecycle)}
                    </Button>
                  )}
                </div>
              </Card>
            ))}
          </div>
        </div>

        <div className="xl:col-span-4 space-y-4 sm:space-y-5 min-w-0">
          <SummaryDonutWidget
            title="Review Status"
            centerValue={`${media.length}`}
            centerLabel="Total"
            data={[
              { name: 'Published', value: Math.max(1, counts.published), color: '#16A34A' },
              { name: 'Approved', value: Math.max(1, counts.approved), color: '#3B82F6' },
              { name: 'In Review', value: Math.max(1, counts.review), color: '#FF6B5B' },
            ]}
          />
          <AcademicCalendarWidget title="Publish Schedule" />
          <CompactFeedWidget
            title="Recent Review History"
            items={[
              { title: 'Gauss Law Video Approved', meta: 'Tamil captions verified', badge: 'Approved', tone: 'green' },
              { title: 'Matrix Notes Returned', meta: 'Citation format update', badge: 'Draft', tone: 'orange' },
              { title: 'Electrostatics Lab Published', meta: 'Class 12 · TN State', badge: 'Live', tone: 'teal' },
            ]}
          />
        </div>
      </div>

      <Modal
        open={!!feedbackAssetId}
        onClose={() => setFeedbackAssetId(null)}
        title="Send Back with Review Feedback"
        footer={
          <>
            <Button variant="outline" onClick={() => setFeedbackAssetId(null)}>Cancel</Button>
            <Button
              variant="danger"
              onClick={() => {
                if (feedbackAssetId) updateMediaLifecycle(feedbackAssetId, 'Draft');
                setRejectedCount((c) => c + 1);
                pushToast('Returned to Draft with reviewer notes', 'warning');
                setFeedbackAssetId(null);
              }}
            >
              Return to Draft
            </Button>
          </>
        }
      >
        <textarea rows={4} value={feedbackText} onChange={(e) => setFeedbackText(e.target.value)} placeholder="Describe formula corrections, citation mismatches, or Tamil caption edits..." className="w-full p-3 text-sm border border-slate-300 rounded-lg" />
      </Modal>
    </div>
  );
};
