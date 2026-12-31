import React from 'react';
import { QuizQuestionData } from '../../types/treasureHunt';
import { Badge } from '../ui/Primitives';

interface QuizQuestionProps {
  question: QuizQuestionData;
  questionNumber: number;
  totalQuestions: number;
  selectedOption: number | undefined;
  accentHex: string;
  onSelect: (index: number) => void;
}

const OPTION_LETTERS = ['A', 'B', 'C', 'D'];

export const QuizQuestion: React.FC<QuizQuestionProps> = ({
  question,
  questionNumber,
  totalQuestions,
  selectedOption,
  accentHex,
  onSelect,
}) => {
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-bold uppercase tracking-wider text-purple-700 tabular-nums">
          Question {questionNumber} of {totalQuestions}
        </span>
        <Badge tone="violet">{question.topicTag}</Badge>
      </div>

      <h2 className="text-base sm:text-lg font-bold text-slate-900 leading-snug">
        {question.question}
      </h2>

      <div className="grid gap-2.5 pt-1" role="radiogroup" aria-label={`Options for question ${questionNumber}`}>
        {question.options.map((opt, idx) => {
          const isSelected = selectedOption === idx;
          return (
            <button
              key={idx}
              type="button"
              role="radio"
              aria-checked={isSelected}
              onClick={() => onSelect(idx)}
              className={`w-full flex items-center gap-3 p-3.5 rounded-xl border-2 text-left transition-all duration-200 text-sm ${
                isSelected
                  ? 'bg-purple-50 border-purple-600 text-slate-950 font-semibold shadow-sm qg-option-pop'
                  : 'bg-white border-slate-200 hover:bg-slate-50 hover:border-purple-300 text-slate-800'
              }`}
              style={isSelected ? { borderColor: accentHex } : undefined}
            >
              <span
                className={`h-8 w-8 rounded-lg text-xs font-bold flex items-center justify-center shrink-0 border transition-colors ${
                  isSelected
                    ? 'text-white border-transparent'
                    : 'bg-slate-100 text-slate-600 border-slate-200'
                }`}
                style={isSelected ? { backgroundColor: accentHex } : undefined}
              >
                {OPTION_LETTERS[idx]}
              </span>
              <span className="leading-snug">{opt}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
};
