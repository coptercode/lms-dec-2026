import React, { useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  Clock,
  Lock,
  PlayCircle,
  Unlock,
  X,
} from 'lucide-react';
import type { ChapterLesson, SubjectCourse, TeacherProfile } from '@lms/shared';
import { ACCENT_STYLES } from '../data/seedData';
import { ComputerScienceArt, FlatAvatar, StudioArtSvg, TutorMascotIcon } from './Illustrations';

interface SubjectWorkspaceProps {
  subject: SubjectCourse;
  teacher: TeacherProfile | undefined;
  onBack: () => void;
  onCompleteChapter: (subjectId: string, chapterId: string) => void;
  onAskTutor: (subject: SubjectCourse, chapter: ChapterLesson) => void;
  onMessageTeacher: (teacher: TeacherProfile) => void;
}

const CHAPTER_STATUS_META = {
  completed: {
    label: 'Completed',
    icon: CheckCircle2,
    textClass: 'text-[#1F6A61]',
    cardClass: 'bg-white border-[#55B3A7]/30 hover:border-[#55B3A7]',
    surfaceClass: 'bg-[#EBF6F4]',
  },
  'in-progress': {
    label: 'In Progress',
    icon: PlayCircle,
    textClass: 'text-[#B83428]',
    cardClass: 'bg-white border-[#FF7163]/40 hover:border-[#FF7163]',
    surfaceClass: 'bg-[#FFF1EF]',
  },
  unlocked: {
    label: 'Unlocked',
    icon: Unlock,
    textClass: 'text-[#7D5D00]',
    cardClass: 'bg-white border-[#F5BD08]/45 hover:border-[#E5AE00]',
    surfaceClass: 'bg-[#FFF8E1]',
  },
  locked: {
    label: 'Locked',
    icon: Lock,
    textClass: 'text-[#6E6B80]',
    cardClass: 'bg-[#F4F5F7] border-[#19162F]/[0.05] opacity-85',
    surfaceClass: 'bg-[#E9ECEF]',
  },
};

export const SubjectArtwork: React.FC<{ subject: SubjectCourse; className?: string }> = ({
  subject,
  className = 'w-full h-full object-cover',
}) => {
  if (subject.illustrationType === 'image' && subject.imageSrc) {
    return (
      <img
        src={subject.imageSrc}
        alt={`${subject.title} flat vector illustration`}
        referrerPolicy="no-referrer"
        className={className}
      />
    );
  }
  if (subject.svgKey === 'cs') {
    return <ComputerScienceArt className={className} />;
  }
  return <StudioArtSvg className={className} />;
};

