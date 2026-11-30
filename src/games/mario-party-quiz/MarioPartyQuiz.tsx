import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { toast } from 'sonner';
import { AmbientParticles } from './components/AmbientParticles';
import { HeaderNav } from './components/HeaderNav';
import { TeamLeaderboard } from './components/TeamLeaderboard';
import { TeamSidebar } from './components/TeamSidebar';
import { GameBoard } from './components/GameBoard';
import { QuestionModal } from './components/QuestionModal';
import { RewardRouletteModal } from './components/RewardRouletteModal';
import { SuperstarModal } from './components/SuperstarModal';
import { SetupScreen } from './components/SetupScreen';
import { ThemedBackdrop } from './components/ThemedBackdrop';
import { RulebookModal } from './components/RulebookModal';
import { CustomizerModal } from './components/CustomizerModal';
import { BlueShellSkipOverlay } from './components/BlueShellSkipOverlay';
import { ExportPdfModal } from '@/shared/components/ExportPdfModal';
import { THEME_UI } from '@/shared/themeMeta';
import { useAuth } from '@/shared/context/AuthContext';
import { useStageScale } from '@/shared/hooks/useStageScale';
import { GameQuestion, RewardCard, GameTheme, RewardCardActionOptions, Team, QuestionType, BlockState } from '@/shared/types';
import { loadShowCatchUpNote, persistShowCatchUpNote } from './data/rewards';
import { loadPartyLessonGoal, persistPartyLessonGoal } from './data/lessonGoal';
import { EngineEffect, afterPaint, playEngineSound } from '@/shared/engineFx';
import { bgm } from '@/shared/utils/bgm';
import { preloadRevealArt } from '@/games/mario-party-quiz/data/revealArt';
import {
  createTurnBasedState,
  reduceTurnBased,
  activeTeamOf,
  openedBlockCount,
  isBoardCleared,
  TurnBasedEvent,
} from './engine';
import {
  clearPreparedShufflePlan,
  createGameBlocks,
  getDeckLength,
  getSavedWorkingDeck,
  isAutoShuffleEnabled,
  loadPreparedShufflePlan,
  makeBlankQuestion,
  TOTAL_BLOCKS,
} from './createBlocks';

export { TOTAL_BLOCKS };

export interface MarioPartyQuizProps {
  /** Seasonal board editions only; Classic runs in its own module (MarioBlastClassic). */
  initialTheme?: Exclude<GameTheme, 'classic'>;
  onExitToLauncher: () => void;
  soundEnabled: boolean;
  onToggleSound: () => void;
}

