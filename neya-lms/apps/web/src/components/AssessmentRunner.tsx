import React, { useState } from 'react';
import { CheckCircle2, X, XCircle } from 'lucide-react';
import type { AssessmentItem } from '@lms/shared';

interface AssessmentRunnerProps {
  assessment: AssessmentItem;
  subjectTitle: string;
  onClose: () => void;
  onComplete: (assessmentId: string, scorePct: number) => void;
}

export const AssessmentRunner: React.FC<AssessmentRunnerProps> = ({
  assessment,
  subjectTitle,
  onClose,
  onComplete,
}) => {
  const [selectedAnswers, setSelectedAnswers] = useState<Record<string, number>>({});
  const [submitted, setSubmitted] = useState(false);

  const totalQ = assessment.questions.length;
  const answeredCount = Object.keys(selectedAnswers).length;

  const correctCount = assessment.questions.reduce(
    (acc, q) => acc + (selectedAnswers[q.id] === q.correctIndex ? 1 : 0),
    0
  );
  const scorePct = totalQ > 0 ? Math.round((correctCount / totalQ) * 100) : 100;

  const handleSubmit = () => {
    setSubmitted(true);
    onComplete(assessment.id, scorePct);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#19162F]/45 backdrop-blur-[2px]">
      <div
        className="bg-white rounded-3xl w-full max-w-2xl max-h-[88vh] flex flex-col shadow-2xl overflow-hidden"
        role="dialog"
        aria-modal="true"
        aria-labelledby="assessment-runner-title"
      >
        <div className="px-6 py-5 bg-[#EBF6F4] border-b border-[#55B3A7]/25 flex items-start justify-between gap-4">
          <div>
            <p className="text-[12px] font-medium text-[#1F6A61]">
              {subjectTitle} · {assessment.format} · {assessment.durationMinutes} min
            </p>
            <h2 id="assessment-runner-title" className="text-[20px] font-bold text-[#19162F] mt-1">
              {assessment.title}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-xl bg-white flex items-center justify-center text-[#5A5770] hover:text-[#19162F] cursor-pointer shrink-0"
            aria-label="Close assessment"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto lms-scrollbar space-y-6 flex-1">
          {submitted && (
            <div className="rounded-2xl bg-[#FFF8E1] p-5 flex items-center justify-between gap-4 border border-[#F5BD08]/40">
              <div>
                <p className="text-[13px] font-medium text-[#7D5D00]">Assessment Complete</p>
                <p className="text-[22px] font-bold text-[#19162F] tabular-nums mt-0.5">
                  {correctCount} of {totalQ} correct ({scorePct}%)
                </p>
              </div>
              <CheckCircle2 className="w-10 h-10 text-[#257369] shrink-0" />
            </div>
          )}

          {assessment.questions.map((q, idx) => {
            const chosen = selectedAnswers[q.id];
            return (
              <div key={q.id} className="space-y-3">
                <p className="text-[15px] font-semibold text-[#19162F] leading-snug">
                  {idx + 1}. {q.prompt}
                </p>
                <div className="grid grid-cols-1 gap-2">
                  {q.options.map((opt, optIdx) => {
                    const isSelected = chosen === optIdx;
                    const isCorrect = optIdx === q.correctIndex;
                    let cls =
                      'bg-[#F8F9FA] border-[#19162F]/[0.06] text-[#19162F] hover:border-[#55B3A7]';

                    if (submitted) {
                      if (isCorrect) {
                        cls = 'bg-[#EBF6F4] border-[#55B3A7] text-[#19162F]';
                      } else if (isSelected && !isCorrect) {
                        cls = 'bg-[#FFF1EF] border-[#FF7163] text-[#B83428]';
                      }
                    } else if (isSelected) {
                      cls = 'bg-[#EBF6F4] border-[#257369] text-[#1F6A61] font-medium';
                    }

                    return (
                      <button
                        key={opt}
                        type="button"
                        disabled={submitted}
                        onClick={() =>
                          setSelectedAnswers((prev) => ({ ...prev, [q.id]: optIdx }))
                        }
                        className={`w-full px-4 py-3 rounded-2xl border text-left text-[14px] flex items-center justify-between gap-3 transition-colors ${cls} ${
                          submitted ? 'cursor-default' : 'cursor-pointer'
                        }`}
                      >
                        <span>{opt}</span>
                        {submitted && isCorrect && <CheckCircle2 className="w-4 h-4 text-[#257369] shrink-0" />}
                        {submitted && isSelected && !isCorrect && (
                          <XCircle className="w-4 h-4 text-[#C43B2E] shrink-0" />
                        )}
                      </button>
                    );
                  })}
                </div>
                {submitted && (
                  <p className="text-[13px] text-[#5A5770] pl-1">{q.explanation}</p>
                )}
              </div>
            );
          })}
        </div>

        <div className="px-6 py-4 bg-[#F8F9FA] border-t border-[#19162F]/[0.06] flex items-center justify-between gap-3">
          <span className="text-[13px] text-[#5A5770] tabular-nums">
            {answeredCount} of {totalQ} answered
          </span>

          {submitted ? (
            <button
              type="button"
              onClick={onClose}
              className="px-5 py-2.5 rounded-2xl bg-[#19162F] text-white text-[14px] font-semibold hover:bg-[#2A2648] cursor-pointer"
            >
              Done
            </button>
          ) : (
            <button
              type="button"
              disabled={answeredCount < totalQ}
              onClick={handleSubmit}
              className="px-5 py-2.5 rounded-2xl bg-[#55B3A7] text-white text-[14px] font-semibold hover:bg-[#257369] disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer transition-colors"
            >
              Submit Assessment
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