export const SubjectWorkspace: React.FC<SubjectWorkspaceProps> = ({
  subject,
  teacher,
  onBack,
  onCompleteChapter,
  onAskTutor,
  onMessageTeacher,
}) => {
  const [activeChapterId, setActiveChapterId] = useState<string | null>(null);
  const accent = ACCENT_STYLES[subject.accent];

  const completedCount = subject.chapters.filter((c) => c.status === 'completed').length;
  const progressPct = Math.round((completedCount / Math.max(subject.chapters.length, 1)) * 100);
  const activeChapter = subject.chapters.find((c) => c.id === activeChapterId) || null;

  return (
    <div className="space-y-6">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-2 text-[14px] font-medium text-[#5A5770] hover:text-[#19162F] cursor-pointer"
      >
        <ArrowLeft className="w-4 h-4" />
        Back to My Subjects
      </button>

      {/* Subject Hero Header */}
      <section
        className="rounded-3xl p-6 sm:p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-6 border"
        style={{ backgroundColor: accent.softBg, borderColor: accent.border }}
      >
        <div className="flex-1 min-w-0 space-y-4">
          <div className="flex flex-wrap items-center gap-2 text-[13px] text-[#5A5770]">
            <span className="font-semibold" style={{ color: accent.text }}>
              {subject.shortTitle}
            </span>
            <span aria-hidden="true">·</span>
            <span>{subject.code}</span>
            <span aria-hidden="true">·</span>
            <span>{subject.gradeLevel}</span>
          </div>

          <h1 className="text-2xl sm:text-3xl font-bold text-[#19162F] tracking-tight text-balance">
            {subject.title}
          </h1>

          <p className="text-[15px] text-[#45425A] max-w-2xl leading-relaxed">
            {subject.description}
          </p>

          <div className="max-w-md pt-1">
            <div className="flex items-center justify-between text-[13px] mb-1.5">
              <span className="font-medium text-[#19162F]">Course progress</span>
              <span className="font-semibold tabular-nums" style={{ color: accent.text }}>
                {completedCount} of {subject.chapters.length} chapters ({progressPct}%)
              </span>
            </div>
            <div className="h-2.5 w-full rounded-full bg-white/85 overflow-hidden">
              <div
                className="h-full rounded-full transition-all duration-300"
                style={{ width: `${progressPct}%`, backgroundColor: accent.bar }}
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => {
                const target =
                  subject.chapters.find((c) => c.status === 'in-progress') ||
                  subject.chapters.find((c) => c.status !== 'locked') ||
                  subject.chapters[0];
                setActiveChapterId(target.id);
              }}
              className="px-5 py-2.5 rounded-2xl bg-[#19162F] text-white text-[14px] font-medium hover:bg-[#2A2648] transition-colors cursor-pointer"
            >
              Continue Chapter
            </button>
            <button
              type="button"
              onClick={() => {
                const target =
                  subject.chapters.find((c) => c.status === 'in-progress') || subject.chapters[0];
                onAskTutor(subject, target);
              }}
              className="px-4 py-2.5 rounded-2xl bg-white text-[#1F6A61] text-[14px] font-medium border border-[#55B3A7]/35 hover:bg-[#EBF6F4] inline-flex items-center gap-2 transition-colors cursor-pointer"
            >
              <TutorMascotIcon className="w-5 h-5" />
              Ask Tutor
            </button>
          </div>
        </div>

        <div className="w-full lg:w-80 h-52 rounded-2xl overflow-hidden shrink-0 border border-white/80 shadow-sm">
          <SubjectArtwork subject={subject} className="w-full h-full object-cover" />
        </div>
      </section>

      {/* Chapters Grid + Instructor Sidebar */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <div className="xl:col-span-2 space-y-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-[20px] font-semibold text-[#19162F]">Chapter Roadmap</h2>
            <p className="text-[13px] text-[#5A5770]">
              Finish an active chapter to unlock what comes next
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {subject.chapters.map((ch) => {
              const meta = CHAPTER_STATUS_META[ch.status];
              const StatusIcon = meta.icon;
              const isLocked = ch.status === 'locked';

              return (
                <button
                  key={ch.id}
                  type="button"
                  disabled={isLocked}
                  onClick={() => setActiveChapterId(ch.id)}
                  className={`text-left rounded-[20px] p-5 border transition-all duration-150 flex flex-col gap-3 shadow-[0_4px_18px_-4px_rgba(25,22,47,0.04)] ${
                    meta.cardClass
                  } ${isLocked ? 'cursor-not-allowed' : 'cursor-pointer hover:-translate-y-0.5'}`}
                >
                  <div className="flex items-center justify-between gap-2 w-full">
                    <span
                      className={`w-9 h-9 rounded-xl flex items-center justify-center text-[14px] font-bold tabular-nums ${meta.surfaceClass} ${meta.textClass}`}
                    >
                      {String(ch.number).padStart(2, '0')}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1.5 text-[12px] font-semibold ${meta.textClass}`}
                    >
                      <StatusIcon className="w-4 h-4" />
                      {meta.label}
                    </span>
                  </div>

                  <div>
                    <h3 className="text-[16px] font-semibold text-[#19162F] leading-snug">
                      {ch.title}
                    </h3>
                    <p className="text-[13px] text-[#5A5770] mt-1.5 line-clamp-2 leading-relaxed">
                      {ch.summary}
                    </p>
                  </div>

                  <div className="mt-auto pt-2 flex items-center justify-between text-[12px] text-[#5A5770] border-t border-[#19162F]/[0.05] w-full">
                    <span className="inline-flex items-center gap-1.5 tabular-nums">
                      <Clock className="w-3.5 h-3.5" />
                      {ch.durationMinutes} min
                    </span>
                    <span>{ch.pageRange}</span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Teacher Card */}
        {teacher && (
          <aside className="space-y-4">
            <h2 className="text-[20px] font-semibold text-[#19162F]">Course Teacher</h2>
            <div className="lms-card p-6 space-y-4">
              <div className="flex items-center gap-4">
                <FlatAvatar avatarKey={teacher.avatarKey} size="lg" />
                <div className="min-w-0">
                  <h3 className="text-[16px] font-semibold text-[#19162F]">{teacher.name}</h3>
                  <p className="text-[13px] text-[#5A5770]">{teacher.roleTitle}</p>
                </div>
              </div>

              <p className="text-[13px] text-[#5A5770] leading-relaxed">{teacher.bio}</p>

              <div className="space-y-2 text-[13px] pt-2 border-t border-[#19162F]/[0.06]">
                <div className="flex justify-between gap-2">
                  <span className="text-[#5A5770]">Next class</span>
                  <span className="font-medium text-[#19162F]">{subject.nextClass}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-[#5A5770]">Classroom</span>
                  <span className="font-medium text-[#19162F]">{teacher.room}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-[#5A5770]">Office hours</span>
                  <span className="font-medium text-[#19162F] text-right">{teacher.officeHours}</span>
                </div>
              </div>

              <button
                type="button"
                onClick={() => onMessageTeacher(teacher)}
                className="w-full py-2.5 px-4 rounded-2xl bg-[#EBF6F4] text-[#1F6A61] text-[14px] font-semibold hover:bg-[#55B3A7] hover:text-white transition-colors cursor-pointer"
              >
                Message {teacher.name.split(' ')[1]}
              </button>
            </div>
          </aside>
        )}
      </div>

      {/* Chapter Lesson Reader Modal */}
      {activeChapter && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#19162F]/40 backdrop-blur-[2px]">
          <div
            className="bg-white rounded-3xl w-full max-w-2xl max-h-[88vh] flex flex-col shadow-2xl overflow-hidden"
            role="dialog"
            aria-modal="true"
            aria-labelledby="lesson-reader-title"
          >
            <div className="px-6 py-5 border-b border-[#19162F]/[0.07] flex items-start justify-between gap-4">
              <div>
                <p className="text-[12px] font-medium text-[#257369]">
                  {subject.shortTitle} · Chapter {activeChapter.number} · {activeChapter.readingTime}
                </p>
                <h2
                  id="lesson-reader-title"
                  className="text-[20px] font-bold text-[#19162F] mt-1 leading-snug"
                >
                  {activeChapter.title}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setActiveChapterId(null)}
                className="w-9 h-9 rounded-xl bg-[#F8F9FA] flex items-center justify-center text-[#5A5770] hover:text-[#19162F] cursor-pointer shrink-0"
                aria-label="Close chapter reader"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto lms-scrollbar space-y-6 flex-1">
              <p className="text-[15px] text-[#35324A] leading-relaxed">{activeChapter.summary}</p>

              <div className="space-y-4">
                {activeChapter.sections.map((sec) => (
                  <div key={sec.heading} className="space-y-1.5">
                    <h3 className="text-[16px] font-semibold text-[#19162F]">{sec.heading}</h3>
                    <p className="text-[14px] text-[#4C4961] leading-relaxed">{sec.body}</p>
                  </div>
                ))}
              </div>

              <div className="pt-4 border-t border-[#19162F]/[0.06] space-y-2">
                <h4 className="text-[13px] font-semibold text-[#19162F]">Key Concepts</h4>
                <p className="text-[13px] text-[#5A5770]">
                  {activeChapter.keyConcepts.join(' · ')}
                </p>
              </div>

              <div className="rounded-2xl bg-[#F8F9FA] p-4 flex items-center gap-3 text-[13px] text-[#5A5770]">
                <BookOpen className="w-4 h-4 text-[#257369] shrink-0" />
                <span>
                  Reference: <strong className="text-[#19162F] font-medium">{activeChapter.sourceBook}</strong> ({activeChapter.pageRange})
                </span>
              </div>
            </div>

            <div className="px-6 py-4 bg-[#F8F9FA] border-t border-[#19162F]/[0.06] flex flex-wrap items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => {
                  onAskTutor(subject, activeChapter);
                  setActiveChapterId(null);
                }}
                className="px-4 py-2.5 rounded-2xl bg-white border border-[#55B3A7]/40 text-[#1F6A61] text-[14px] font-medium inline-flex items-center gap-2 hover:bg-[#EBF6F4] cursor-pointer"
              >
                <TutorMascotIcon className="w-5 h-5" />
                Ask AI Tutor about this
              </button>

              {activeChapter.status === 'completed' ? (
                <span className="inline-flex items-center gap-2 text-[14px] font-semibold text-[#1F6A61]">
                  <CheckCircle2 className="w-5 h-5" />
                  Chapter Completed
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    onCompleteChapter(subject.id, activeChapter.id);
                    setActiveChapterId(null);
                  }}
                  className="px-5 py-2.5 rounded-2xl bg-[#55B3A7] text-white text-[14px] font-semibold hover:bg-[#257369] transition-colors cursor-pointer"
                >
                  Mark Chapter Complete
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
