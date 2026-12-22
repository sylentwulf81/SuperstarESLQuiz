import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  Palette,
  Settings2,
  Sparkles,
  Star,
  Zap,
} from 'lucide-react';
import {
  BlockState,
  CharacterThemeId,
  DeckFormat,
  GameQuestion,
  MarioMode,
  UNIFIED_MARIO_DECK_THEME,
} from '@/shared/types';
import {
  CHARACTER_THEME_LIST,
  getCharacterThemeCoverage,
  getCharacterIdentity,
} from '@/shared/characterThemes';
import { CHARACTER_LIST } from '@/games/mario-party-quiz/data/characters';
import { ThemedBackdrop } from '@/games/mario-party-quiz/components/ThemedBackdrop';
import { AmbientParticles } from '@/games/mario-party-quiz/components/AmbientParticles';
import { TeamAvatar } from '@/games/mario-party-quiz/components/TeamAvatar';
import { CustomizerModal } from '@/games/mario-party-quiz/components/CustomizerModal';
import { RulebookModal } from '@/games/mario-party-quiz/components/RulebookModal';
import { ClassicRulebookModal } from '@/games/mario-blast-classic/components/ClassicRulebookModal';
import { AccountMenu } from '@/shared/components/AccountMenu';
import { useStageScale } from '@/shared/hooks/useStageScale';
import { useUniversalDeck } from '@/shared/decks/useUniversalDeck';
import { createGameBlocks } from '@/games/mario-party-quiz/createBlocks';
import { loadShowCatchUpNote, persistShowCatchUpNote } from '@/games/mario-party-quiz/data/rewards';
import { loadClassicTestGame, persistClassicTestGame } from '@/games/mario-blast-classic/data/classicRewards';
import { sounds } from '@/shared/utils/sound';

export interface MarioStartupScreenProps {
  mode: MarioMode;
  characterTheme: CharacterThemeId;
  onChangeMode: (mode: MarioMode) => void;
  onChangeCharacterTheme: (theme: CharacterThemeId) => void;
  onContinue: () => void;
  onExitToLauncher: () => void;
  onLaunchActivity?: (format: DeckFormat) => void;
  initialOpenStudio?: boolean;
}

const MODE_OPTIONS: Array<{
  id: MarioMode;
  title: string;
  pill: string;
  accentBorder: string;
  accentBg: string;
  iconBg: string;
  bullets: string[];
}> = [
  {
    id: 'blast',
    title: 'BLAST',
    pill: 'TURN-BASED',
    accentBorder: 'border-amber-300 ring-2 ring-amber-400/70 shadow-[0_0_32px_rgba(251,191,36,0.35)]',
    accentBg: 'from-amber-950/90 via-slate-900/95 to-orange-950/80',
    iconBg: 'from-amber-400 to-yellow-500 text-slate-950',
    bullets: [
      'One team picks & answers',
      'Spin the 6-card Mystery Roulette',
      'Stars, Boo Steals & Blue Shells',
    ],
  },
  {
    id: 'classic',
    title: 'CLASSIC',
    pill: 'LIVE RACE',
    accentBorder: 'border-rose-300 ring-2 ring-rose-400/70 shadow-[0_0_32px_rgba(251,113,133,0.35)]',
    accentBg: 'from-rose-950/90 via-slate-900/95 to-amber-950/80',
    iconBg: 'from-rose-400 to-amber-400 text-slate-950',
    bullets: [
      'Any team can answer each prompt',
      'Winners draw mystery cards',
      'Round-ender Stars & Bowser surprises',
    ],
  },
];

