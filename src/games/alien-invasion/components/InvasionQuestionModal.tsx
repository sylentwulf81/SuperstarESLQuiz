import React, { useEffect, useMemo, useState } from 'react';
import { motion } from 'motion/react';
import { Eye, EyeOff, X } from 'lucide-react';
import { GameQuestion } from '@/shared/types';
import { MarkedPrompt } from '@/shared/components/MarkedPrompt';
import { InvasionTeam } from '../data/factions';
import { sounds } from '@/shared/utils/sound';
import { FactionAvatar } from './FactionAvatar';
import { useBodyScrollLock } from '@/shared/hooks/useBodyScrollLock';
import { scrambleWord } from '../data/invasionQuestions';
import { US_STATE_PATHS } from '../data/usStatePaths';

interface InvasionQuestionModalProps {
  stateId: string;
  question: GameQuestion;
  lessonGoal?: string;
  teams: InvasionTeam[];
  ownerTeamId: string | null;
  onCapture: (teamId: string) => void;
  onClose: () => void;
}

const CHOICE_LABELS = ['A', 'B', 'C', 'D'];

const TEAM_GRID_COLS: Record<number, string> = {
  2: 'grid-cols-2',
  3: 'grid-cols-2 sm:grid-cols-3',
  4: 'grid-cols-2 sm:grid-cols-4',
  5: 'grid-cols-2 sm:grid-cols-5',
};