export function MarioPartyQuiz({
  initialTheme = 'summer',
  onExitToLauncher,
  soundEnabled,
  onToggleSound,
}: MarioPartyQuizProps) {
  const { user, isLoggedIn, saveQuestionsCloud, loadQuestionsCloud } = useAuth();
  const theme = initialTheme;
  const [state, setState] = useState(() => createTurnBasedState(createGameBlocks(initialTheme)));
  const [showCatchUpNote, setShowCatchUpNote] = useState(loadShowCatchUpNote);
  const [lessonGoal, setLessonGoal] = useState(() => loadPartyLessonGoal(theme));
  const [isRulesModalOpen, setIsRulesModalOpen] = useState(false);
  const [isCustomizerOpen, setIsCustomizerOpen] = useState(false);
  const [isBoardExportPdfOpen, setIsBoardExportPdfOpen] = useState(false);
  const [shuffleStateVersion, setShuffleStateVersion] = useState(0);
  const bumpShuffleState = useCallback(() => setShuffleStateVersion(v => v + 1), []);
  const handleOpenBoardPdf = useCallback(() => setIsBoardExportPdfOpen(true), []);
  // Game screens scale as a 16:9 stage; the Studio keeps normal desktop sizing
  useStageScale(!isCustomizerOpen);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const pendingEffectsRef = useRef<EngineEffect[]>([]);

  const handleToggleCatchUpNote = useCallback(() => {
    setShowCatchUpNote(prev => {
      const next = !prev;
      persistShowCatchUpNote(next);
      return next;
    });
  }, []);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage(prev => (prev === msg ? null : prev));
    }, 4500);
  }, []);

  const runEffects = useCallback((effects: EngineEffect[]) => {
    for (const effect of effects) {
      if (effect.kind === 'sound') playEngineSound(effect.sound);
      if (effect.kind === 'toast') showToast(effect.message);
      if (effect.kind === 'scheduleSuperstar') {
        window.setTimeout(() => {
          setState(prev => reduceTurnBased(prev, { type: 'DECLARE_SUPERSTAR' }).state);
        }, effect.ms);
      }
    }
  }, [showToast]);

  const dispatch = useCallback((event: TurnBasedEvent) => {
    setState(prev => {
      const result = reduceTurnBased(prev, event);
      pendingEffectsRef.current = result.effects;
      return result.state;
    });
    afterPaint(() => {
      const effects = pendingEffectsRef.current;
      if (effects.length === 0) return;
      pendingEffectsRef.current = [];
      runEffects(effects);
    });
  }, [runEffects]);

  useEffect(() => {
    preloadRevealArt();
    return () => {
      bgm.pause();
    };
  }, []);

  useEffect(() => {
    if (isLoggedIn && user) {
      loadQuestionsCloud(theme).then((cloud) => {
        if (cloud && cloud.questions.length > 0) {
          dispatch({
            type: 'SET_BLOCKS',
            blocks: createGameBlocks(theme, cloud.questions),
            toast: `☁️ Synced ${cloud.questions.length} custom questions from Firestore (${user.displayName || 'User'})!`,
          });
          if (cloud.lessonGoal !== undefined) {
            setLessonGoal(cloud.lessonGoal);
            persistPartyLessonGoal(theme, cloud.lessonGoal);
          }
        }
      }).catch((e) => {
        console.warn('Initial cloud questions fetch:', e);
      });
    }
  }, [isLoggedIn, user?.uid, theme, dispatch]);

  const { teams, blocks, selectedBlockId, rouletteCards, blueShellNotice, view, currentTeamIndex } = state;
  const activeTeam = activeTeamOf(state);
  const openedBlocksCount = openedBlockCount(state);
  const boardCleared = isBoardCleared(state);
  // Re-read whenever the working deck changes (blocks are persisted alongside)
  const deckLength = useMemo(() => getDeckLength(theme), [theme, blocks]);
  const autoShuffleOn = useMemo(
    () => isAutoShuffleEnabled(theme),
    [theme, isCustomizerOpen, shuffleStateVersion]
  );
  const hasPreparedShuffle = useMemo(() => {
    if (!autoShuffleOn) return false;
    return loadPreparedShufflePlan(theme, getSavedWorkingDeck(theme)) !== null;
  }, [theme, blocks, isCustomizerOpen, shuffleStateVersion, autoShuffleOn]);
  const handleClearPreparedShuffle = useCallback(() => {
    clearPreparedShufflePlan(theme, getSavedWorkingDeck(theme));
    bumpShuffleState();
  }, [theme, bumpShuffleState]);

  const persistQuestions = (updatedBlocks: typeof blocks) => {
    const rawQuestions = updatedBlocks.map(b => b.question);
    try {
      localStorage.setItem(`mp_custom_blocks_v5_${theme}`, JSON.stringify(rawQuestions));
    } catch (e) {
      console.warn('Could not save to localStorage', e);
    }
    if (isLoggedIn && user) {
      saveQuestionsCloud(theme, rawQuestions).catch(() => {});
    }
  };

  const handleStartGame = (configuredTeams: Team[]) => {
    void bgm.playOnHostGesture();
    dispatch({
      type: 'START',
      teams: configuredTeams,
      blocks: createGameBlocks(theme, undefined, true),
    });
  };

  const handleUpdateBlockQuestion = (blockId: number, updatedQuestion: GameQuestion) => {
    dispatch({ type: 'UPDATE_QUESTION', blockId, question: updatedQuestion });
    const sanitized: GameQuestion = {
      ...updatedQuestion,
      rewardCoins: updatedQuestion.type === 'mystery_card' ? 0 : Math.max(1, Number(updatedQuestion.rewardCoins) || 1),
    };
    persistQuestions(blocks.map(b => (b.id === blockId ? { ...b, question: sanitized } : b)));
  };

  const handleReorderBlocks = (newBlocks: BlockState[]) => {
    dispatch({ type: 'SET_BLOCKS', blocks: newBlocks });
    persistQuestions(newBlocks);
  };

  const handleResetAllQuestions = () => {
    handleActiveBankChange(undefined, undefined);
    try {
      localStorage.removeItem(`mp_custom_blocks_v5_${theme}`);
      localStorage.removeItem(`mp_custom_blocks_v4_${theme}`);
      localStorage.removeItem(`mp_custom_blocks_v3_${theme}`);
      localStorage.removeItem(`mp_custom_blocks_v2_${theme}`);
    } catch {}
    const defaultBlocks = createGameBlocks(theme);
    dispatch({
      type: 'SET_BLOCKS',
      blocks: defaultBlocks,
      toast: `🔄 Restored all ${defaultBlocks.length} block questions to default curriculum!`,
    });
    setLessonGoal('');
    persistPartyLessonGoal(theme, '');
  };

  const handleResizeBlocks = (newCount: number) => {
    const rawQuestions = blocks.map(b => b.question);
    const resizedBlocks = createGameBlocks(theme, rawQuestions, false, newCount);
    dispatch({
      type: 'SET_BLOCKS',
      blocks: resizedBlocks,
      toast: `📏 Deck adjusted to ${resizedBlocks.length} blocks!`,
    });
    persistQuestions(resizedBlocks);
  };

  const handleCreateBlankDeck = (count?: number, defaultType: QuestionType = 'open_trivia') => {
    handleActiveBankChange(undefined, undefined);
    const target = count ?? blocks.length;
    const blankQuestions = Array.from({ length: target }, (_, i) => makeBlankQuestion(i, defaultType));
    const newBlocks = createGameBlocks(theme, blankQuestions, false, target);
    dispatch({
      type: 'SET_BLOCKS',
      blocks: newBlocks,
      toast: `✨ Created a fresh blank question deck (${target} blocks)!`,
    });
    setLessonGoal('');
    persistPartyLessonGoal(theme, '');
    persistQuestions(newBlocks);
  };

  const [activeBankId, setActiveBankId] = useState<string | undefined>(() => {
    try {
      return localStorage.getItem(`mp_active_bank_id_${theme}`) || undefined;
    } catch {
      return undefined;
    }
  });
  const [activeBankName, setActiveBankName] = useState<string | undefined>(() => {
    try {
      return localStorage.getItem(`mp_active_bank_name_${theme}`) || undefined;
    } catch {
      return undefined;
    }
  });

  const handleActiveBankChange = useCallback((bankId?: string, bankName?: string) => {
    setActiveBankId(bankId);
    setActiveBankName(bankName);
    try {
      if (bankId) localStorage.setItem(`mp_active_bank_id_${theme}`, bankId);
      else localStorage.removeItem(`mp_active_bank_id_${theme}`);
      if (bankName) localStorage.setItem(`mp_active_bank_name_${theme}`, bankName);
      else localStorage.removeItem(`mp_active_bank_name_${theme}`);
    } catch {
      // storage unavailable
    }
  }, [theme]);

  const handleLessonGoalChange = (goal: string) => {
    setLessonGoal(goal);
    persistPartyLessonGoal(theme, goal);
  };

  const commitLessonGoal = (goal: string) => {
    setLessonGoal(goal);
    persistPartyLessonGoal(theme, goal);
    if (isLoggedIn && user) {
      saveQuestionsCloud(theme, blocks.map(b => b.question), { lessonGoal: goal }).catch(() => {});
    }
  };

  const handleApplyQuestionBank = (questions: GameQuestion[], goal: string, name: string, bankId?: string) => {
    handleActiveBankChange(bankId, name);
    const nextGoal = goal.trim();
    const next = createGameBlocks(theme, questions);
    setLessonGoal(nextGoal);
    persistPartyLessonGoal(theme, nextGoal);
    dispatch({ type: 'SET_BLOCKS', blocks: next, toast: `📚 ${name}` });
    try {
      localStorage.setItem(`mp_custom_blocks_v5_${theme}`, JSON.stringify(next.map(block => block.question)));
    } catch (e) {
      console.warn('Could not save to localStorage', e);
    }
    if (isLoggedIn && user) {
      saveQuestionsCloud(theme, next.map(block => block.question), { lessonGoal: nextGoal }).catch(() => {});
    }
  };

  const handleManualSync = async () => {
    if (!isLoggedIn) {
      showToast('ℹ️ Sign in with Google to sync questions to the cloud.');
      return;
    }
    const rawQuestions = blocks.map(b => b.question);
    const success = await saveQuestionsCloud(theme, rawQuestions, { lessonGoal });
    showToast(success
      ? `☁️ All ${rawQuestions.length} questions successfully backed up to Firestore!`
      : '⚠️ Could not sync to Firestore. Check connection.');
  };

  const handleManualLoad = async () => {
    if (!isLoggedIn) {
      showToast('ℹ️ Sign in with Google to load your cloud questions.');
      return;
    }
    const cloud = await loadQuestionsCloud(theme);
    if (cloud && cloud.questions.length > 0) {
      const next = createGameBlocks(theme, cloud.questions);
      dispatch({ type: 'SET_BLOCKS', blocks: next, toast: `☁️ Loaded ${cloud.questions.length} custom questions from Firestore!` });
      persistQuestions(next);
      if (cloud.lessonGoal !== undefined) {
        setLessonGoal(cloud.lessonGoal);
        persistPartyLessonGoal(theme, cloud.lessonGoal);
      }
    } else {
      showToast(`ℹ️ No custom questions found in Firestore for ${theme} theme.`);
    }
  };

  const handleRewardCardSelected = (
    card: RewardCard,
    targetTeamIdOrOptions?: string | RewardCardActionOptions,
    shouldAdvanceTurn: boolean = true
  ) => {
    const options: RewardCardActionOptions = typeof targetTeamIdOrOptions === 'string'
      ? { targetTeamId: targetTeamIdOrOptions }
      : (targetTeamIdOrOptions || {});
    dispatch({ type: 'RESOLVE_CARD', card, options, shouldAdvanceTurn });
  };

  // Bolt Performance Optimization: Memoize selected block lookup to avoid executing
  // linear Array.find() scans over blocks (60 items) on every unrelated render pass or tick.
  const selectedBlock = useMemo(() => {
    if (selectedBlockId === null) return undefined;
    return blocks.find(b => b.id === selectedBlockId);
  }, [blocks, selectedBlockId]);
  const selectedQuestion = selectedBlock?.question;

  return (
    <div className="h-dvh max-h-dvh overflow-hidden text-slate-100 flex flex-col relative selection:bg-amber-400 selection:text-slate-950 bg-slate-950">
      <ThemedBackdrop theme={theme} />
      <AmbientParticles theme={theme} />

      <AnimatePresence>
        {toastMessage && (
          <motion.div
            initial={{ opacity: 0, y: 30, scale: 0.9 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 20, scale: 0.9 }}
            transition={{ type: 'spring', stiffness: 400, damping: 25 }}
            className="fixed bottom-6 sm:bottom-8 inset-x-0 mx-auto w-fit max-w-lg z-50 px-5 py-3 rounded-2xl bg-slate-900/95 border-2 border-yellow-400/80 shadow-[0_10px_30px_rgba(0,0,0,0.8),0_0_20px_rgba(250,204,21,0.3)] text-yellow-300 font-bold text-xs sm:text-sm flex items-center justify-center gap-2.5 text-center pointer-events-none backdrop-blur-md"
          >
            <span>{toastMessage}</span>
          </motion.div>
        )}
      </AnimatePresence>

      <div className="relative z-10 flex-1 flex flex-col min-h-0">
        {view === 'setup' && (
          <SetupScreen
            theme={theme}
            onStartGame={handleStartGame}
            onOpenRules={() => setIsRulesModalOpen(true)}
            onOpenStudio={() => setIsCustomizerOpen(true)}
            onBackToLauncher={onExitToLauncher}
            deckLength={deckLength}
            isShuffleEnabled={autoShuffleOn}
            hasPreparedShuffle={hasPreparedShuffle}
            onClearPreparedShuffle={handleClearPreparedShuffle}
          />
        )}

        {view === 'board' && (
          <div className="flex-1 flex flex-col min-h-0">
            <HeaderNav
              theme={theme}
              currentTeam={activeTeam}
              teams={teams}
              soundEnabled={soundEnabled}
              onToggleSound={onToggleSound}
              showCatchUpNote={showCatchUpNote}
              onToggleCatchUpNote={handleToggleCatchUpNote}
              onOpenRules={() => setIsRulesModalOpen(true)}
              onOpenCustomizer={() => setIsCustomizerOpen(true)}
              onDeclareWinner={() => dispatch({ type: 'DECLARE_SUPERSTAR' })}
              onResetGame={() => dispatch({ type: 'RESTART_SETUP' })}
              onExitToLauncher={onExitToLauncher}
              onShuffleBoard={() => {
                clearPreparedShufflePlan(theme);
                bumpShuffleState();
                const shuffled = createGameBlocks(theme, blocks.map(b => b.question), 'force');
                dispatch({
                  type: 'SET_BLOCKS',
                  blocks: shuffled,
                  playShuffle: true,
                  toast: `🎲 All ${shuffled.length} board questions & mystery blocks reshuffled!`,
                });
              }}
              onExportPdf={handleOpenBoardPdf}
              onNextTurn={() => dispatch({ type: 'PASS_TURN' })}
              openedCount={openedBlocksCount}
              totalBlocks={blocks.length}
              isGameOver={boardCleared}
              onManualSync={handleManualSync}
              onManualLoad={handleManualLoad}
            />
            <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden">
              {teams.length <= 4 ? (
                <TeamSidebar
                  teams={teams}
                  currentTeamIndex={currentTeamIndex}
                  onSelectTeamTurn={idx => dispatch({ type: 'SELECT_TEAM_TURN', teamIndex: idx })}
                  onAdjustCoins={(teamId, delta) => dispatch({ type: 'ADJUST_COINS', teamId, delta })}
                />
              ) : (
                <TeamSidebar
                  teams={teams.slice(0, 4)}
                  allTeams={teams}
                  startIndex={0}
                  side="left"
                  currentTeamIndex={currentTeamIndex}
                  onSelectTeamTurn={idx => dispatch({ type: 'SELECT_TEAM_TURN', teamIndex: idx })}
                  onAdjustCoins={(teamId, delta) => dispatch({ type: 'ADJUST_COINS', teamId, delta })}
                />
              )}
              <main className="flex-1 min-h-0 flex flex-col overflow-hidden">
                <GameBoard
                  blocks={blocks}
                  teams={teams}
                  onSelectBlock={blockId => dispatch({ type: 'SELECT_BLOCK', blockId })}
                  isGameOver={boardCleared}
                  onOpenLeaderboard={() => dispatch({ type: 'DECLARE_SUPERSTAR' })}
                />
              </main>
              {teams.length > 4 && (
                <TeamSidebar
                  teams={teams.slice(4)}
                  allTeams={teams}
                  startIndex={4}
                  side="right"
                  hideMobileTrack
                  currentTeamIndex={currentTeamIndex}
                  onSelectTeamTurn={idx => dispatch({ type: 'SELECT_TEAM_TURN', teamIndex: idx })}
                  onAdjustCoins={(teamId, delta) => dispatch({ type: 'ADJUST_COINS', teamId, delta })}
                />
              )}
            </div>
          </div>
        )}
      </div>

      <AnimatePresence>
        {selectedQuestion && selectedQuestion.type !== 'mystery_card' && (
          <QuestionModal
            question={selectedQuestion}
            currentTeam={activeTeam}
            onClose={() => dispatch({ type: 'CLOSE_QUESTION' })}
            onAnswerCorrect={() => dispatch({ type: 'ANSWER_CORRECT' })}
            onAnswerIncorrect={() => dispatch({ type: 'ANSWER_INCORRECT' })}
            onTriggerRoulette={() => dispatch({ type: 'TRIGGER_ROULETTE' })}
            onAdjustCoins={(teamId, delta) => dispatch({ type: 'ADJUST_COINS', teamId, delta })}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {rouletteCards && (
          <RewardRouletteModal
            cards={rouletteCards}
            currentTeam={activeTeam}
            teams={teams}
            theme={theme}
            onCardSelected={handleRewardCardSelected}
            onClose={() => dispatch({ type: 'CLOSE_ROULETTE' })}
            showCatchUpNote={showCatchUpNote}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {isRulesModalOpen && (
          <RulebookModal
            onClose={() => setIsRulesModalOpen(false)}
            onTestCardInGame={(card) => handleRewardCardSelected(card, undefined, false)}
            activeTeamName={activeTeam?.name}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {isCustomizerOpen && (
          <CustomizerModal
            theme={theme}
            blocks={blocks}
            onUpdateBlockQuestion={handleUpdateBlockQuestion}
            onReorderBlocks={handleReorderBlocks}
            onResetAllQuestions={handleResetAllQuestions}
            onResizeBlocks={handleResizeBlocks}
            onCreateBlankDeck={handleCreateBlankDeck}
            onSaveCloud={handleManualSync}
            onLoadCloud={handleManualLoad}
            onClose={() => setIsCustomizerOpen(false)}
            onBackToLauncher={onExitToLauncher}
            showCatchUpNote={showCatchUpNote}
            onToggleCatchUpNote={handleToggleCatchUpNote}
            lessonGoal={lessonGoal}
            onLessonGoalChange={handleLessonGoalChange}
            onLessonGoalCommit={commitLessonGoal}
            onApplyQuestionBank={handleApplyQuestionBank}
            activeBankId={activeBankId}
            activeBankName={activeBankName}
            onActiveBankChange={handleActiveBankChange}
            isLiveGame={view === 'board'}
            onPreparedShuffleChange={bumpShuffleState}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {isBoardExportPdfOpen && (
          <ExportPdfModal
            questions={blocks.map(b => b.question)}
            deckName={activeBankName || THEME_UI[theme].gameTitle}
            lessonGoal={lessonGoal}
            isBoardOrder
            onClose={() => setIsBoardExportPdfOpen(false)}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {view === 'superstar' && (
          <SuperstarModal
            teams={teams}
            onRestart={() => dispatch({ type: 'RESTART_SETUP' })}
            onClose={() => dispatch({ type: 'CLOSE_SUPERSTAR' })}
            onExitToLauncher={onExitToLauncher}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {blueShellNotice && (
          <BlueShellSkipOverlay
            skippedTeam={blueShellNotice.skippedTeam}
            nextTeam={blueShellNotice.nextTeam}
            onClose={() => dispatch({ type: 'DISMISS_BLUE_SHELL' })}
          />
        )}
      </AnimatePresence>
    </div>
  );
}
