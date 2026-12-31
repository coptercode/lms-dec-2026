import React, { useState } from 'react';
import {
  BookOpen,
  Lock,
  Send,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import { useLMS } from '../../context/LMSContext';
import { BOARDS } from '../../data/boards';
import { Badge, Button, Card, InlineAlert, SectionHeader } from '../ui/Primitives';

interface ChatMsg {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  source?: string;
  actionTag?: string;
}

const TUTOR_ACTIONS = [
  'Explain Simply',
  'Explain Deeply',
  'Analogy',
  'Step-by-Step Solution',
  'Socratic Hint',
  'Exam Answer',
  'Quiz Me',
  'Summarize',
  'Translate',
  'Show Source',
  'Give Example',
  'Create Practice',
  'Save Note',
  'Report Answer',
  'Ask Teacher',
];

const APPROVED_SOURCES = [
  'TN State Board Vol-1 · Physics Ch 2 (pp. 88–104)',
  'Dr. Aravind Narayanan Verified Lecture Notes v2.1',
  'Approved Worked Example Bank #EX-204',
];

const ACTION_RESPONSES: Record<string, string> = {
  'Explain Simply': 'A Wheatstone bridge is like a balanced seesaw for electricity. When the resistance ratio P/Q equals R/S, the voltage on both middle sides is equal, so zero current flows through the center meter.',
  'Explain Deeply': 'Applying KCR at nodes B and D with I_g = 0 yields I₁ = I₃ and I₂ = I₄. Applying KVR to loops ABDA and BCDB gives I₁P = I₂R and I₁Q = I₂S. Dividing produces the invariant balance ratio P/Q = R/S.',
  'Analogy': 'Think of two parallel water pipes of identical pressure drop. If the valve restriction ratio on pipe 1 matches pipe 2, no water moves across the connecting bridge pipe.',
  'Step-by-Step Solution': '1. Label branch currents I₁, I₂, I_g.\n2. Set I_g = 0 for balanced condition.\n3. Loop ABDA: I₁P - I₂R = 0 ⇒ I₁P = I₂R.\n4. Loop BCDB: I₁Q - I₂S = 0 ⇒ I₁Q = I₂S.\n5. Divide Eq (3) by Eq (4): P/Q = R/S.',
  'Socratic Hint': 'Before using any equation: if no current passes through the galvanometer between B and D, what must be true about the electric potential at B compared to D?',
  'Exam Answer': '5-Mark Board Format:\n• Draw labeled Wheatstone bridge circuit (1 mark)\n• State KCR & KVR (1 mark)\n• Loop equations for ABDA & BCDB (2 marks)\n• Final balance ratio P/Q = R/S (1 mark).',
  'Quiz Me': 'Quick Check: If P = 12 Ω, Q = 24 Ω, and R = 15 Ω, what resistance S balances the bridge?',
  'Summarize': '• KCR: ΣI = 0 (charge conservation)\n• KVR: ΣΔV = 0 (energy conservation)\n• Balanced Bridge: P/Q = R/S (zero galvanometer current).',
  'Translate': 'தமிழ் மொழிபெயர்ப்பு: வீட்ஸ்டோன் சமனச்சுற்று சமநிலையில் இருக்கும்போது, கால்வனோமீட்டர் வழியே மின்னோட்டம் செல்லாது (Ig = 0). சமநிலை நிபந்தனை: P/Q = R/S.',
  'Show Source': 'Grounded exclusively in TN State Board Class 12 Physics Volume-1, Chapter 2, Section 2.4.2 (Approved Textbook) and Verified Class Notes v2.1.',
  'Give Example': 'Meter Bridge lab setup: if the balance point is at l = 40 cm, then R/S = 40/60 = 2/3, allowing precise determination of an unknown wire resistance.',
  'Create Practice': 'Practice Problem Generated:\nTwo resistors 6 Ω and 9 Ω occupy arms P and Q. If arm R is 8 Ω, compute arm S and verify the total resistance across a 10 V source.',
};

export const AITutorPage: React.FC = () => {
  const {
    user,
    gradedExamActive,
    setGradedExamActive,
    saveNote,
    pushToast,
  } = useLMS();

  const [input, setInput] = useState('');
  const [messages, setMessages] = useState<ChatMsg[]>([
    {
      id: 'm-1',
      role: 'assistant',
      content: `Hello ${user.name.split(' ')[0]}. I am grounded in your approved ${BOARDS[user.board].shortName} Class ${user.classLevel} Physics syllabus (Chapter 2: Current Electricity — Kirchhoff's Rules & Wheatstone Bridge). How can I help you learn today?`,
      source: APPROVED_SOURCES[0],
    },
  ]);

  const handleAction = (action: string) => {
    if (gradedExamActive) {
      pushToast('Restricted during graded assessment', 'error', 'AI assistance is disabled while an exam lock is active.');
      return;
    }
    if (action === 'Save Note') {
      const lastBot = [...messages].reverse().find((m) => m.role === 'assistant');
      saveNote('AI Tutor Explanation (Current Electricity)', lastBot?.content || '', APPROVED_SOURCES[0]);
      return;
    }
    if (action === 'Report Answer') {
      pushToast('Answer flagged for faculty & content reviewer QA', 'warning');
      return;
    }
    if (action === 'Ask Teacher') {
      pushToast('Conversation snippet forwarded to Dr. Aravind Narayanan', 'success');
      return;
    }

    const reply = ACTION_RESPONSES[action] || 'Here is an approved curriculum-grounded explanation.';
    setMessages((prev) => [
      ...prev,
      { id: `u-${Date.now()}`, role: 'user', content: action, actionTag: action },
      { id: `a-${Date.now() + 1}`, role: 'assistant', content: reply, source: APPROVED_SOURCES[0] },
    ]);
  };

  const handleSend = (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim() || gradedExamActive) return;
    const userPrompt = input.trim();
    setMessages((prev) => [
      ...prev,
      { id: `u-${Date.now()}`, role: 'user', content: userPrompt },
      {
        id: `a-${Date.now() + 1}`,
        role: 'assistant',
        content: `Based on your ${BOARDS[user.board].shortName} Class ${user.classLevel} syllabus: apply Kirchhoff's Voltage Rule carefully around the closed loop, assigning −IR when traversing along the current direction and +ε from negative to positive terminal. Let me know if you want a Socratic hint or full worked example.`,
        source: APPROVED_SOURCES[1],
      },
    ]);
    setInput('');
  };

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Contextual AI Tutor"
        subtitle={`${BOARDS[user.board].shortName} · Class ${user.classLevel} · Physics · Ch 2: Current Electricity · Wheatstone Bridge`}
      />

      {gradedExamActive && (
        <InlineAlert tone="error" title="AI Tutor Restricted During Graded Assessment">
          To uphold academic integrity, AI explanations, solutions, translations, and hints are strictly disabled while a graded examination is in progress. Only approved emergency technical help remains accessible.
        </InlineAlert>
      )}

      <div className="grid xl:grid-cols-4 gap-5">
        {/* Chat Column */}
        <Card className="xl:col-span-3 flex flex-col min-h-[540px]">
          {/* Context header */}
          <div className="p-3.5 border-b border-slate-200 bg-slate-50 rounded-t-xl flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <Badge tone="blue"><Sparkles className="h-3 w-3" /> Grounded Tutor</Badge>
              <Badge tone="slate">{BOARDS[user.board].shortName}</Badge>
              <Badge tone="slate">Class {user.classLevel}</Badge>
              <Badge tone="slate">Physics · Ch 2</Badge>
            </div>
            <Badge tone={gradedExamActive ? 'red' : 'green'}>
              {gradedExamActive ? 'Locked (Exam Active)' : 'Policy Compliant'}
            </Badge>
          </div>

          {/* Action Chips (All 15 required) */}
          <div className="p-3 border-b border-slate-100 flex flex-wrap gap-1.5">
            {TUTOR_ACTIONS.map((act) => (
              <button
                key={act}
                disabled={gradedExamActive}
                onClick={() => handleAction(act)}
                className="px-2.5 py-1 text-[11px] font-medium rounded-full border border-slate-200 bg-white hover:bg-blue-50 hover:border-blue-300 hover:text-blue-800 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
              >
                {act}
              </button>
            ))}
          </div>

          {/* Messages */}
          <div className="flex-1 p-4 space-y-3 overflow-y-auto max-h-[420px]">
            {messages.map((msg) => (
              <div key={msg.id} className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                <div
                  className={`max-w-[85%] rounded-xl px-4 py-3 text-sm leading-relaxed whitespace-pre-line ${
                    msg.role === 'user'
                      ? 'bg-blue-700 text-white'
                      : 'bg-slate-100 text-slate-900 border border-slate-200'
                  }`}
                >
                  {msg.content}
                  {msg.source && (
                    <p className="mt-2 pt-2 border-t border-slate-200/80 text-[11px] text-slate-500 flex items-center gap-1">
                      <BookOpen className="h-3 w-3 shrink-0" /> Approved source: {msg.source}
                    </p>
                  )}
                </div>
              </div>
            ))}
          </div>

          {/* Input */}
          <form onSubmit={handleSend} className="p-3 border-t border-slate-200 flex gap-2">
            <input
              value={input}
              disabled={gradedExamActive}
              onChange={(e) => setInput(e.target.value)}
              placeholder={
                gradedExamActive
                  ? 'AI input locked during active graded assessment'
                  : 'Ask a question in English or Tamil about this topic...'
              }
              className="flex-1 px-3 py-2 text-sm border border-slate-300 rounded-lg disabled:bg-slate-100 disabled:cursor-not-allowed"
            />
            <Button type="submit" disabled={gradedExamActive || !input.trim()}>
              <Send className="h-4 w-4" /> Send
            </Button>
          </form>
        </Card>

        {/* Approved Sources Panel */}
        <Card className="p-4 h-fit space-y-4">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 mb-2">Approved Learning Sources</h3>
            <ul className="space-y-2">
              {APPROVED_SOURCES.map((src) => (
                <li key={src} className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-700">
                  {src}
                </li>
              ))}
            </ul>
          </div>
          <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900 flex gap-2">
            <ShieldAlert className="h-4 w-4 shrink-0 mt-0.5 text-amber-700" />
            <div>
              <p className="font-semibold">Privacy &amp; Safety Notice</p>
              <p className="mt-0.5">Private student AI chats are NOT exposed to parents or unrelated students. Unverified answers can be reported for faculty review.</p>
            </div>
          </div>
        </Card>
      </div>
    </div>
  );
};
