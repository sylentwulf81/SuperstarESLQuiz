import { useCallback, useState } from 'react';
import { toast } from 'sonner';
import { BlockState, DeckFormat, GameQuestion, QuestionType, UNIFIED_MARIO_DECK_THEME } from '@/shared/types';
import { useUniversalDeck } from '@/shared/decks/useUniversalDeck';
import { createGameBlocks, getSavedWorkingDeck } from '@/games/mario-party-quiz/createBlocks';
import { DEFAULT_QUESTIONS } from '@/games/mario-party-quiz/data/questions';
import { CustomizerModal } from '@/games/mario-party-quiz/components/CustomizerModal';

interface StandaloneStudioProps {
  onExitToLauncher: () => void;
  onLaunchActivity?: (format: DeckFormat) => void;
}

export function StandaloneStudio({ onExitToLauncher, onLaunchActivity }: StandaloneStudioProps) {
  const [blocks, setBlocks] = useState<BlockState[]>(() => {
    const saved = getSavedWorkingDeck(UNIFIED_MARIO_DECK_THEME);
    return createGameBlocks(UNIFIED_MARIO_DECK_THEME, saved ?? DEFAULT_QUESTIONS);
  });

  const showToast = useCallback((msg: string) => {
    toast(msg);
  }, []);

  const handleReplaceBlocks = useCallback((nextBlocks: BlockState[], toastMsg?: string) => {
    setBlocks(nextBlocks);
    if (toastMsg) toast(toastMsg);
  }, []);

  const handleUpdateBlock = useCallback((blockId: number, question: GameQuestion) => {
    setBlocks(prev =>
      prev.map(b => (b.id === blockId ? { ...b, question } : b))
    );
  }, []);

  const deck = useUniversalDeck({
    theme: UNIFIED_MARIO_DECK_THEME,
    blocks,
    isStudioOpen: true,
    isLiveGame: false,
    onReplaceBlocks: handleReplaceBlocks,
    onUpdateBlock: handleUpdateBlock,
    showToast,
  });

  return (
    <CustomizerModal
      standalone
      theme={UNIFIED_MARIO_DECK_THEME}
      blocks={blocks}
      onUpdateBlockQuestion={deck.handleUpdateBlockQuestion}
      onResetAllQuestions={() => deck.handleResetAllQuestions(DEFAULT_QUESTIONS)}
      onResizeBlocks={deck.handleResizeBlocks}
      onCreateBlankDeck={(count?: number, defaultType?: QuestionType) =>
        deck.handleCreateBlankDeck(count, defaultType)
      }
      onReorderBlocks={deck.handleReorderBlocks}
      onSaveCloud={async () => {
        await deck.handleManualSync();
      }}
      onLoadCloud={async () => {
        await deck.handleManualLoad();
      }}
      onClose={onExitToLauncher}
      onPlayDeck={onLaunchActivity}
      onBackToLauncher={onExitToLauncher}
      lessonGoal={deck.lessonGoal}
      onLessonGoalChange={deck.handleLessonGoalChange}
      onLessonGoalCommit={deck.commitLessonGoal}
      onApplyQuestionBank={deck.handleApplyQuestionBank}
      activeBankId={deck.activeBankId}
      activeBankName={deck.activeBankName}
      onActiveBankChange={deck.handleActiveBankChange}
      isLiveGame={false}
    />
  );
}
