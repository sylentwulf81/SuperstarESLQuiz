import React, { useCallback, useMemo, useRef, useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { BlockState, DeckFormat, GameQuestion, GameTheme } from '@/shared/types';
import { useUniversalDeck } from '@/shared/decks/useUniversalDeck';
import { logGameSession } from '@/shared/profile/profileStore';
import { createGameBlocks } from '@/games/mario-party-quiz/createBlocks';
import { CustomizerModal } from '@/games/mario-party-quiz/components/CustomizerModal';
import { InvasionTeam, factionOf } from './data/factions';
import { US_STATE_PATHS } from './data/usStatePaths';
import { buildStateQuestionAssignments } from './data/invasionQuestions';
import { InvasionSetup } from './components/InvasionSetup';
import { UsaMap } from './components/UsaMap';
import { InvasionHeader } from './components/InvasionHeader';
import { InvasionQuestionModal } from './components/InvasionQuestionModal';
import { InvasionRulebookModal } from './components/InvasionRulebookModal';
import { InvasionVictoryModal } from './components/InvasionVictoryModal';
import { InvasionCinematic } from './components/InvasionCinematic';
import { ENDING_SCENES, INTRO_SCENES } from './data/cinematicScenes';
import { EngineEffect, afterPaint, playEngineSound } from '@/shared/engineFx';
import { bgm } from '@/shared/utils/bgm';
import { useStageScale } from '@/shared/hooks/useStageScale';
import {
  createMapTakeoverState,
  reduceMapTakeover,
  stateCounts,
  capturedCount,
  MapTakeoverEvent,
} from './engine';

export const ALIEN_INVASION_MODULE = 'alien-invasion' as const;
const INVASION_DECK_THEME: GameTheme = 'alien_invasion';

export interface AlienInvasionProps {
  onExitToLauncher: () => void;
  onLaunchActivity?: (format: DeckFormat) => void;
  soundEnabled: boolean;
  onToggleSound: () => void;
}

export function AlienInvasion({
  onExitToLauncher,
  onLaunchActivity,
  soundEnabled,
  onToggleSound,
}: AlienInvasionProps) {
  const [state, setState] = useState(createMapTakeoverState);
  const [blocks, setBlocks] = useState<BlockState[]>(() => createGameBlocks(INVASION_DECK_THEME));
  const [isRulesOpen, setIsRulesOpen] = useState(false);
  const [isStudioOpen, setIsStudioOpen] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const initialAssignments = useMemo(() => buildStateQuestionAssignments(blocks), []);
  const [stateQuestions, setStateQuestions] = useState<Record<string, GameQuestion>>(
    () => initialAssignments.stateMap
  );

  const pendingEffectsRef = useRef<EngineEffect[]>([]);
  const questionPoolRef = useRef<GameQuestion[]>(initialAssignments.fallbackPool);
  const questionCursorRef = useRef<number>(
    US_STATE_PATHS.length % Math.max(1, initialAssignments.fallbackPool.length)
  );
  const stateRef = useRef(state);
  stateRef.current = state;

  useStageScale(!isStudioOpen);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    window.setTimeout(() => {
      setToastMessage(prev => (prev === msg ? null : prev));
    }, 4500);
  }, []);

  const refreshPoolFromBlocks = useCallback((nextBlocks: BlockState[]) => {
    const { stateMap, fallbackPool } = buildStateQuestionAssignments(nextBlocks);
    questionPoolRef.current = fallbackPool;
    setStateQuestions(stateMap);
    questionCursorRef.current = US_STATE_PATHS.length % Math.max(1, fallbackPool.length);
  }, []);

  const onReplaceBlocks = useCallback(
    (nextBlocks: BlockState[], toastMsg?: string) => {
      setBlocks(nextBlocks);
      refreshPoolFromBlocks(nextBlocks);
      if (toastMsg) showToast(toastMsg);
    },
    [refreshPoolFromBlocks, showToast]
  );

  const onUpdateBlock = useCallback((blockId: number, question: GameQuestion) => {
    setBlocks(prev => {
      const next = prev.map(b => (b.id === blockId ? { ...b, question } : b));
      refreshPoolFromBlocks(next);
      return next;
    });
  }, [refreshPoolFromBlocks]);

  const deck = useUniversalDeck({
    theme: INVASION_DECK_THEME,
    blocks,
    isStudioOpen,
    isLiveGame: state.view === 'board',
    onReplaceBlocks,
    onUpdateBlock,
    showToast,
  });

  const runEffects = useCallback((effects: EngineEffect[]) => {
    for (const effect of effects) {
      if (effect.kind === 'sound') playEngineSound(effect.sound);
      if (effect.kind === 'clearPulse') {
        window.setTimeout(() => {
          setState(prev => reduceMapTakeover(prev, { type: 'CLEAR_PULSE', stateId: effect.stateId }).state);
        }, effect.ms);
      }
    }
  }, []);

  useEffect(() => {
    bgm.pause();
    return () => {
      bgm.pause();
    };
  }, []);

  const dispatch = useCallback((event: MapTakeoverEvent) => {
    setState(prev => {
      const result = reduceMapTakeover(prev, event);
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

  const { view, teams, owners, selectedStateId, pulseId, isVictoryOpen, isEndingOpen } = state;

  const counts = useMemo(() => stateCounts(state), [state.teams, state.owners]);
  const captured = useMemo(() => capturedCount(state), [state.owners]);

  const winnerFactionId = useMemo(() => {
    const sorted = [...teams].sort((a, b) => (counts[b.id] ?? 0) - (counts[a.id] ?? 0));
    return sorted[0] ? factionOf(sorted[0]).id : 'aliens';
  }, [counts, teams]);

  // Silently log completed Invade the USA sessions to the local Teacher Profile
  const loggedGameRef = useRef(false);
  useEffect(() => {
    if (isVictoryOpen && !loggedGameRef.current && teams.length > 0) {
      loggedGameRef.current = true;
      const sorted = [...teams].sort((a, b) => (counts[b.id] ?? 0) - (counts[a.id] ?? 0));
      logGameSession({
        gameId: 'alien_invasion',
        deckName: deck.activeBankName || 'Built-in 50-state deck',
        teamCount: teams.length,
        winningTeam: sorted[0]?.name,
      });
    } else if (!isVictoryOpen) {
      loggedGameRef.current = false;
    }
  }, [isVictoryOpen, teams, counts, deck.activeBankName]);

  const handleStartGame = useCallback((nextTeams: InvasionTeam[]) => {
    void bgm.playOnHostGesture();
    const startBlocks = deck.getStartBlocks();
    setBlocks(startBlocks);
    refreshPoolFromBlocks(startBlocks);
    dispatch({ type: 'START', teams: nextTeams });
  }, [deck, refreshPoolFromBlocks, dispatch]);

  const handleSelectState = useCallback((stateId: string) => {
    const isStealAttempt = Boolean(stateRef.current.owners[stateId]);
    if (isStealAttempt && questionPoolRef.current.length > 0) {
      const pool = questionPoolRef.current;
      let nextQuestion = pool[questionCursorRef.current % pool.length];
      questionCursorRef.current = (questionCursorRef.current + 1) % pool.length;
      if (pool.length > 1 && nextQuestion === stateQuestions[stateId]) {
        nextQuestion = pool[questionCursorRef.current % pool.length];
        questionCursorRef.current = (questionCursorRef.current + 1) % pool.length;
      }
      setStateQuestions(prev => ({ ...prev, [stateId]: nextQuestion }));
    }
    dispatch({ type: 'SELECT_STATE', stateId });
  }, [dispatch, stateQuestions]);

  const handleOpenRules = useCallback(() => setIsRulesOpen(true), []);
  const handleOpenStudio = useCallback(() => setIsStudioOpen(true), []);
  const handleDeclareWinner = useCallback(() => dispatch({ type: 'DECLARE_WINNER' }), [dispatch]);
  const handleResetGame = useCallback(() => dispatch({ type: 'RESTART' }), [dispatch]);

  const selectedQuestion = selectedStateId
    ? stateQuestions[selectedStateId] ?? questionPoolRef.current[0] ?? null
    : null;

  return (
    <div className="h-dvh max-h-dvh overflow-hidden text-slate-100 flex flex-col relative bg-slate-950">
      <div className="fixed inset-0 pointer-events-none z-0 overflow-hidden">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_20%_10%,rgba(217,70,239,0.22),transparent_42%),radial-gradient(circle_at_80%_0%,rgba(34,211,238,0.16),transparent_38%),linear-gradient(#020617,#1e1b4b_55%,#020617)]" />
        <div
          className="absolute inset-0 opacity-40 bg-[radial-gradient(#fff_1px,transparent_1px)]"
          style={{ backgroundSize: '18px 18px' }}
        />
      </div>

      <AnimatePresence>
        {toastMessage && (
          <motion.div
            initial={{ opacity: 0, y: 30, scale: 0.9 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 20, scale: 0.9 }}
            className="fixed bottom-6 sm:bottom-8 inset-x-0 mx-auto w-fit max-w-lg z-[95] px-5 py-3 rounded-2xl bg-slate-900/95 border-2 border-fuchsia-400/80 shadow-[0_10px_30px_rgba(0,0,0,0.8)] text-fuchsia-100 font-bold text-xs sm:text-sm text-center pointer-events-none"
          >
            {toastMessage}
          </motion.div>
        )}
      </AnimatePresence>

      <div className="relative z-10 flex-1 flex flex-col min-h-0">
        {view === 'setup' && (
          <InvasionSetup
            onStartGame={handleStartGame}
            onOpenRules={handleOpenRules}
            onOpenStudio={handleOpenStudio}
            onBackToLauncher={onExitToLauncher}
            deckName={deck.activeBankName || 'Invade the USA (Built-in)'}
            deckLength={deck.deckLength}
          />
        )}

        {view === 'intro' && (
          <InvasionCinematic
            scenes={INTRO_SCENES}
            soundEnabled={soundEnabled}
            onDone={() => dispatch({ type: 'INTRO_DONE' })}
          />
        )}

        {view === 'board' && (
          <>
            <InvasionHeader
              teams={teams}
              counts={counts}
              capturedCount={captured}
              totalStates={US_STATE_PATHS.length}
              soundEnabled={soundEnabled}
              onToggleSound={onToggleSound}
              onOpenRules={handleOpenRules}
              onOpenStudio={handleOpenStudio}
              onDeclareWinner={handleDeclareWinner}
              onResetGame={handleResetGame}
              onExitToLauncher={onExitToLauncher}
            />
            <div className="flex-1 min-h-0 p-2 sm:p-3">
              <div className="h-full rounded-3xl border border-fuchsia-400/20 bg-slate-950/40 shadow-[0_0_40px_rgba(217,70,239,0.12)] overflow-hidden">
                <UsaMap
                  teams={teams}
                  owners={owners}
                  selectedId={selectedStateId}
                  pulseId={pulseId}
                  onSelect={handleSelectState}
                />
              </div>
            </div>
          </>
        )}
      </div>

      <AnimatePresence>
        {selectedStateId && selectedQuestion && (
          <InvasionQuestionModal
            stateId={selectedStateId}
            question={selectedQuestion}
            lessonGoal={deck.lessonGoal}
            teams={teams}
            ownerTeamId={owners[selectedStateId] ?? null}
            onCapture={teamId => dispatch({ type: 'CAPTURE', teamId })}
            onClose={() => dispatch({ type: 'CLOSE_QUESTION' })}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {isRulesOpen && <InvasionRulebookModal onClose={() => setIsRulesOpen(false)} />}
      </AnimatePresence>

      <AnimatePresence>
        {isStudioOpen && (
          <CustomizerModal
            theme={INVASION_DECK_THEME}
            activityLabel="Invade the USA"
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
            lessonGoal={deck.lessonGoal}
            onLessonGoalChange={deck.handleLessonGoalChange}
            onLessonGoalCommit={deck.commitLessonGoal}
            onApplyQuestionBank={deck.handleApplyQuestionBank}
            activeBankId={deck.activeBankId}
            activeBankName={deck.activeBankName}
            onActiveBankChange={deck.handleActiveBankChange}
            isLiveGame={view === 'board'}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {isEndingOpen && (
          <InvasionCinematic
            scenes={ENDING_SCENES[winnerFactionId]}
            soundEnabled={soundEnabled}
            skipLabel="SCORES"
            onDone={() => dispatch({ type: 'ENDING_DONE' })}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {isVictoryOpen && (
          <InvasionVictoryModal
            teams={teams}
            counts={counts}
            onRestart={() => dispatch({ type: 'RESTART' })}
            onClose={() => dispatch({ type: 'CLOSE_VICTORY' })}
            onExitToLauncher={onExitToLauncher}
          />
        )}
      </AnimatePresence>
    </div>
  );
}
