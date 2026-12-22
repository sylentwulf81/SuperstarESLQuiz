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
import { useStageScale } from '@/shared/hooks/useStageScale';
import { GameQuestion, RewardCard, GameTheme, CharacterThemeId, DeckFormat, RewardCardActionOptions, Team, BlockState, UNIFIED_MARIO_DECK_THEME } from '@/shared/types';
import { loadShowCatchUpNote, persistShowCatchUpNote } from './data/rewards';
import { useUniversalDeck } from '@/shared/decks/useUniversalDeck';
import { logGameSession } from '@/shared/profile/profileStore';
import { EngineEffect, afterPaint, playEngineSound } from '@/shared/engineFx';
import { bgm } from '@/shared/utils/bgm';
import { preloadRevealArt, themeCardText } from '@/games/mario-party-quiz/data/revealArt';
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
  isAutoShuffleEnabled,
  loadPreparedShufflePlan,
  TOTAL_BLOCKS,
} from './createBlocks';

export { TOTAL_BLOCKS };

export interface MarioPartyQuizProps {
  /** Seasonal board editions only; Classic runs in its own module (MarioBlastClassic). */
  initialTheme?: Exclude<GameTheme, 'classic'>;
  characterTheme?: CharacterThemeId;
  onBackToConfigure?: () => void;
  onExitToLauncher: () => void;
  onLaunchActivity?: (format: DeckFormat) => void;
  soundEnabled: boolean;
  onToggleSound: () => void;
}

export function MarioPartyQuiz({
  initialTheme = 'summer',
  characterTheme = 'default',
  onBackToConfigure,
  onExitToLauncher,
  onLaunchActivity,
  soundEnabled,
  onToggleSound,
}: MarioPartyQuizProps) {
  const theme = UNIFIED_MARIO_DECK_THEME;
  const [state, setState] = useState(() => createTurnBasedState(createGameBlocks(theme)));
  const [showCatchUpNote, setShowCatchUpNote] = useState(loadShowCatchUpNote);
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
      if (effect.kind === 'toast') showToast(themeCardText(effect.message, characterTheme));
      if (effect.kind === 'scheduleSuperstar') {
        window.setTimeout(() => {
          setState(prev => reduceTurnBased(prev, { type: 'DECLARE_SUPERSTAR' }).state);
        }, effect.ms);
      }
    }
  }, [showToast, characterTheme]);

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
    preloadRevealArt(characterTheme);
    return () => {
      bgm.pause();
    };
  }, [characterTheme]);

  const { teams, blocks, selectedBlockId, rouletteCards, blueShellNotice, view, currentTeamIndex } = state;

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

  // Silently log completed Blast game sessions to the local Teacher Profile
  const loggedGameRef = useRef(false);
  useEffect(() => {
    if (view === 'superstar' && !loggedGameRef.current && teams.length > 0) {
      loggedGameRef.current = true;
      const winner = [...teams].sort((a, b) => b.coins - a.coins)[0];
      logGameSession({
        gameId: 'super_quiz_blast',
        deckName: deck.activeBankName || 'Built-in deck',
        teamCount: teams.length,
        winningTeam: winner?.name,
      });
    } else if (view !== 'superstar') {
      loggedGameRef.current = false;
    }
  }, [view, teams, deck.activeBankName]);

  const activeTeam = activeTeamOf(state);
  const openedBlocksCount = openedBlockCount(state);
  const boardCleared = isBoardCleared(state);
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

  const handleStartGame = (configuredTeams: Team[]) => {
    void bgm.playOnHostGesture();
    dispatch({
      type: 'START',
      teams: configuredTeams,
      blocks: deck.getStartBlocks(),
    });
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
      <ThemedBackdrop theme="classic" />
      <AmbientParticles theme="classic" />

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
            mode="blast"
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

        {(view === 'board' || view === 'superstar') && (
          <div className="flex-1 flex flex-col min-h-0">
            <HeaderNav
              theme={theme}
              mode="blast"
              characterTheme={characterTheme}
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
              onManualSync={deck.handleManualSync}
              onManualLoad={deck.handleManualLoad}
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
            lessonGoal={deck.lessonGoal}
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
            mode="blast"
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
            mode="blast"
            blocks={blocks}
            onUpdateBlockQuestion={deck.handleUpdateBlockQuestion}
            onReorderBlocks={deck.handleReorderBlocks}
            onResetAllQuestions={deck.handleResetAllQuestions}
            onResizeBlocks={deck.handleResizeBlocks}
            onCreateBlankDeck={deck.handleCreateBlankDeck}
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
