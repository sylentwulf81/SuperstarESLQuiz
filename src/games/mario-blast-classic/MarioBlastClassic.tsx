import React, { useCallback, useEffect, useRef, useState, useMemo } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { toast } from 'sonner';
import { AmbientParticles } from '@/games/mario-party-quiz/components/AmbientParticles';
import { HeaderNav } from '@/games/mario-party-quiz/components/HeaderNav';
import { TeamLeaderboard } from '@/games/mario-party-quiz/components/TeamLeaderboard';
import { TeamSidebar } from '@/games/mario-party-quiz/components/TeamSidebar';
import { GameBoard } from '@/games/mario-party-quiz/components/GameBoard';
import { RewardRouletteModal } from '@/games/mario-party-quiz/components/RewardRouletteModal';
import { SuperstarModal } from '@/games/mario-party-quiz/components/SuperstarModal';
import { SetupScreen } from '@/games/mario-party-quiz/components/SetupScreen';
import { ThemedBackdrop } from '@/games/mario-party-quiz/components/ThemedBackdrop';
import { CustomizerModal } from '@/games/mario-party-quiz/components/CustomizerModal';
import { ExportPdfModal } from '@/shared/components/ExportPdfModal';
import { THEME_UI } from '@/shared/themeMeta';
import { ClassicRoundModal } from './components/ClassicRoundModal';
import { ClassicRulebookModal } from './components/ClassicRulebookModal';
import { MysteryBlocksMiniGame } from './components/MysteryBlocksMiniGame';
import { SuperMushroomMiniGame } from './components/SuperMushroomMiniGame';
import { RoundOverOverlay } from './components/RoundOverOverlay';
import { useAuth } from '@/shared/context/AuthContext';
import { useStageScale } from '@/shared/hooks/useStageScale';
import { BlockState, GameQuestion, QuestionType, RewardCard, RewardCardActionOptions, Team } from '@/shared/types';
import { loadShowCatchUpNote, persistShowCatchUpNote } from '@/games/mario-party-quiz/data/rewards';
import { loadClassicTestGame, persistClassicTestGame } from './data/classicRewards';
import {
  loadClassicLessonGoal,
  persistClassicLessonGoal,
  resetClassicLessonGoal,
} from './data/classicLesson';
import { legacySlashesToMarks } from '@/shared/markedPrompt';
import { EngineEffect, afterPaint, playEngineSound } from '@/shared/engineFx';
import { bgm } from '@/shared/utils/bgm';
import { preloadRevealArt } from '@/games/mario-party-quiz/data/revealArt';
import {
  createClassicState,
  reduceClassic,
  classicActiveTeam,
  classicOpenedCount,
  classicBoardCleared,
  ClassicEvent,
} from './engine';
import type { MysteryBlockOutcome, SuperMushroomOffer } from './engine';
import {
  clearPreparedShufflePlan,
  createGameBlocks,
  getDeckLength,
  getSavedWorkingDeck,
  isAutoShuffleEnabled,
  loadPreparedShufflePlan,
  makeBlankQuestion,
  TOTAL_BLOCKS,
} from '@/games/mario-party-quiz/createBlocks';

export const MARIO_BLAST_CLASSIC_MODULE = 'mario-blast-classic' as const;

export interface MarioBlastClassicProps {
  onExitToLauncher: () => void;
  soundEnabled: boolean;
  onToggleSound: () => void;
  /** Open straight into the Question Studio (launcher "Studio" button). */
  initialOpenStudio?: boolean;
}

const CLASSIC_THEME = 'classic' as const;