export const InvasionQuestionModal = React.memo(function InvasionQuestionModal({
  stateId,
  question,
  lessonGoal,
  teams,
  ownerTeamId,
  onCapture,
  onClose,
}: InvasionQuestionModalProps) {
  useBodyScrollLock();
  const [showAnswer, setShowAnswer] = useState(false);

  const stateName = useMemo(
    () => US_STATE_PATHS.find(s => s.id === stateId)?.name ?? stateId,
    [stateId]
  );

  const owner = useMemo(
    () => teams.find(t => t.id === ownerTeamId) ?? null,
    [teams, ownerTeamId]
  );

  const letters = useMemo(() => {
    if (question.type !== 'unscramble') return [];
    if (question.targetWord) return scrambleWord(question.targetWord);
    return question.scrambledLetters ?? [];
  }, [question]);

  const answerText = useMemo(() => {
    if (question.type === 'multiple_choice') {
      return question.options[question.correctIndex] ?? '';
    }
    if (question.type === 'true_false') {
      return question.isTrue ? 'TRUE' : 'FALSE';
    }
    if (question.type === 'unscramble') {
      return question.targetWord;
    }
    if (question.type === 'open_trivia') {
      return question.answer;
    }
    return '';
  }, [question]);

  const imageUrl = question.imageUrl || question.image;
  const teamGridClass = TEAM_GRID_COLS[teams.length] ?? 'grid-cols-2 sm:grid-cols-5';

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center p-3 bg-slate-950/80">
      <motion.div
        initial={{ scale: 0.94, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        className="relative w-full max-w-4xl max-h-[92dvh] overflow-y-auto bg-slate-900 rounded-3xl border border-fuchsia-400/30 shadow-2xl"
      >
        <div className="sticky top-0 z-10 bg-slate-900/95 border-b border-white/10 px-4 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0 flex-wrap">
            <p className="font-mario text-xl sm:text-2xl text-yellow-300 truncate">{stateName}</p>
            {owner && (
              <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-fuchsia-950/80 border border-fuchsia-400/40 text-xs font-black uppercase text-fuchsia-200">
                <FactionAvatar factionId={owner.factionId} size="xs" customUrl={owner.customImageUrl} />
                <span>STEAL</span>
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={() => {
              sounds.playClick();
              onClose();
            }}
            className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white cursor-pointer"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-4 sm:p-6 space-y-5">
          {lessonGoal && lessonGoal.trim() && (
            <div className="flex justify-center">
              <span className="inline-flex items-center px-3 py-1 rounded-full bg-indigo-950/80 border border-indigo-400/40 text-indigo-100 text-xs sm:text-sm font-bold">
                {lessonGoal.trim()}
              </span>
            </div>
          )}

          {imageUrl && (
            <div className="flex justify-center">
              <img
                src={imageUrl}
                alt={question.imageAlt || question.title}
                className="max-h-56 sm:max-h-64 w-auto rounded-2xl border border-white/15 object-contain bg-black/30"
              />
            </div>
          )}

          <p className="font-mario text-2xl sm:text-4xl text-white leading-tight text-center">
            <MarkedPrompt text={question.title} />
          </p>

          {question.type === 'multiple_choice' && question.options && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {question.options.map((option, idx) => {
                const isCorrect = showAnswer && idx === question.correctIndex;
                return (
                  <div
                    key={`${option}-${idx}`}
                    className={`px-4 py-3 rounded-2xl border text-lg sm:text-xl font-black flex items-center gap-3 ${
                      isCorrect
                        ? 'bg-emerald-500 text-slate-950 border-emerald-200'
                        : 'bg-slate-800 text-white border-white/15'
                    }`}
                  >
                    <span
                      className={`w-8 h-8 rounded-lg flex items-center justify-center text-sm font-black shrink-0 ${
                        isCorrect ? 'bg-slate-950/20 text-slate-950' : 'bg-black/40 text-yellow-300'
                      }`}
                    >
                      {CHOICE_LABELS[idx] ?? idx + 1}
                    </span>
                    <span className="flex-1 text-center pr-8">{option}</span>
                  </div>
                );
              })}
            </div>
          )}

          {question.type === 'true_false' && (
            <div className="grid grid-cols-2 gap-3 max-w-xl mx-auto">
              {[
                { label: 'TRUE', value: true },
                { label: 'FALSE', value: false },
              ].map(item => {
                const isCorrect = showAnswer && question.isTrue === item.value;
                return (
                  <div
                    key={item.label}
                    className={`px-4 py-5 rounded-2xl border-2 text-2xl sm:text-3xl font-mario text-center ${
                      isCorrect
                        ? 'bg-emerald-500 text-slate-950 border-emerald-200'
                        : 'bg-slate-800 text-white border-white/15'
                    }`}
                  >
                    {item.label}
                  </div>
                );
              })}
            </div>
          )}

          {question.type === 'unscramble' && (
            <div className="flex flex-wrap justify-center gap-2">
              {letters.map((letter, index) => (
                <span
                  key={`${letter}-${index}`}
                  className="w-12 h-14 sm:w-14 sm:h-16 rounded-xl bg-slate-800 border-2 border-fuchsia-300/50 text-white font-mario text-2xl sm:text-3xl flex items-center justify-center"
                >
                  {letter}
                </span>
              ))}
            </div>
          )}

          {question.type === 'open_trivia' && question.hint && !showAnswer && (
            <p className="text-center text-xs sm:text-sm font-semibold text-amber-200">
              Hint: {question.hint}
            </p>
          )}

          <div className="flex justify-center">
            <button
              type="button"
              onClick={() => {
                sounds.playClick();
                setShowAnswer(on => !on);
              }}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-2xl bg-slate-800 hover:bg-slate-700 text-yellow-300 font-bold border border-yellow-400/40 cursor-pointer"
            >
              {showAnswer ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              {showAnswer ? 'HIDE' : 'SHOW'}
            </button>
          </div>

          {showAnswer && answerText && (
            <p className="text-center font-mario text-2xl sm:text-3xl text-emerald-300">{answerText}</p>
          )}

          <div className="pt-2 border-t border-white/10">
            <div className={`grid ${teamGridClass} gap-2.5`}>
              {teams.map(team => (
                <button
                  key={team.id}
                  type="button"
                  onClick={() => {
                    sounds.playClick();
                    onCapture(team.id);
                  }}
                  className="flex flex-col items-center gap-1.5 p-3 rounded-2xl bg-slate-800 hover:bg-slate-700 border-2 border-white/15 hover:border-yellow-400 cursor-pointer transition-colors"
                >
                  <FactionAvatar factionId={team.factionId} size="lg" customUrl={team.customImageUrl} className="w-16 h-16" />
                  <span className="font-mario text-sm text-yellow-300 truncate w-full text-center">{team.name}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </motion.div>
    </div>
  );
});
