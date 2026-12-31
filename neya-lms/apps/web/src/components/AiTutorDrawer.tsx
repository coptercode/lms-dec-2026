import React, { useEffect, useRef, useState } from 'react';
import { BookOpen, RotateCcw, Send, X } from 'lucide-react';
import type { ChapterLesson, SubjectCourse, TutorMessage } from '@lms/shared';
import { TutorMascotIcon } from './Illustrations';

interface AiTutorDrawerProps {
  isOpen: boolean;
  onToggle: (open: boolean) => void;
  subjects: SubjectCourse[];
  activeSubject: SubjectCourse;
  activeChapter: ChapterLesson;
  onContextChange: (subjectId: string, chapterId: string) => void;
}

export const AiTutorDrawer: React.FC<AiTutorDrawerProps> = ({
  isOpen,
  onToggle,
  subjects,
  activeSubject,
  activeChapter,
  onContextChange,
}) => {
  const [messages, setMessages] = useState<TutorMessage[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, loading, isOpen]);

  const sendQuestion = async (questionText: string) => {
    const trimmed = questionText.trim();
    if (!trimmed || loading) return;

    const studentMsg: TutorMessage = {
      id: `s-${Date.now()}`,
      role: 'student',
      text: trimmed,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };

    const nextHistory = [...messages, studentMsg];
    setMessages(nextHistory);
    setInput('');
    setLoading(true);

    try {
      const response = await fetch('/api/tutor', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: trimmed,
          topicContext: {
            subject: activeSubject.title,
            chapterTitle: activeChapter.title,
            chapterSummary: activeChapter.summary,
            keyConcepts: activeChapter.keyConcepts,
            gradeLevel: activeSubject.gradeLevel,
          },
          history: nextHistory
            .filter((m) => !m.error)
            .slice(-8)
            .map((m) => ({ role: m.role, text: m.text })),
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data?.error || 'Could not reach the AI Personal Tutor right now.');
      }

      const tutorMsg: TutorMessage = {
        id: `t-${Date.now()}`,
        role: 'tutor',
        text: data.reply,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        citations: Array.isArray(data.citations) ? data.citations : [],
        followUpQuestions: Array.isArray(data.followUpQuestions) ? data.followUpQuestions : [],
      };
      setMessages((prev) => [...prev, tutorMsg]);
    } catch (err: unknown) {
      const errorText =
        err instanceof Error
          ? err.message
          : 'Unable to reach the AI Tutor. Please try again in a moment.';
      setMessages((prev) => [
        ...prev,
        {
          id: `e-${Date.now()}`,
          role: 'tutor',
          text: errorText,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          error: true,
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      {/* Conversational AI Tutor Panel */}
      {isOpen && (
        <section
          aria-label="AI Personal Tutor"
          className="fixed bottom-24 right-4 sm:right-6 z-50 w-[calc(100vw-2rem)] sm:w-[410px] h-[600px] max-h-[calc(100vh-120px)] bg-white rounded-[24px] border border-[#19162F]/[0.08] shadow-[0_24px_60px_-16px_rgba(25,22,47,0.22)] flex flex-col overflow-hidden"
        >
          {/* Header */}
          <div className="px-5 py-4 bg-[#55B3A7] text-white flex items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-2xl bg-white p-0.5 shrink-0 flex items-center justify-center">
                <TutorMascotIcon className="w-9 h-9" />
              </div>
              <div className="min-w-0">
                <h2 className="text-[15px] font-bold leading-tight truncate">
                  Pip · AI Personal Tutor
                </h2>
                <p className="text-[12px] text-white/90 truncate">
                  {activeSubject.shortTitle} study companion
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              {messages.length > 0 && (
                <button
                  type="button"
                  onClick={() => setMessages([])}
                  className="w-8 h-8 rounded-xl flex items-center justify-center hover:bg-white/15 cursor-pointer"
                  aria-label="Clear conversation"
                  title="Clear conversation"
                >
                  <RotateCcw className="w-4 h-4" />
                </button>
              )}
              <button
                type="button"
                onClick={() => onToggle(false)}
                className="w-8 h-8 rounded-xl flex items-center justify-center hover:bg-white/15 cursor-pointer"
                aria-label="Close AI Tutor"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          {/* Topic Context Selector */}
          <div className="px-4 py-3 bg-[#EBF6F4] border-b border-[#55B3A7]/20 flex flex-col gap-2 shrink-0">
            <div className="flex items-center justify-between gap-2 text-[11px] font-semibold text-[#1F6A61]">
              <span>Active topic context</span>
              <span>{activeChapter.pageRange}</span>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <select
                aria-label="Select subject context"
                value={activeSubject.id}
                onChange={(e) => {
                  const nextSubj = subjects.find((s) => s.id === e.target.value);
                  if (nextSubj) {
                    const nextCh =
                      nextSubj.chapters.find((c) => c.status === 'in-progress') ||
                      nextSubj.chapters[0];
                    onContextChange(nextSubj.id, nextCh.id);
                  }
                }}
                className="h-8 px-2.5 rounded-xl bg-white border border-[#55B3A7]/25 text-[12px] font-medium text-[#19162F] focus:outline-none focus:border-[#257369]"
              >
                {subjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.shortTitle}
                  </option>
                ))}
              </select>
              <select
                aria-label="Select chapter context"
                value={activeChapter.id}
                onChange={(e) => onContextChange(activeSubject.id, e.target.value)}
                className="h-8 px-2.5 rounded-xl bg-white border border-[#55B3A7]/25 text-[12px] font-medium text-[#19162F] focus:outline-none focus:border-[#257369]"
              >
                {activeSubject.chapters.map((c) => (
                  <option key={c.id} value={c.id}>
                    Ch. {c.number}: {c.title}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Messages Stream */}
          <div className="flex-1 overflow-y-auto lms-scrollbar p-4 space-y-4">
            {messages.length === 0 ? (
              <div className="space-y-4 pt-2">
                <div className="rounded-2xl bg-[#F8F9FA] p-4 space-y-1.5">
                  <p className="text-[14px] font-semibold text-[#19162F]">
                    Hi Maya! What would you like to explore?
                  </p>
                  <p className="text-[13px] text-[#5A5770] leading-relaxed">
                    Ask me to explain a concept, walk through an example, or quiz you on{' '}
                    <span className="font-medium text-[#19162F]">{activeChapter.title}</span>.
                  </p>
                </div>

                <div className="space-y-2">
                  <p className="text-[12px] font-medium text-[#5A5770] px-1">
                    Suggested questions
                  </p>
                  {activeChapter.suggestedPrompts.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => sendQuestion(prompt)}
                      className="w-full text-left px-3.5 py-2.5 rounded-2xl border border-[#19162F]/[0.08] bg-white hover:border-[#55B3A7] hover:bg-[#EBF6F4]/60 text-[13px] text-[#19162F] transition-colors cursor-pointer"
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((msg) => (
                <div
                  key={msg.id}
                  className={`flex flex-col ${
                    msg.role === 'student' ? 'items-end' : 'items-start'
                  }`}
                >
                  <div
                    className={`max-w-[88%] px-4 py-3 rounded-2xl text-[13.5px] leading-relaxed whitespace-pre-line ${
                      msg.role === 'student'
                        ? 'bg-[#55B3A7] text-white rounded-br-sm'
                        : msg.error
                          ? 'bg-[#FFF1EF] text-[#B83428] border border-[#FF7163]/35 rounded-bl-sm'
                          : 'bg-[#F4F6F8] text-[#19162F] rounded-bl-sm'
                    }`}
                  >
                    {msg.text}
                  </div>

                  {/* Source Citations */}
                  {msg.citations && msg.citations.length > 0 && (
                    <div className="mt-2 space-y-1 max-w-[88%]">
                      {msg.citations.map((cit, i) => (
                        <div
                          key={`${cit.title}-${i}`}
                          className="flex items-start gap-1.5 text-[11px] text-[#5A5770] px-1"
                        >
                          <BookOpen className="w-3.5 h-3.5 text-[#257369] shrink-0 mt-0.5" />
                          <span>
                            <strong className="font-medium text-[#19162F]">{cit.title}</strong> ·{' '}
                            {cit.section} ({cit.pageRange})
                          </span>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Follow-up suggestions */}
                  {msg.followUpQuestions && msg.followUpQuestions.length > 0 && (
                    <div className="mt-2.5 flex flex-wrap gap-1.5 max-w-[92%]">
                      {msg.followUpQuestions.map((fq) => (
                        <button
                          key={fq}
                          type="button"
                          onClick={() => sendQuestion(fq)}
                          className="text-left px-3 py-1.5 rounded-xl bg-white border border-[#55B3A7]/35 text-[11.5px] font-medium text-[#1F6A61] hover:bg-[#EBF6F4] cursor-pointer transition-colors"
                        >
                          {fq}
                        </button>
                      ))}
                    </div>
                  )}

                  <span className="text-[10.5px] text-[#78758A] mt-1 px-1">{msg.timestamp}</span>
                </div>
              ))
            )}

            {loading && (
              <div className="flex items-start">
                <div className="px-4 py-3 rounded-2xl rounded-bl-sm bg-[#F4F6F8] text-[13px] text-[#5A5770] flex items-center gap-2">
                  <span>Thinking through your question</span>
                  <span className="inline-flex gap-1" aria-hidden="true">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#55B3A7] animate-bounce" />
                    <span className="w-1.5 h-1.5 rounded-full bg-[#55B3A7] animate-bounce [animation-delay:120ms]" />
                    <span className="w-1.5 h-1.5 rounded-full bg-[#55B3A7] animate-bounce [animation-delay:240ms]" />
                  </span>
                </div>
              </div>
            )}

            <div ref={bottomRef} />
          </div>

          {/* Input */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              sendQuestion(input);
            }}
            className="p-3.5 border-t border-[#19162F]/[0.07] bg-white flex items-center gap-2 shrink-0"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              disabled={loading}
              placeholder={`Ask about ${activeSubject.shortTitle}...`}
              aria-label="Ask AI Personal Tutor a question"
              className="flex-1 h-11 px-4 rounded-2xl bg-[#F8F9FA] border border-[#19162F]/[0.08] text-[13.5px] text-[#19162F] placeholder:text-[#78758A] focus:outline-none focus:border-[#55B3A7]"
            />
            <button
              type="submit"
              disabled={!input.trim() || loading}
              className="w-11 h-11 rounded-2xl bg-[#55B3A7] text-white flex items-center justify-center hover:bg-[#257369] disabled:opacity-45 disabled:cursor-not-allowed transition-colors cursor-pointer shrink-0"
              aria-label="Send question"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        </section>
      )}

      {/* Floating Bottom-Right Teal AI Tutor Button */}
      <button
        type="button"
        onClick={() => onToggle(!isOpen)}
        aria-expanded={isOpen}
        aria-label={isOpen ? 'Close AI Personal Tutor' : 'Open AI Personal Tutor'}
        className="fixed bottom-5 right-5 sm:bottom-6 sm:right-6 z-50 h-14 pl-2 pr-5 rounded-full bg-[#55B3A7] text-white shadow-[0_12px_30px_-6px_rgba(37,115,105,0.5),0_4px_12px_rgba(25,22,47,0.1)] hover:bg-[#257369] hover:-translate-y-0.5 transition-all flex items-center gap-2.5 cursor-pointer"
      >
        <span className="w-10 h-10 rounded-full bg-white flex items-center justify-center shrink-0">
          {isOpen ? (
            <X className="w-5 h-5 text-[#1F6A61]" />
          ) : (
            <TutorMascotIcon className="w-9 h-9" />
          )}
        </span>
        <span className="text-[14px] font-semibold whitespace-nowrap">
          {isOpen ? 'Close Tutor' : 'AI Tutor'}
        </span>
      </button>
    </>
  );
};
