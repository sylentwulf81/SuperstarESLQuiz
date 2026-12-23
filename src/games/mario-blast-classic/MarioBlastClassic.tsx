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
import { useStageScale } from '@/shared/hooks/useStageScale';
import { BlockState, CharacterThemeId, DeckFormat, GameQuestion, RewardCard, RewardCardActionOptions, Team } from '@/shared/types';
import { loadShowCatchUpNote, persistShowCatchUpNote } from '@/games/mario-party-quiz/data/rewards';
import { loadClassicTestGame, persistClassicTestGame } from './data/classicRewards';
import { useUniversalDeck } from '@/shared/decks/useUniversalDeck';
import { logGameSession } from '@/shared/profile/profileStore';
import { EngineEffect, afterPaint, playEngineSound } from '@/shared/engineFx';
import { bgm } from '@/shared/utils/bgm';
import { preloadRevealArt, themeCardText, getMysteryTheme } from '@/games/mario-party-quiz/data/revealArt';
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
  isAutoShuffleEnabled,
  loadPreparedShufflePlan,
  TOTAL_BLOCKS,
} from '@/games/mario-party-quiz/createBlocks';

export const MARIO_BLAST_CLASSIC_MODULE = 'mario-blast-classic' as const;

export interface MarioBlastClassicProps {
  characterTheme?: CharacterThemeId;
  onBackToConfigure?: () => void;
  onExitToLauncher: () => void;
  onLaunchActivity?: (format: DeckFormat) => void;
  soundEnabled: boolean;
  onToggleSound: () => void;
  /** Open straight into the Question Studio (launcher "Studio" button). */
  initialOpenStudio?: boolean;
}

const CLASSIC_THEME = 'classic' as const;