export const MarioStartupScreen: React.FC<MarioStartupScreenProps> = ({
  mode,
  characterTheme,
  onChangeMode,
  onChangeCharacterTheme,
  onContinue,
  onExitToLauncher,
  onLaunchActivity,
  initialOpenStudio = false,
}) => {
  const deckTheme = UNIFIED_MARIO_DECK_THEME;
  const [blocks, setBlocks] = useState<BlockState[]>(() => createGameBlocks(deckTheme));
  const [isStudioOpen, setIsStudioOpen] = useState(initialOpenStudio);
  const [isRulesOpen, setIsRulesOpen] = useState(false);
  const [showCatchUpNote, setShowCatchUpNote] = useState(loadShowCatchUpNote);
  const [testMode, setTestMode] = useState(loadClassicTestGame);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  useStageScale(!isStudioOpen);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    window.setTimeout(() => {
      setToastMessage(prev => (prev === msg ? null : prev));
    }, 4500);
  }, []);

  const onReplaceBlocks = useCallback(
    (nextBlocks: BlockState[], toastMsg?: string) => {
      setBlocks(nextBlocks);
      if (toastMsg) showToast(toastMsg);
    },
    [showToast]
  );

  const onUpdateBlock = useCallback((blockId: number, question: GameQuestion) => {
    setBlocks(prev => prev.map(b => (b.id === blockId ? { ...b, question } : b)));
  }, []);

  const deck = useUniversalDeck({
    theme: deckTheme,
    blocks,
    isStudioOpen,
    isLiveGame: false,
    onReplaceBlocks,
    onUpdateBlock,
    showToast,
  });

  const handleToggleCatchUpNote = useCallback(() => {
    setShowCatchUpNote(prev => {
      const next = !prev;
      persistShowCatchUpNote(next);
      return next;
    });
  }, []);

  const handleToggleTestGame = useCallback(() => {
    setTestMode(prev => {
      const next = !prev;
      persistClassicTestGame(next);
      return next;
    });
  }, []);

  const coverage = useMemo(
    () => getCharacterThemeCoverage(characterTheme),
    [characterTheme]
  );

  // Enter advances to Step 2 when no modal is open and focus is not inside an interactive control
  useEffect(() => {
    if (isStudioOpen || isRulesOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Enter') return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.tagName === 'BUTTON' ||
          target.isContentEditable)
      ) {
        return;
      }
      sounds.playPop();
      onContinue();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isStudioOpen, isRulesOpen, onContinue]);

  return (
    <div className="h-dvh max-h-dvh overflow-hidden text-slate-100 flex flex-col relative selection:bg-amber-400 selection:text-slate-950 bg-slate-950">
      <ThemedBackdrop theme="classic" />
      <AmbientParticles theme="classic" />

      <AnimatePresence>
        {toastMessage && (
          <motion.div
            initial={{ opacity: 0, y: 30, scale: 0.9 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 20, scale: 0.9 }}
            transition={{ type: 'spring', stiffness: 400, damping: 25 }}
            className="fixed bottom-6 sm:bottom-8 inset-x-0 mx-auto w-fit max-w-lg z-50 px-5 py-3 rounded-2xl bg-slate-900/95 border-2 border-yellow-400/80 shadow-[0_10px_30px_rgba(0,0,0,0.8)] text-yellow-300 font-bold text-xs sm:text-sm text-center pointer-events-none"
          >
            {toastMessage}
          </motion.div>
        )}
      </AnimatePresence>

      <div className="relative z-10 flex-1 min-h-0 overflow-y-auto p-2 sm:p-3 md:p-4 flex flex-col items-center">
        <div className="w-full max-w-[110rem] flex-1 min-h-0 flex flex-col bg-slate-900/95 rounded-2xl sm:rounded-3xl border border-white/20 shadow-2xl overflow-hidden relative shrink-0 sm:shrink">
          <div className="absolute top-0 inset-x-0 h-1.5 bg-gradient-to-r from-amber-400 via-yellow-300 to-rose-400 opacity-95 shrink-0" />

          {/* Header Bar */}
          <header className="shrink-0 bg-slate-800/90 px-3.5 py-2 sm:px-5 sm:py-2.5 text-white border-b border-white/15">
            <div className="flex items-center justify-between gap-2.5 flex-wrap">
              <div className="flex items-center gap-2 sm:gap-3 min-w-0">
                <button
                  type="button"
                  onClick={() => {
                    sounds.playClick();
                    onExitToLauncher();
                  }}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 sm:px-3 sm:py-1.5 rounded-xl bg-slate-900/80 hover:bg-slate-900 text-slate-200 hover:text-white border border-white/20 text-xs font-bold transition-all shadow-md cursor-pointer group whitespace-nowrap shrink-0"
                  title="Return to the activity library"
                >
                  <ArrowLeft className="w-3.5 h-3.5 group-hover:-translate-x-0.5 transition-transform text-amber-300" />
                  <span>Activity Library</span>
                </button>
                <div className="flex items-center gap-2 flex-wrap min-w-0">
                  <h1 className="font-mario text-lg sm:text-2xl text-white text-shadow-mario tracking-wider truncate">
                    SUPER QUIZ ADVENTURE
                  </h1>
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[0.625rem] sm:text-xs font-black uppercase tracking-wider bg-indigo-500/20 text-indigo-200 border border-indigo-400/40">
                    <Sparkles className="w-3 h-3 text-amber-300" />
                    Step 1 of 2
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                <button
                  id="startup-open-guide-btn"
                  type="button"
                  onClick={() => {
                    sounds.playClick();
                    setIsRulesOpen(true);
                  }}
                  className="px-3 py-1.5 rounded-xl bg-gradient-to-r from-indigo-600 to-blue-600 hover:from-indigo-500 hover:to-blue-500 text-white font-bold text-xs shadow-md flex items-center gap-1.5 transition-all cursor-pointer border border-indigo-300/40"
                >
                  <BookOpen className="w-3.5 h-3.5 text-yellow-300" />
                  <span>RULES & GUIDE</span>
                </button>
                <button
                  id="startup-open-studio-btn"
                  type="button"
                  onClick={() => {
                    sounds.playClick();
                    setIsStudioOpen(true);
                  }}
                  className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-yellow-300 font-bold text-xs shadow-md flex items-center gap-1.5 transition-all cursor-pointer border border-yellow-400/40"
                  title="Manage or switch your shared question deck"
                >
                  <Settings2 className="w-3.5 h-3.5 text-yellow-300" />
                  <span>STUDIO</span>
                  <span className="px-1.5 py-0.5 rounded-md bg-black/50 text-[0.625rem] font-sans font-bold text-amber-200">
                    {deck.deckLength} Qs
                  </span>
                </button>
                <AccountMenu />
              </div>
            </div>
          </header>

          {/* Main 2-Section Body */}
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.2 }}
            className="flex-1 min-h-0 flex flex-col justify-between gap-[clamp(0.6rem,1.8vh,1.25rem)] p-3 sm:p-5 lg:px-7 overflow-y-auto sm:overflow-hidden"
          >
            {/* Step 1A: Mode Picker */}
            <section className="shrink-0 flex flex-col gap-2">
              <div className="flex items-center gap-2">
                <span className="w-6 h-6 rounded-lg bg-amber-400 text-slate-950 font-mario text-xs flex items-center justify-center shadow">
                  1
                </span>
                <h2 className="font-mario text-sm sm:text-lg text-yellow-300 tracking-wide">
                  CHOOSE MODE
                </h2>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
                {MODE_OPTIONS.map(option => {
                  const isSelected = mode === option.id;
                  return (
                    <button
                      key={option.id}
                      id={`startup-mode-${option.id}-btn`}
                      type="button"
                      aria-pressed={isSelected}
                      onClick={() => {
                        sounds.playPop();
                        onChangeMode(option.id);
                      }}
                      className={`relative text-left rounded-2xl sm:rounded-3xl p-4 sm:p-5 bg-gradient-to-br ${option.accentBg} border-2 transition-all cursor-pointer flex items-center gap-4 sm:gap-5 ${
                        isSelected
                          ? `${option.accentBorder} scale-[1.01]`
                          : 'border-white/15 opacity-80 hover:opacity-100 hover:border-white/40'
                      }`}
                    >
                      {isSelected && (
                        <span className="absolute top-3 right-3 w-7 h-7 rounded-full bg-amber-400 text-slate-950 flex items-center justify-center shadow-lg border-2 border-white">
                          <Check className="w-4 h-4 stroke-[3.5]" />
                        </span>
                      )}

                      <div
                        className={`w-14 h-14 sm:w-18 sm:h-18 rounded-2xl bg-gradient-to-br ${option.iconBg} flex items-center justify-center shadow-xl shrink-0`}
                      >
                        {option.id === 'blast' ? (
                          <Star className="w-8 h-8 sm:w-10 sm:h-10 fill-current" />
                        ) : (
                          <Zap className="w-8 h-8 sm:w-10 sm:h-10 fill-current" />
                        )}
                      </div>

                      <div className="min-w-0 flex-1 pr-6">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-mario text-2xl sm:text-3xl text-white text-shadow-mario leading-none">
                            {option.title}
                          </span>
                          <span className="text-[0.625rem] sm:text-xs font-black uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-black/50 text-amber-200 border border-white/20">
                            {option.pill}
                          </span>
                        </div>

                        <ul className="mt-2 space-y-1">
                          {option.bullets.map(bullet => (
                            <li
                              key={bullet}
                              className="flex items-center gap-2 text-xs sm:text-sm font-semibold text-slate-100/90"
                            >
                              <span className="w-1.5 h-1.5 rounded-full bg-amber-300 shrink-0" />
                              <span className="truncate">{bullet}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Step 1B: Holiday Character Theme Picker + Live Crew Preview */}
            <section className="flex-1 min-h-0 flex flex-col gap-2 sm:gap-2.5">
              <div className="shrink-0 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="w-6 h-6 rounded-lg bg-indigo-400 text-slate-950 font-mario text-xs flex items-center justify-center shadow">
                    2
                  </span>
                  <h2 className="font-mario text-sm sm:text-lg text-yellow-300 tracking-wide flex items-center gap-1.5">
                    <Palette className="w-4 h-4 text-indigo-300" />
                    <span>CHARACTER THEME</span>
                  </h2>
                </div>
                {coverage.missing.length > 0 && (
                  <span className="text-[0.6875rem] sm:text-xs font-semibold text-slate-300 bg-black/40 border border-white/15 px-2.5 py-0.5 rounded-full">
                    {coverage.ready}/{coverage.total} themed · missing use Default art
                  </span>
                )}
              </div>

              {/* Theme Cards Row */}
              <div className="shrink-0 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5 sm:gap-3">
                {CHARACTER_THEME_LIST.map(themeOpt => {
                  const isSelected = characterTheme === themeOpt.id;
                  return (
                    <button
                      key={themeOpt.id}
                      id={`startup-theme-${themeOpt.id}-btn`}
                      type="button"
                      aria-pressed={isSelected}
                      onClick={() => {
                        sounds.playPop();
                        onChangeCharacterTheme(themeOpt.id);
                      }}
                      className={`group relative rounded-2xl overflow-hidden border-2 text-left transition-all cursor-pointer flex items-center gap-3 p-2 sm:p-2.5 bg-slate-950/70 ${
                        isSelected
                          ? 'border-yellow-300 ring-2 ring-amber-400/70 shadow-[0_0_24px_rgba(251,191,36,0.3)] bg-slate-800/90'
                          : 'border-white/15 hover:border-white/40 hover:bg-slate-800/60'
                      }`}
                    >
                      <div className="w-12 h-12 xl:w-16 xl:h-16 rounded-xl overflow-hidden shrink-0 border border-white/20 bg-slate-900">
                        <img
                          src={themeOpt.previewImageUrl}
                          alt={`${themeOpt.label} theme preview`}
                          className="w-full h-full object-cover object-center"
                        />
                      </div>
                      <div className="min-w-0 flex-1 pr-5">
                        <div className="flex items-center gap-1.5">
                          <span className="text-base sm:text-lg leading-none">{themeOpt.emoji}</span>
                          <span className="font-mario text-sm sm:text-base text-white truncate">
                            {themeOpt.label}
                          </span>
                        </div>
                        <p className="text-[0.6875rem] text-slate-300/80 truncate mt-0.5">
                          {themeOpt.description}
                        </p>
                      </div>
                      {isSelected && (
                        <span className="absolute top-2 right-2 w-5 h-5 rounded-full bg-amber-400 text-slate-950 flex items-center justify-center shadow border border-white">
                          <Check className="w-3 h-3 stroke-[3.5]" />
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              {/* Live 8-Character Crew Preview Grid */}
              <div className="flex-1 min-h-0 rounded-2xl bg-slate-950/60 border border-white/10 p-3 sm:p-4 overflow-hidden">
                <div className="grid grid-cols-2 sm:grid-cols-4 auto-rows-fr gap-2.5 sm:gap-4 h-full min-h-0">
                  {CHARACTER_LIST.map(char => (
                    <div
                      key={char.id}
                      className="@container/crew flex flex-col items-center justify-center gap-1.5 sm:gap-2 min-w-0 min-h-0 h-full w-full rounded-2xl bg-slate-900/50 border border-white/10 p-2 sm:p-2.5"
                    >
                      <TeamAvatar
                        characterId={char.id}
                        themeOverride={characterTheme}
                        size="2xl"
                        className="w-[clamp(4rem,min(72cqw,76cqh),13rem)] h-[clamp(4rem,min(72cqw,76cqh),13rem)] rounded-2xl sm:rounded-3xl ring-2 ring-white/40 shadow-xl shrink-0"
                      />
                      <span className="font-mario text-[clamp(0.75rem,min(10cqw,11cqh),1.15rem)] tracking-wide text-slate-100 text-shadow-mario truncate max-w-full shrink-0 leading-none">
                        {getCharacterIdentity(char.id, characterTheme).name}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </section>

            {/* Bottom Action Bar */}
            <footer className="shrink-0 flex flex-col sm:flex-row items-center justify-between gap-2.5 pt-2 border-t border-white/10">
              <button
                type="button"
                onClick={() => {
                  sounds.playClick();
                  setIsStudioOpen(true);
                }}
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-slate-800/80 hover:bg-slate-700 border border-white/15 text-xs sm:text-sm font-semibold text-slate-200 hover:text-white transition-colors cursor-pointer max-w-full"
                title="Open Question Studio to switch or edit your deck"
              >
                <Settings2 className="w-4 h-4 text-amber-300 shrink-0" />
                <span className="truncate">
                  Deck:{' '}
                  <strong className="text-yellow-200">
                    {deck.activeBankName || 'Have you ever…?'}
                  </strong>{' '}
                  · {deck.deckLength} questions
                </span>
              </button>

              <button
                id="startup-next-teams-btn"
                type="button"
                onClick={() => {
                  sounds.playPop();
                  onContinue();
                }}
                className="w-full sm:w-auto px-8 sm:px-10 py-3 sm:py-3.5 rounded-2xl bg-gradient-to-r from-emerald-600 via-green-500 to-emerald-600 hover:from-emerald-500 hover:to-green-400 text-white font-mario text-base sm:text-xl shadow-xl border-2 border-emerald-300/80 flex items-center justify-center gap-2.5 cursor-pointer transition-all hover:scale-[1.02] active:scale-[0.98]"
              >
                <span>NEXT: CHOOSE TEAMS</span>
                <ArrowRight className="w-5 h-5" />
              </button>
            </footer>
          </motion.div>
        </div>
      </div>

      <AnimatePresence>
        {isRulesOpen && (
          mode === 'classic' ? (
            <ClassicRulebookModal onClose={() => setIsRulesOpen(false)} />
          ) : (
            <RulebookModal
              onClose={() => setIsRulesOpen(false)}
              onTestCardInGame={() => undefined}
              activeTeamName="Host"
            />
          )
        )}
      </AnimatePresence>

      <AnimatePresence>
        {isStudioOpen && (
          <CustomizerModal
            theme={deckTheme}
            mode={mode}
            blocks={blocks}
            onUpdateBlockQuestion={deck.handleUpdateBlockQuestion}
            onReorderBlocks={deck.handleReorderBlocks}
            onResetAllQuestions={deck.handleResetAllQuestions}
            onResizeBlocks={deck.handleResizeBlocks}
            onCreateBlankDeck={deck.handleCreateBlankDeck}
            onSaveCloud={async () => {
              await deck.handleManualSync();
            }}
            onLoadCloud={async () => {
              await deck.handleManualLoad();
            }}
            onClose={() => setIsStudioOpen(false)}
            onPlayDeck={onLaunchActivity}
            onBackToLauncher={onExitToLauncher}
            showCatchUpNote={showCatchUpNote}
            onToggleCatchUpNote={handleToggleCatchUpNote}
            lessonGoal={deck.lessonGoal}
            onLessonGoalChange={deck.handleLessonGoalChange}
            onLessonGoalCommit={deck.commitLessonGoal}
            testGame={testMode}
            onToggleTestGame={handleToggleTestGame}
            onApplyQuestionBank={deck.handleApplyQuestionBank}
            activeBankId={deck.activeBankId}
            activeBankName={deck.activeBankName}
            onActiveBankChange={deck.handleActiveBankChange}
            isLiveGame={false}
          />
        )}
      </AnimatePresence>
    </div>
  );
};