export function MarioBlastClassic({
  onExitToLauncher,
  soundEnabled,
  onToggleSound,
  initialOpenStudio = false,
}: MarioBlastClassicProps) {
  const { user, isLoggedIn, saveQuestionsCloud, loadQuestionsCloud } = useAuth();
  const theme = CLASSIC_THEME;
  const [state, setState] = useState(() => createClassicState(createGameBlocks(theme), loadClassicTestGame()));
  const [showCatchUpNote, setShowCatchUpNote] = useState(loadShowCatchUpNote);
  const [isRulesModalOpen, setIsRulesModalOpen] = useState(false);
  const [isCustomizerOpen, setIsCustomizerOpen] = useState(initialOpenStudio);
  const [isBoardExportPdfOpen, setIsBoardExportPdfOpen] = useState(false);
  const [shuffleStateVersion, setShuffleStateVersion] = useState(0);
  const bumpShuffleState = useCallback(() => setShuffleStateVersion(v => v + 1), []);
  const handleOpenBoardPdf = useCallback(() => setIsBoardExportPdfOpen(true), []);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [lessonGoal, setLessonGoal] = useState(loadClassicLessonGoal);
  // Game screens scale as a 16:9 stage; the Studio keeps normal desktop sizing
  useStageScale(!isCustomizerOpen);
  const [isReviewingRound, setIsReviewingRound] = useState(false);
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
          setState(prev => reduceClassic(prev, { type: 'DECLARE_SUPERSTAR' }).state);
        }, effect.ms);
      }
    }
  }, [showToast]);

  const dispatch = useCallback((event: ClassicEvent) => {
    setState(prev => {
      const result = reduceClassic(prev, event);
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
      loadQuestionsCloud(theme)
        .then(cloud => {
          if (cloud && cloud.questions.length > 0) {
            dispatch({
              type: 'SET_BLOCKS',
              blocks: createGameBlocks(theme, cloud.questions),
              toast: `☁️ Synced ${cloud.questions.length} custom questions from Firestore!`,
            });
          }
          if (cloud?.lessonGoal?.trim()) {
            setLessonGoal(cloud.lessonGoal.trim());
            persistClassicLessonGoal(cloud.lessonGoal);
          }
        })
        .catch(() => {});
    }
  }, [isLoggedIn, user?.uid, theme, dispatch]);

  const {
    view, teams, currentTeamIndex, blocks, selectedBlockId, slots, drawnTeamIds, passedTeamIds,
    selectedAnsweringTeamId, pendingCard, mysteryOutcomes, mushroomOffers, roundOverReason, testMode,
  } = state;
  const activeTeam = classicActiveTeam(state);
  const openedBlocksCount = classicOpenedCount(state);
  const boardCleared = classicBoardCleared(state);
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
  // Bolt Performance Optimization: Memoize answering team, remaining cards, and selected block
  // lookups to eliminate linear array scans (.find and .filter) on every render tick or UI state update.
  const answeringTeam = useMemo(() => {
    return teams.find(t => t.id === selectedAnsweringTeamId) || activeTeam;
  }, [teams, selectedAnsweringTeamId, activeTeam]);

  const cardsRemaining = useMemo(() => {
    return slots.filter(s => !s.claimedByTeamId).length;
  }, [slots]);

  const selectedBlock = useMemo(() => {
    if (selectedBlockId === null) return undefined;
    return blocks.find(b => b.id === selectedBlockId);
  }, [blocks, selectedBlockId]);

  const selectedQuestion = selectedBlock?.question;

  const persistQuestions = (updatedBlocks: typeof blocks) => {
    const rawQuestions = updatedBlocks.map(b => b.question);
    try {
      localStorage.setItem(`mp_custom_blocks_v5_${theme}`, JSON.stringify(rawQuestions));
    } catch {
      // ignore
    }
    if (isLoggedIn && user) {
      saveQuestionsCloud(theme, rawQuestions, { lessonGoal }).catch(() => {});
    }
  };

  const handleStartGame = (configuredTeams: Team[]) => {
    void bgm.playOnHostGesture();
    dispatch({ type: 'START', teams: configuredTeams, blocks: createGameBlocks(theme, undefined, true) });
  };

  const handleToggleTestGame = useCallback(() => {
    const next = !testMode;
    persistClassicTestGame(next);
    dispatch({ type: 'SET_TEST_MODE', on: next });
  }, [dispatch, testMode]);

  const handleLessonGoalChange = (goal: string) => {
    setLessonGoal(goal);
    persistClassicLessonGoal(goal);
  };

  const commitLessonGoal = (goal: string) => {
    const next = goal.trim();
    setLessonGoal(next);
    persistClassicLessonGoal(next);
    if (isLoggedIn && user) {
      saveQuestionsCloud(theme, blocks.map(b => b.question), { lessonGoal: next }).catch(() => {});
    }
  };

  const handleUpdateBlockQuestion = (blockId: number, updatedQuestion: GameQuestion) => {
    dispatch({ type: 'UPDATE_QUESTION', blockId, question: updatedQuestion });
    const sanitized: GameQuestion = {
      ...updatedQuestion,
      rewardCoins: updatedQuestion.type === 'mystery_card' ? 0 : Math.max(0, Number(updatedQuestion.rewardCoins) || 0),
    };
    persistQuestions(blocks.map(b => (b.id === blockId ? { ...b, question: sanitized } : b)));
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

  const handleResetAllQuestions = () => {
    handleActiveBankChange(undefined, undefined);
    try {
      localStorage.removeItem(`mp_custom_blocks_v5_${theme}`);
    } catch {
      // ignore
    }
    const defaultBlocks = createGameBlocks(theme);
    dispatch({
      type: 'SET_BLOCKS',
      blocks: defaultBlocks,
      toast: `🔄 Restored the default Have You Ever lesson (${defaultBlocks.length} prompts)!`,
    });
    setLessonGoal(resetClassicLessonGoal());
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
    persistClassicLessonGoal('');
    persistQuestions(newBlocks);
  };

  const handleReorderBlocks = useCallback((newBlocks: BlockState[]) => {
    dispatch({
      type: 'SET_BLOCKS',
      blocks: newBlocks,
    });
    persistQuestions(newBlocks);
  }, [dispatch, persistQuestions]);

  const handleApplyQuestionBank = useCallback((questions: GameQuestion[], goal: string, name: string, bankId?: string) => {
    handleActiveBankChange(bankId, name);
    const nextGoal = goal.trim();
    const normalized = questions.map(question => ({
      ...question,
      title: legacySlashesToMarks(question.title),
    }));
    setLessonGoal(nextGoal);
    persistClassicLessonGoal(nextGoal);
    const next = createGameBlocks(theme, normalized);
    dispatch({
      type: 'SET_BLOCKS',
      blocks: next,
      toast: `📚 ${name}`,
    });
    try {
      localStorage.setItem(`mp_custom_blocks_v5_${theme}`, JSON.stringify(next.map(block => block.question)));
    } catch {
      // ignore
    }
    if (isLoggedIn && user) {
      saveQuestionsCloud(theme, next.map(block => block.question), { lessonGoal: nextGoal }).catch(() => {});
    }
  }, [dispatch, handleActiveBankChange, isLoggedIn, saveQuestionsCloud, theme, user]);

  const handleManualSync = useCallback(async () => {
    if (!isLoggedIn) {
      showToast('ℹ️ Sign in with Google to sync questions to the cloud.');
      return false;
    }
    const success = await saveQuestionsCloud(theme, blocks.map(b => b.question), { lessonGoal });
    showToast(success ? '☁️ Questions backed up to Firestore!' : '⚠️ Could not sync to Firestore.');
    return success;
  }, [isLoggedIn, saveQuestionsCloud, blocks, lessonGoal, showToast]);

  const handleManualLoad = useCallback(async () => {
    if (!isLoggedIn) {
      showToast('ℹ️ Sign in with Google to load your cloud questions.');
      return false;
    }
    const cloud = await loadQuestionsCloud(theme);
    if (cloud && cloud.questions.length > 0) {
      const next = createGameBlocks(theme, cloud.questions);
      dispatch({ type: 'SET_BLOCKS', blocks: next, toast: `☁️ Loaded ${cloud.questions.length} custom questions!` });
      persistQuestions(next);
      if (cloud.lessonGoal?.trim()) {
        setLessonGoal(cloud.lessonGoal.trim());
        persistClassicLessonGoal(cloud.lessonGoal);
      }
      return true;
    }
    showToast('ℹ️ No custom Classic questions found in Firestore.');
    return false;
  }, [isLoggedIn, loadQuestionsCloud, dispatch, showToast]);

  const handleRewardResolved = useCallback((card: RewardCard, options?: RewardCardActionOptions) => {
    dispatch({ type: 'RESOLVE_CARD', card, options });
  }, [dispatch]);

  const handleOpenRules = useCallback(() => setIsRulesModalOpen(true), []);
  const handleOpenCustomizer = useCallback(() => setIsCustomizerOpen(true), []);
  const handleDeclareWinner = useCallback(() => dispatch({ type: 'DECLARE_SUPERSTAR' }), [dispatch]);
  const handleResetGame = useCallback(() => dispatch({ type: 'RESTART_SETUP' }), [dispatch]);
  const handleShuffleBoard = useCallback(() => {
    clearPreparedShufflePlan(theme);
    bumpShuffleState();
    const shuffled = createGameBlocks(theme, blocks.map(b => b.question), 'force');
    dispatch({
      type: 'SET_BLOCKS',
      blocks: shuffled,
      playShuffle: true,
      toast: `🎲 All ${shuffled.length} prompts reshuffled!`,
    });
  }, [dispatch, blocks, bumpShuffleState]);
  const handleNextTurn = useCallback(() => dispatch({ type: 'PASS_TURN' }), [dispatch]);
  const handleSelectTeamTurn = useCallback((idx: number) => {
    dispatch({ type: 'SELECT_TEAM_TURN', teamIndex: idx });
  }, [dispatch]);
  const handleAdjustCoins = useCallback((teamId: string, delta: number) => {
    dispatch({ type: 'ADJUST_COINS', teamId, delta });
  }, [dispatch]);
  const handleSelectBlock = useCallback((blockId: number) => {
    dispatch({ type: 'SELECT_BLOCK', blockId });
  }, [dispatch]);
  const handleSelectAnsweringTeam = useCallback((teamId: string) => {
    dispatch({ type: 'SELECT_ANSWERING_TEAM', teamId });
  }, [dispatch]);
  const handleTogglePassTeam = useCallback((teamId: string) => {
    dispatch({ type: 'TOGGLE_PASS_TEAM', teamId });
  }, [dispatch]);
  const handlePickSlot = useCallback((slotIndex: number) => {
    dispatch({ type: 'PICK_SLOT', slotIndex });
  }, [dispatch]);
  const handleEndRound = useCallback(() => dispatch({ type: 'END_ROUND', reason: 'host' }), [dispatch]);
  const handlePauseRound = useCallback(() => dispatch({ type: 'PAUSE_ROUND' }), [dispatch]);
  const handleCancelEmptyRound =useCallback(() => dispatch({ type: 'CANCEL_EMPTY_ROUND' }), [dispatch]);
  const handleSkipCardAction = useCallback(() => dispatch({ type: 'SKIP_CARD_ACTION' }), [dispatch]);
  const handleResolveMystery = useCallback((outcome: MysteryBlockOutcome) => {
    dispatch({ type: 'RESOLVE_MYSTERY', outcome });
  }, [dispatch]);
  const handleResolveMushroom = useCallback((coins: SuperMushroomOffer) => {
    dispatch({ type: 'RESOLVE_MUSHROOM', coins });
  }, [dispatch]);
  const handleContinueRoundOver = useCallback(() => {
    setIsReviewingRound(false);
    dispatch({ type: 'CONTINUE_ROUND_OVER' });
  }, [dispatch]);
  const handleCloseSuperstar = useCallback(() => dispatch({ type: 'CLOSE_SUPERSTAR' }), [dispatch]);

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
            className="fixed bottom-6 sm:bottom-8 inset-x-0 mx-auto w-fit max-w-lg z-50 px-5 py-3 rounded-2xl bg-slate-900/95 border-2 border-yellow-400/80 shadow-[0_10px_30px_rgba(0,0,0,0.8)] text-yellow-300 font-bold text-xs sm:text-sm pointer-events-none"
          >
            {toastMessage}
          </motion.div>
        )}
      </AnimatePresence>

      <div className="relative z-10 flex-1 flex flex-col min-h-0">
        {view === 'setup' && (
          <SetupScreen
            theme={theme}
            lessonGoal={lessonGoal}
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

        {view === 'board' && activeTeam && (
          <div className="flex-1 flex flex-col min-h-0">
            <HeaderNav
              theme={theme}
              currentTeam={activeTeam}
              teams={teams}
              soundEnabled={soundEnabled}
              onToggleSound={onToggleSound}
              showCatchUpNote={showCatchUpNote}
              onToggleCatchUpNote={handleToggleCatchUpNote}
              onOpenRules={handleOpenRules}
              onOpenCustomizer={handleOpenCustomizer}
              onDeclareWinner={handleDeclareWinner}
              onResetGame={handleResetGame}
              onExitToLauncher={onExitToLauncher}
              onShuffleBoard={handleShuffleBoard}
              onExportPdf={handleOpenBoardPdf}
              onNextTurn={handleNextTurn}
              openedCount={openedBlocksCount}
              totalBlocks={blocks.length || TOTAL_BLOCKS}
              isGameOver={boardCleared}
              onManualSync={handleManualSync}
              onManualLoad={handleManualLoad}
            />
            <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden">
              {teams.length <= 4 ? (
                <TeamSidebar
                  teams={teams}
                  currentTeamIndex={currentTeamIndex}
                  onSelectTeamTurn={handleSelectTeamTurn}
                  onAdjustCoins={handleAdjustCoins}
                />
              ) : (
                <TeamSidebar
                  teams={teams.slice(0, 4)}
                  allTeams={teams}
                  startIndex={0}
                  side="left"
                  currentTeamIndex={currentTeamIndex}
                  onSelectTeamTurn={handleSelectTeamTurn}
                  onAdjustCoins={handleAdjustCoins}
                />
              )}
              <main className="flex-1 min-h-0 flex flex-col overflow-hidden">
                <GameBoard
                  blocks={blocks}
                  teams={teams}
                  onSelectBlock={handleSelectBlock}
                  isGameOver={boardCleared}
                  onOpenLeaderboard={handleDeclareWinner}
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
                  onSelectTeamTurn={handleSelectTeamTurn}
                  onAdjustCoins={handleAdjustCoins}
                />
              )}
            </div>
          </div>
        )}
      </div>

      <AnimatePresence>
        {selectedQuestion && (
          <ClassicRoundModal
            question={selectedQuestion}
            lessonGoal={lessonGoal.trim()}
            pickingTeam={activeTeam!}
            teams={teams}
            slots={slots}
            drawnTeamIds={drawnTeamIds}
            passedTeamIds={passedTeamIds}
            selectedTeamId={selectedAnsweringTeamId}
            cardsRemaining={cardsRemaining}
            onSelectTeam={handleSelectAnsweringTeam}
            onTogglePassTeam={handleTogglePassTeam}
            onAdjustCoins={handleAdjustCoins}
            onPickSlot={handlePickSlot}
            onEndRound={handleEndRound}
            onCancelIfEmpty={handleCancelEmptyRound}
            onBack={handlePauseRound}
            testGame={testMode}
            isRoundOver={Boolean(roundOverReason)}
            roundOverReason={roundOverReason}
            onFinishRound={handleContinueRoundOver}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {pendingCard && answeringTeam && (
          <RewardRouletteModal
            key={pendingCard.id}
            cards={[pendingCard]}
            currentTeam={answeringTeam}
            teams={teams}
            theme="classic"
            startInReveal
            zIndexClass="z-[60]"
            onCardSelected={handleRewardResolved}
            onClose={() => {}}
            onSkipAction={handleSkipCardAction}
            showCatchUpNote={showCatchUpNote}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {mysteryOutcomes && answeringTeam && (
          <MysteryBlocksMiniGame
            currentTeam={answeringTeam}
            outcomes={mysteryOutcomes}
            onResolved={handleResolveMystery}
            testMode={testMode}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {mushroomOffers && answeringTeam && (
          <SuperMushroomMiniGame
            currentTeam={answeringTeam}
            offers={mushroomOffers}
            onResolved={handleResolveMushroom}
            testMode={testMode}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {roundOverReason && !selectedQuestion && (
          <RoundOverOverlay
            reason={roundOverReason}
            cardCount={slots.length}
            question={selectedQuestion}
            lessonGoal={lessonGoal.trim()}
            onContinue={handleContinueRoundOver}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {isRulesModalOpen && <ClassicRulebookModal onClose={() => setIsRulesModalOpen(false)} />}
      </AnimatePresence>

      <AnimatePresence>
        {isCustomizerOpen && (
          <CustomizerModal
            theme={theme}
            blocks={blocks}
            onUpdateBlockQuestion={handleUpdateBlockQuestion}
            onResetAllQuestions={handleResetAllQuestions}
            onResizeBlocks={handleResizeBlocks}
            onCreateBlankDeck={handleCreateBlankDeck}
            onReorderBlocks={handleReorderBlocks}
            onSaveCloud={async () => { await handleManualSync(); }}
            onLoadCloud={async () => { await handleManualLoad(); }}
            onClose={() => setIsCustomizerOpen(false)}
            onBackToLauncher={onExitToLauncher}
            showCatchUpNote={showCatchUpNote}
            onToggleCatchUpNote={handleToggleCatchUpNote}
            lessonGoal={lessonGoal}
            onLessonGoalChange={handleLessonGoalChange}
            onLessonGoalCommit={commitLessonGoal}
            testGame={testMode}
            onToggleTestGame={handleToggleTestGame}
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
            onRestart={handleResetGame}
            onClose={handleCloseSuperstar}
            onExitToLauncher={onExitToLauncher}
          />
        )}
      </AnimatePresence>
    </div>
  );
}