export function MarioBlastClassic({
  characterTheme = 'default',
  onBackToConfigure,
  onExitToLauncher,
  onLaunchActivity,
  soundEnabled,
  onToggleSound,
  initialOpenStudio = false,
}: MarioBlastClassicProps) {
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
      if (effect.kind === 'toast') showToast(themeCardText(effect.message, characterTheme));
      if (effect.kind === 'scheduleSuperstar') {
        window.setTimeout(() => {
          setState(prev => reduceClassic(prev, { type: 'DECLARE_SUPERSTAR' }).state);
        }, effect.ms);
      }
    }
  }, [showToast, characterTheme]);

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
    preloadRevealArt(characterTheme);
    return () => {
      bgm.pause();
    };
  }, [characterTheme]);

  const {
    view, teams, currentTeamIndex, blocks, selectedBlockId, slots, drawnTeamIds, passedTeamIds,
    selectedAnsweringTeamId, pendingCard, mysteryOutcomes, mushroomOffers, roundOverReason, testMode,
  } = state;

  const onReplaceBlocks = useCallback(
    (nextBlocks: BlockState[], toastMsg?: string) => {
      dispatch({ type: 'SET_BLOCKS', blocks: nextBlocks, toast: toastMsg });
    },
    [dispatch]
  );

  const onUpdateBlock = useCallback(
    (blockId: number, question: GameQuestion) => {
      dispatch({ type: 'UPDATE_QUESTION', blockId, question });
    },
    [dispatch]
  );

  const deck = useUniversalDeck({
    theme,
    blocks,
    isStudioOpen: isCustomizerOpen,
    isLiveGame: view === 'board' || view === 'superstar',
    onReplaceBlocks,
    onUpdateBlock,
    showToast,
  });

  // Silently log completed Classic game sessions to the local Teacher Profile
  const loggedGameRef = useRef(false);
  useEffect(() => {
    if (view === 'superstar' && !loggedGameRef.current && teams.length > 0) {
      loggedGameRef.current = true;
      const winner = [...teams].sort((a, b) => b.coins - a.coins)[0];
      logGameSession({
        gameId: 'super_quiz_classic',
        deckName: deck.activeBankName || 'Built-in deck',
        teamCount: teams.length,
        winningTeam: winner?.name,
      });
    } else if (view !== 'superstar') {
      loggedGameRef.current = false;
    }
  }, [view, teams, deck.activeBankName]);

  const activeTeam = classicActiveTeam(state);
  const openedBlocksCount = classicOpenedCount(state);
  const boardCleared = classicBoardCleared(state);
  const autoShuffleOn = useMemo(
    () => isAutoShuffleEnabled(theme),
    [theme, isCustomizerOpen, shuffleStateVersion]
  );
  const hasPreparedShuffle = useMemo(() => {
    if (!autoShuffleOn) return false;
    return loadPreparedShufflePlan(theme, deck.workingQuestionsRef.current) !== null;
  }, [theme, blocks, isCustomizerOpen, shuffleStateVersion, autoShuffleOn, deck.workingQuestionsRef]);
  const handleClearPreparedShuffle = useCallback(() => {
    clearPreparedShufflePlan(theme, deck.workingQuestionsRef.current);
    bumpShuffleState();
  }, [theme, bumpShuffleState, deck.workingQuestionsRef]);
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

  const handleStartGame = (configuredTeams: Team[]) => {
    void bgm.playOnHostGesture();
    dispatch({ type: 'START', teams: configuredTeams, blocks: deck.getStartBlocks() });
  };

  const handleToggleTestGame = useCallback(() => {
    const next = !testMode;
    persistClassicTestGame(next);
    dispatch({ type: 'SET_TEST_MODE', on: next });
  }, [dispatch, testMode]);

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
  const handleResolveMystery = useCallback((outcome: MysteryBlockOutcome, recipientTeamId?: string) => {
    const { bust } = getMysteryTheme(characterTheme);
    dispatch({ type: 'RESOLVE_MYSTERY', outcome, recipientTeamId, bustLabel: `${bust.emoji} ${bust.name}!` });
  }, [dispatch, characterTheme]);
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
            className={`fixed bottom-6 sm:bottom-8 inset-x-0 mx-auto w-fit max-w-lg z-50 px-5 py-3 rounded-2xl border-2 shadow-[0_10px_30px_rgba(0,0,0,0.8)] font-bold text-xs sm:text-sm pointer-events-none ${
              /round over/i.test(toastMessage)
                ? 'bg-red-600 border-red-200 text-white'
                : 'bg-slate-900/95 border-yellow-400/80 text-yellow-300'
            }`}
          >
            {toastMessage}
          </motion.div>
        )}
      </AnimatePresence>

      <div className="relative z-10 flex-1 flex flex-col min-h-0">
        {view === 'setup' && (
          <SetupScreen
            theme={theme}
            mode="classic"
            characterTheme={characterTheme}
            deckName={deck.activeBankName}
            lessonGoal={deck.lessonGoal}
            onStartGame={handleStartGame}
            onOpenRules={() => setIsRulesModalOpen(true)}
            onOpenStudio={() => setIsCustomizerOpen(true)}
            onBackToConfigure={onBackToConfigure}
            onBackToLauncher={onExitToLauncher}
            deckLength={deck.deckLength}
            isShuffleEnabled={autoShuffleOn}
            hasPreparedShuffle={hasPreparedShuffle}
            onClearPreparedShuffle={handleClearPreparedShuffle}
          />
        )}

        {(view === 'board' || view === 'superstar') && activeTeam && (
          <div className="flex-1 flex flex-col min-h-0">
            <HeaderNav
              theme={theme}
              mode="classic"
              characterTheme={characterTheme}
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
              onManualSync={deck.handleManualSync}
              onManualLoad={deck.handleManualLoad}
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
            lessonGoal={deck.lessonGoal.trim()}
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
            mode="classic"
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
            teams={teams}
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
            lessonGoal={deck.lessonGoal.trim()}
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
            mode="classic"
            blocks={blocks}
            onUpdateBlockQuestion={deck.handleUpdateBlockQuestion}
            onResetAllQuestions={deck.handleResetAllQuestions}
            onResizeBlocks={deck.handleResizeBlocks}
            onCreateBlankDeck={deck.handleCreateBlankDeck}
            onReorderBlocks={deck.handleReorderBlocks}
            onSaveCloud={async () => { await deck.handleManualSync(); }}
            onLoadCloud={async () => { await deck.handleManualLoad(); }}
            onClose={() => setIsCustomizerOpen(false)}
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
            isLiveGame={view === 'board' || view === 'superstar'}
            onPreparedShuffleChange={bumpShuffleState}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {isBoardExportPdfOpen && (
          <ExportPdfModal
            questions={blocks.map(b => b.question)}
            deckName={deck.activeBankName || 'Super Quiz Adventure'}
            lessonGoal={deck.lessonGoal}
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
