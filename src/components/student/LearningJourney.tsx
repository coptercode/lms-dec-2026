import React, { useState } from 'react';
import { Check, Lock, Play } from 'lucide-react';
import { useLMS } from '../../context/LMSContext';

/** Chapter-by-chapter path for one subject. Reads lock status only; it never changes progression. */
export const LearningJourney: React.FC = () => {
  const { subjects, navigate, language } = useLMS();
  const [picked, setPicked] = useState('');
  const subject = subjects.find((s) => s.id === picked) ?? subjects[0];
  if (!subject) return null;
  const ta = language === 'ta';

  return (
    <section aria-labelledby="journey-title" className="bg-white border border-[#E2DADA] rounded-2xl p-4 sm:p-5 min-w-0">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="journey-title" className="text-base font-bold text-[#14213D]">Your learning path</h2>
        <select
          aria-label="Subject"
          value={subject.id}
          onChange={(e) => setPicked(e.target.value)}
          className="max-w-full rounded-lg border border-[#E2DADA] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#14213D]"
        >
          {subjects.map((s) => <option key={s.id} value={s.id}>{ta ? s.nameTa : s.name}</option>)}
        </select>
      </div>
      <p className="mt-1 text-xs text-[#64748B]">Score above 70% on a chapter assessment to unlock the next one.</p>

      <ol className="mt-4 flex flex-col sm:flex-row sm:overflow-x-auto sm:pb-1">
        {subject.chapters.map((c, i) => {
          const locked = c.status === 'locked';
          const passed = c.assessmentScore !== null && c.assessmentScore > c.threshold;
          const Icon = locked ? Lock : passed ? Check : Play;
          const state = locked ? 'Locked' : passed ? 'Passed' : 'Open';
          return (
            <li key={c.id} className="relative flex-1 sm:min-w-[132px] pb-3 sm:pb-0">
              {i < subject.chapters.length - 1 && (
                <span aria-hidden className={`absolute left-[17px] top-9 bottom-0 w-0.5 sm:left-1/2 sm:top-[17px] sm:bottom-auto sm:h-0.5 sm:w-full ${passed ? 'bg-[#16A34A]' : 'bg-[#E2DADA]'}`} />
              )}
              <button
                onClick={() => navigate('subjects', { subjectId: subject.id })}
                className="relative w-full flex items-center gap-3 text-left sm:flex-col sm:text-center sm:gap-2 sm:px-2 rounded-lg"
              >
                <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-full border-2 ${passed ? 'bg-[#16A34A] border-[#16A34A] text-white' : locked ? 'bg-white border-[#E2DADA] text-[#64748B]' : 'bg-[#FF6B5B] border-[#FF6B5B] text-[#14213D] ring-4 ring-[#FF6B5B]/20'}`}>
                  <Icon className="h-4 w-4" />
                </span>
                <span className="min-w-0">
                  <span className="block text-xs font-semibold text-[#14213D]">{ta ? c.titleTa : c.title}</span>
                  <span className="block text-[11px] text-[#64748B]">
                    {state}{c.assessmentScore !== null && `, scored ${c.assessmentScore}%`}
                  </span>
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </section>
  );
};
