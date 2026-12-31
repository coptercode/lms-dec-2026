import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Edit3,
  Globe,
  Mic,
  Pause,
  Play,
  Send,
  Sparkles,
  Square,
  Video,
} from 'lucide-react';
import { useLMS } from '../../context/LMSContext';
import { ACADEMIC_YEARS, BOARDS } from '../../data/boards';
import { BoardId, ClassLevel } from '../../types/lms';
import {
  Badge,
  Button,
  Card,
  InlineAlert,
  ProgressBar,
  SectionHeader,
  Tabs,
} from '../ui/Primitives';

export const AIVideoStudio: React.FC = () => {
  const { pushToast } = useLMS();

  const [board, setBoard] = useState<BoardId>('TN_STATE');
  const [academicYear, setAcademicYear] = useState(ACADEMIC_YEARS[0]);
  const [classLevel, setClassLevel] = useState<ClassLevel>(12);
  const [subject, setSubject] = useState('Physics');
  const [chapter, setChapter] = useState('Current Electricity');
  const [topic, setTopic] = useState('Wheatstone Bridge Balance');
  const [language, setLanguage] = useState('Bilingual (English + தமிழ்)');
  const [voice, setVoice] = useState('Ananya (Calm Academic · Female)');
  const [editorTab, setEditorTab] = useState('script');

  const [script, setScript] = useState(
    'Scene 1 [00:00]: Introduce the four resistors P, Q, R, S forming a diamond network.\nScene 2 [00:35]: Highlight the galvanometer across nodes B and D.\nScene 3 [01:15]: Apply Kirchhoff’s Voltage Rule to loops ABDA and BCDB.\nScene 4 [02:05]: Derive P/Q = R/S and demonstrate Meter Bridge measurement.'
  );
  const [scenes, setScenes] = useState([
    { id: 1, title: 'Diamond Network Intro', duration: '35s', status: 'Ready' },
    { id: 2, title: 'Galvanometer Zero-Current', duration: '40s', status: 'Ready' },
    { id: 3, title: 'KVR Loop Equations', duration: '50s', status: 'Ready' },
    { id: 4, title: 'Balance Condition & Lab', duration: '45s', status: 'Ready' },
  ]);

  const [renderState, setRenderState] = useState<'idle' | 'rendering' | 'paused' | 'done'>('idle');
  const [renderPct, setRenderPct] = useState(0);
  const [approved, setApproved] = useState(false);
  const [published, setPublished] = useState(false);

  const [qaChecks, setQaChecks] = useState({
    accuracy: true,
    citations: true,
    captions: true,
    pronunciation: false,
  });

  useEffect(() => {
    if (renderState !== 'rendering') return;
    const t = window.setInterval(() => {
      setRenderPct((p) => {
        if (p >= 100) {
          setRenderState('done');
          pushToast('Video rendering completed — Ready for human review', 'success');
          return 100;
        }
        return p + 10;
      });
    }, 350);
    return () => window.clearInterval(t);
  }, [renderState, pushToast]);

  return (
    <div className="space-y-5">
      <SectionHeader
        title="AI Animated Video Studio"
        subtitle="Generate curriculum-grounded animated lessons — Human review is mandatory before publication"
        actions={
          <Badge tone={published ? 'green' : approved ? 'blue' : 'amber'}>
            {published ? 'Published' : approved ? 'Approved (Ready to Publish)' : 'Draft · Review Required'}
          </Badge>
        }
      />

      {/* Context Selectors */}
      <Card className="p-4 grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
        <div>
          <label className="block text-[10px] font-semibold uppercase text-slate-500 mb-1">Board</label>
          <select value={board} onChange={(e) => setBoard(e.target.value as BoardId)} className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white">
            {(Object.keys(BOARDS) as BoardId[]).map((b) => <option key={b} value={b}>{BOARDS[b].shortName}</option>)}
          </select>
        </div>
        <div>
          <label className="block text-[10px] font-semibold uppercase text-slate-500 mb-1">Academic Year</label>
          <select value={academicYear} onChange={(e) => setAcademicYear(e.target.value)} className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white">
            {ACADEMIC_YEARS.map((y) => <option key={y}>{y}</option>)}
          </select>
        </div>
        <div>
          <label className="block text-[10px] font-semibold uppercase text-slate-500 mb-1">Class</label>
          <select value={classLevel} onChange={(e) => setClassLevel(Number(e.target.value) as ClassLevel)} className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white">
            {[9, 10, 11, 12].map((c) => <option key={c} value={c}>Class {c}</option>)}
          </select>
        </div>
        <div>
          <label className="block text-[10px] font-semibold uppercase text-slate-500 mb-1">Subject</label>
          <input value={subject} onChange={(e) => setSubject(e.target.value)} className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg" />
        </div>
        <div>
          <label className="block text-[10px] font-semibold uppercase text-slate-500 mb-1">Chapter</label>
          <input value={chapter} onChange={(e) => setChapter(e.target.value)} className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg" />
        </div>
        <div>
          <label className="block text-[10px] font-semibold uppercase text-slate-500 mb-1">Topic</label>
          <input value={topic} onChange={(e) => setTopic(e.target.value)} className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg" />
        </div>
      </Card>

      {/* Primary Action Toolbar (All 12 required buttons) */}
      <Card className="p-3 flex flex-wrap gap-2">
        <Button size="sm" onClick={() => { setRenderPct(0); setApproved(false); setPublished(false); pushToast('AI storyboard & script drafted from approved source', 'success'); }}>
          <Sparkles className="h-3.5 w-3.5" /> Generate Video
        </Button>
        <Button size="sm" variant="outline" onClick={() => setEditorTab('script')}><Edit3 className="h-3.5 w-3.5" /> Edit Script</Button>
        <Button size="sm" variant="outline" onClick={() => setEditorTab('scene')}><Video className="h-3.5 w-3.5" /> Edit Scene</Button>
        <Button size="sm" variant="outline" onClick={() => { setVoice(voice.includes('Ananya') ? 'Karthik (Clear Academic · Male)' : 'Ananya (Calm Academic · Female)'); pushToast('Voice updated', 'info'); }}>
          <Mic className="h-3.5 w-3.5" /> Change Voice
        </Button>
        <Button size="sm" variant="outline" onClick={() => { setLanguage(language.includes('Bilingual') ? 'Tamil (தமிழ்)' : 'Bilingual (English + தமிழ்)'); pushToast('Narration & captions translated', 'info'); }}>
          <Globe className="h-3.5 w-3.5" /> Translate
        </Button>
        <Button size="sm" variant="outline" onClick={() => pushToast('Animation preview started', 'info')}><Play className="h-3.5 w-3.5" /> Preview</Button>
        <Button size="sm" variant="secondary" disabled={renderState === 'rendering'} onClick={() => setRenderState('rendering')}>Render</Button>
        <Button size="sm" variant="outline" disabled={renderState !== 'rendering'} onClick={() => setRenderState('paused')}><Pause className="h-3.5 w-3.5" /> Pause</Button>
        <Button size="sm" variant="outline" disabled={renderState !== 'paused'} onClick={() => setRenderState('rendering')}>Resume</Button>
        <Button size="sm" variant="ghost" disabled={renderState === 'idle'} onClick={() => { setRenderState('idle'); setRenderPct(0); }}><Square className="h-3.5 w-3.5" /> Cancel</Button>
        <Button
          size="sm"
          variant="success"
          disabled={renderState !== 'done' && renderPct < 100}
          onClick={() => { setApproved(true); pushToast('Human review approved! Publication unlocked.', 'success'); }}
        >
          <CheckCircle2 className="h-3.5 w-3.5" /> Approve
        </Button>
        <Button
          size="sm"
          disabled={!approved}
          onClick={() => { setPublished(true); pushToast('Video published to student portal', 'success'); }}
        >
          <Send className="h-3.5 w-3.5" /> Publish
        </Button>
      </Card>

      <div className="grid xl:grid-cols-3 gap-5">
        {/* Left: Editors */}
        <Card className="xl:col-span-2 p-5 space-y-4">
          <Tabs
            tabs={[
              { id: 'script', label: 'Script Editor' },
              { id: 'storyboard', label: 'Storyboard' },
              { id: 'scene', label: 'Scene Editor' },
              { id: 'captions', label: 'Captions & Transcript' },
              { id: 'versions', label: 'Version History' },
            ]}
            active={editorTab}
            onChange={setEditorTab}
          />

          {editorTab === 'script' && (
            <textarea
              rows={9}
              value={script}
              onChange={(e) => setScript(e.target.value)}
              className="w-full p-3 text-sm font-mono border border-slate-300 rounded-lg leading-relaxed"
            />
          )}

          {editorTab === 'storyboard' && (
            <div className="grid sm:grid-cols-2 gap-3">
              {scenes.map((sc) => (
                <div key={sc.id} className="p-3.5 rounded-lg border border-slate-200 bg-slate-50">
                  <div className="h-24 rounded bg-slate-900 text-white flex items-center justify-center text-xs font-medium mb-2">
                    Scene {sc.id} Vector Preview
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-900">{sc.title}</span>
                    <Badge tone="slate">{sc.duration}</Badge>
                  </div>
                </div>
              ))}
            </div>
          )}

          {editorTab === 'scene' && (
            <div className="space-y-2.5">
              {scenes.map((sc) => (
                <div key={sc.id} className="p-3 rounded-lg border border-slate-200 flex items-center justify-between gap-2">
                  <input
                    value={sc.title}
                    onChange={(e) => setScenes((p) => p.map((x) => x.id === sc.id ? { ...x, title: e.target.value } : x))}
                    className="flex-1 px-2.5 py-1 text-xs border border-slate-300 rounded"
                  />
                  <Badge tone="blue">{sc.duration}</Badge>
                </div>
              ))}
            </div>
          )}

          {editorTab === 'captions' && (
            <div className="space-y-2 text-xs text-slate-700">
              <p className="p-2.5 rounded bg-slate-50 border border-slate-200"><strong>[00:00 EN]:</strong> Let us construct a balanced Wheatstone Bridge using resistors P, Q, R, and S.</p>
              <p className="p-2.5 rounded bg-slate-50 border border-slate-200"><strong>[00:00 TA]:</strong> P, Q, R, S ஆகிய மின்தடைகளைப் பயன்படுத்தி வீட்ஸ்டோன் சமனச்சுற்றை அமைப்போம்.</p>
            </div>
          )}

          {editorTab === 'versions' && (
            <div className="space-y-2 text-xs">
              <div className="p-3 rounded border border-slate-200 flex justify-between"><span><strong>v1.1 (Current)</strong> · Bilingual Narration Added</span><span className="text-slate-400">2026-12-29</span></div>
              <div className="p-3 rounded border border-slate-200 flex justify-between"><span><strong>v1.0</strong> · Initial English Storyboard Draft</span><span className="text-slate-400">2026-12-26</span></div>
            </div>
          )}
        </Card>

        {/* Right: Preview + Render + Mandatory Human QA */}
        <div className="space-y-4">
          <Card className="p-4 space-y-3">
            <h3 className="text-sm font-semibold text-slate-900">Animation Preview</h3>
            <div className="aspect-video rounded-lg bg-slate-900 text-white flex flex-col items-center justify-center p-4 text-center">
              <svg viewBox="0 0 220 110" className="w-48">
                <polygon points="110,12 185,55 110,98 35,55" fill="none" stroke="#60a5fa" strokeWidth="2.5" />
                <line x1="110" y1="12" x2="110" y2="98" stroke="#f59e0b" strokeWidth="2" strokeDasharray="4 3" />
                <circle cx="110" cy="55" r="10" fill="#1e293b" stroke="#fbbf24" strokeWidth="2" />
                <text x="106" y="59" fill="#fde68a" fontSize="9">G</text>
              </svg>
              <p className="text-[11px] text-slate-300 mt-1">{voice} · {language}</p>
            </div>
            <ProgressBar
              value={renderPct}
              color={renderState === 'done' ? 'green' : renderState === 'paused' ? 'amber' : 'blue'}
              label={`Rendering Progress (${renderState})`}
              showLabel
            />
          </Card>

          <Card className="p-4 space-y-3">
            <h3 className="text-sm font-semibold text-slate-900">Approved Source Materials</h3>
            <p className="text-xs text-slate-600 p-2.5 rounded bg-slate-50 border border-slate-200">
              TN State Board Physics Vol-1 Ch 2 §2.4.2 · Verified Faculty Notes v2.1
            </p>
            <h3 className="text-sm font-semibold text-slate-900 pt-1">Mandatory Human Review</h3>
            <div className="space-y-1.5 text-xs">
              {[
                { key: 'accuracy', label: 'Formula & concept accuracy verified' },
                { key: 'citations', label: 'Approved source mapping attached' },
                { key: 'captions', label: 'EN & Tamil captions aligned' },
                { key: 'pronunciation', label: 'Voice pronunciation checked' },
              ].map((c) => {
                const k = c.key as keyof typeof qaChecks;
                return (
                  <label key={k} className="flex items-center gap-2 cursor-pointer">
                    <input type="checkbox" checked={qaChecks[k]} onChange={() => setQaChecks((p) => ({ ...p, [k]: !p[k] }))} />
                    <span>{c.label}</span>
                  </label>
                );
              })}
            </div>
            {!approved && (
              <InlineAlert tone="warning">
                Publish button remains locked until rendering reaches 100% and a human reviewer clicks <strong>Approve</strong>.
              </InlineAlert>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
};
