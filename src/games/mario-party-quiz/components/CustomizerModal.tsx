import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Settings2,
  X,
  Check,
  RefreshCw,
  RotateCcw,
  Star,
  Cloud,
  UploadCloud,
  DownloadCloud,
  LogIn,
  Target,
  FlaskConical,
  Library,
  Trash2,
  ChevronLeft,
  ChevronRight,
  Layers,
  Sparkles,
  Sliders,
  Shuffle,
  ArrowDownUp,
  PlusCircle,
  AlertTriangle,
  FileDown,
  ArrowLeft,
  Play,
  Plus,
  MoreHorizontal,
  Search,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  BlockState,
  DeckFormat,
  GameQuestion,
  QuestionType,
  MultipleChoiceQuestion,
  TrueFalseQuestion,
  OpenTriviaQuestion,
  UnscrambleQuestion,
  GameTheme,
  MarioMode,
  UNIFIED_MARIO_DECK_THEME,
} from '@/shared/types';
import { US_STATES } from '@/shared/usStates';
import { THEME_UI } from '@/shared/themeMeta';
import { sounds } from '@/shared/utils/sound';
import { useAuth } from '@/shared/context/AuthContext';
import { AccountMenu } from '@/shared/components/AccountMenu';
import { Avatar, AvatarImage, AvatarFallback } from '@/shared/components/ui/avatar';
import { ImageUploader } from './ImageUploader';
import { MarioCoin } from '@/shared/components/MarioCoin';
import { shuffleWordLetters } from '@/shared/utils/shuffle';
import { DEFAULT_CLASSIC_LESSON_GOAL } from '@/games/mario-blast-classic/data/classicLesson';
import { legacySlashesToMarks } from '@/shared/markedPrompt';
import { PromptMarkField } from './PromptMarkField';
import { MyDecksPanel } from '@/shared/decks/MyDecksPanel';
import { Deck, loadAllLocalDecks, normalizeQuestionSync, persistDeck, saveWorkingDeckLocal, waitForPendingSaves } from '@/shared/decks/deckLibrary';
import { adaptQuestionsToUsStates, getDeckFormat, getFormatForTheme } from '@/shared/decks/deckFormat';
import { QuestionBank } from '@/games/mario-blast-classic/data/questionBanks';
import { ExportPdfModal } from '@/shared/components/ExportPdfModal';
import { useBodyScrollLock } from '@/shared/hooks/useBodyScrollLock';
import { clearPreparedShufflePlan, isAutoShuffleEnabled, makeBlankQuestion } from '../createBlocks';
import { ToggleGroup, ToggleGroupItem } from '@/shared/components/ui/toggle-group';
import { DEFAULT_QUESTIONS } from '../data/questions';
import { SUMMER_QUESTIONS } from '../data/summerQuestions';
import { HALLOWEEN_QUESTIONS } from '../data/halloweenQuestions';
import { CLASSIC_QUESTIONS } from '@/games/mario-blast-classic/data/classicQuestions';
import { INVASION_DEFAULT_GAME_QUESTIONS } from '@/games/alien-invasion/data/invasionQuestions';

interface CustomizerModalProps {
  theme: GameTheme;
  mode?: MarioMode;
  activityLabel?: string;
  blocks: BlockState[];
  onUpdateBlockQuestion: (blockId: number, question: GameQuestion) => void;
  onResetAllQuestions: () => void;
  onResizeBlocks?: (newCount: number) => void;
  onCreateBlankDeck?: (count?: number, defaultType?: QuestionType) => void;
  onReorderBlocks?: (blocks: BlockState[]) => void;
  onSaveCloud?: () => Promise<void>;
  onLoadCloud?: () => Promise<void>;
  onClose: () => void;
  /** Optional callback to launch the matching activity directly from standalone Studio. */
  onPlayDeck?: (format: DeckFormat) => void;
  onBackToLauncher?: () => void;
  showCatchUpNote?: boolean;
  onToggleCatchUpNote?: () => void;
  lessonGoal?: string;
  onLessonGoalChange?: (goal: string) => void;
  onLessonGoalCommit?: (goal: string) => void;
  testGame?: boolean;
  onToggleTestGame?: () => void;
  onApplyQuestionBank?: (questions: GameQuestion[], lessonGoal: string, name: string, bankId?: string) => void;
  activeBankId?: string;
  activeBankName?: string;
  onActiveBankChange?: (bankId?: string, bankName?: string) => void;
  isLiveGame?: boolean;
  onPreparedShuffleChange?: () => void;
  /** Opened directly from the Activity Library launcher rather than from inside a game. */
  standalone?: boolean;
}

const STUDIO_GAME_CARDS: {
  format: DeckFormat;
  title: string;
  subtitle: string;
  description: string;
  image: string;
  badge: string;
  borderHover: string;
  accentText: string;
}[] = [
  {
    format: 'blocks',
    title: 'Super Quiz Adventure',
    subtitle: 'Blast & Classic Modes',
    description: 'Create and manage numbered question blocks for both Turn-Based Blast and Classic Live Race.',
    image: '/assets/boxart/boxart_superquizclassic.jpeg',
    badge: 'Numbered Blocks',
    borderHover: 'hover:border-amber-400/80 hover:shadow-[0_0_28px_rgba(245,158,11,0.28)]',
    accentText: 'text-amber-300',
  },
  {
    format: 'us_states',
    title: 'Invade the USA',
    subtitle: '50-State Map Takeover',
    description: 'Create and manage 50-state US conquest question sets with state-labeled PDF exports.',
    image: '/assets/boxart/boxart_invadetheusa.jpeg',
    badge: '50 US States',
    borderHover: 'hover:border-fuchsia-400/80 hover:shadow-[0_0_28px_rgba(217,70,239,0.28)]',
    accentText: 'text-fuchsia-300',
  },
];

type BlockFilter = 'all' | 'filled' | 'empty';

/**
 * Bolt Performance Optimization:
 * 1) Wrapped in React.memo to prevent unnecessary VDOM re-renders during parent timer / particle state ticks.
 * 2) Memoized isBlockFilled, filledBlocksCount, and filteredBlocks via useCallback and useMemo
 *    to avoid re-evaluating linear block array scans on every render pass.
 */
export const CustomizerModal: React.FC<CustomizerModalProps> = React.memo(function CustomizerModal({
  theme,
  mode,
  activityLabel,
  blocks,
  onUpdateBlockQuestion,
  onResetAllQuestions,
  onResizeBlocks,
  onCreateBlankDeck,
  onReorderBlocks,
  onSaveCloud,
  onLoadCloud,
  onClose,
  onPlayDeck,
  onBackToLauncher,
  showCatchUpNote = false,
  onToggleCatchUpNote,
  lessonGoal,
  onLessonGoalChange,
  onLessonGoalCommit,
  testGame = false,
  onToggleTestGame,
  onApplyQuestionBank,
  activeBankId,
  activeBankName,
  onActiveBankChange,
  isLiveGame = false,
  onPreparedShuffleChange,
  standalone = false,
}) {
  useBodyScrollLock();
  const effectiveMode: MarioMode = mode ?? (theme === 'classic' ? 'classic' : 'blast');
  const { user, isLoggedIn, driveConnected, loginWithGoogle, reconnectDrive, saveQuestionBank, saveQuestionsCloud } = useAuth();

  const hostFormat: DeckFormat = getFormatForTheme(theme);
  const otherTheme: GameTheme = hostFormat === 'us_states' ? UNIFIED_MARIO_DECK_THEME : 'alien_invasion';
  const [activeCategory, setActiveCategory] = useState<DeckFormat>(hostFormat);
  const [otherActiveBankId, setOtherActiveBankId] = useState<string | undefined>(() => {
    try {
      return localStorage.getItem(`mp_active_bank_id_${otherTheme}`) || undefined;
    } catch {
      return undefined;
    }
  });
  const [detachedBlocks, setDetachedBlocks] = useState<BlockState[]>([]);
  const [stateSearch, setStateSearch] = useState('');

  const [internalBankId, setInternalBankId] = useState<string | undefined>(activeBankId);
  const [internalBankName, setInternalBankName] = useState<string | undefined>(activeBankName);

  const currentActiveBankId = activeBankId ?? internalBankId;
  const currentActiveBankName = activeBankName ?? internalBankName;

  const handleActiveBankChange = useCallback((id?: string, name?: string) => {
    setInternalBankId(id);
    setInternalBankName(name);
    onActiveBankChange?.(id, name);
  }, [onActiveBankChange]);

  // Standalone Studio opens on Game Cards so each game's question banks are containerized;
  // in-game Studio opens straight on that game's My Decks list.
  const [view, setView] = useState<'games' | 'decks' | 'editor'>(standalone ? 'games' : 'decks');
  const [gameDeckCounts, setGameDeckCounts] = useState<Record<DeckFormat, number>>({
    blocks: 0,
    us_states: 0,
  });

  useEffect(() => {
    if (view !== 'games') return;
    let active = true;
    void loadAllLocalDecks().then(all => {
      if (!active) return;
      const counts: Record<DeckFormat, number> = { blocks: 0, us_states: 0 };
      for (const d of all) {
        counts[getDeckFormat(d)] = (counts[getDeckFormat(d)] ?? 0) + 1;
      }
      setGameDeckCounts(counts);
    });
    return () => {
      active = false;
    };
  }, [view]);
  // Deck open in the Question Editor; its questions and details autosave back into it
  const [editingDeck, setEditingDeck] = useState<Deck | null>(null);
  const editorFormat: DeckFormat = editingDeck ? getDeckFormat(editingDeck) : hostFormat;
  const isStateMode = editorFormat === 'us_states';
  const isDetachedEditor = Boolean(editingDeck && editorFormat !== hostFormat);
  const activeBlocks = isDetachedEditor ? detachedBlocks : blocks;
  const effectiveEditorTheme: GameTheme = isStateMode
    ? 'alien_invasion'
    : theme === 'alien_invasion'
    ? UNIFIED_MARIO_DECK_THEME
    : theme;
  const [deckSaveState, setDeckSaveState] = useState<'saved' | 'saving' | 'local_only' | 'error'>('saved');
  const [editorEditVersion, setEditorEditVersion] = useState(0);
  const [isExportPdfOpen, setIsExportPdfOpen] = useState(false);
  const [isMoreMenuOpen, setIsMoreMenuOpen] = useState(false);
  const moreMenuRef = useRef<HTMLDivElement>(null);

  // Close the header's More menu on outside click or Escape
  useEffect(() => {
    if (!isMoreMenuOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (!moreMenuRef.current?.contains(e.target as Node)) setIsMoreMenuOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsMoreMenuOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [isMoreMenuOpen]);
  const [selectedBlockId, setSelectedBlockId] = useState<number>(1);
  const [draggedBlockId, setDraggedBlockId] = useState<number | null>(null);
  const [dragOverBlockId, setDragOverBlockId] = useState<number | null>(null);
  const [blockFilter, setBlockFilter] = useState<BlockFilter>('all');
  const [typeFilter, setTypeFilter] = useState<'all' | QuestionType>('all');
  const [sortByType, setSortByType] = useState<boolean>(false);

  // The open deck owns its size; shuffle preference is synced with localStorage per effective editor theme
  const totalCount = activeBlocks.length;
  const [deckSizeInput, setDeckSizeInput] = useState<string>(() => String(activeBlocks.length));
  useEffect(() => {
    setDeckSizeInput(String(totalCount));
  }, [totalCount]);

  const [isShuffleEnabled, setIsShuffleEnabled] = useState<boolean>(() => isAutoShuffleEnabled(effectiveEditorTheme));
  useEffect(() => {
    setIsShuffleEnabled(isAutoShuffleEnabled(effectiveEditorTheme));
  }, [effectiveEditorTheme]);

  const handleSetShuffle = useCallback((shuffle: boolean) => {
    sounds.playClick();
    setIsShuffleEnabled(shuffle);
    try {
      localStorage.setItem(`mp_shuffle_blocks_${effectiveEditorTheme}`, String(shuffle));
    } catch {}
    if (!shuffle) {
      clearPreparedShufflePlan(effectiveEditorTheme);
    }
    if (effectiveEditorTheme === theme) {
      onPreparedShuffleChange?.();
    }
  }, [effectiveEditorTheme, theme, onPreparedShuffleChange]);

  const currentBlock = useMemo(() => {
    return activeBlocks.find(b => b.id === selectedBlockId) || activeBlocks[0];
  }, [activeBlocks, selectedBlockId]);

  // Working copy of currently active block question
  const [editingQuestion, setEditingQuestion] = useState<GameQuestion>(() => {
    const q = { ...currentBlock.question };
    if (q.type !== 'mystery_card') {
      q.rewardCoins = Math.max(1, Number(q.rewardCoins) || 1);
    }
    return q;
  });

  const [saveStatus, setSaveStatus] = useState<'saved' | 'saving'>('saved');
  const [isCloudBusy, setIsCloudBusy] = useState(false);

  // References for debounced auto-save without losing keystrokes
  const activeBlockIdRef = useRef<number>(selectedBlockId);
  const editingQuestionRef = useRef<GameQuestion>(editingQuestion);
  const debounceTimerRef = useRef<NodeJS.Timeout | null>(null);
  const autosaveTimerRef = useRef<NodeJS.Timeout | null>(null);
  const isDirtyRef = useRef<boolean>(false);
  const undoHistoryRef = useRef<{ blockId: number; question: GameQuestion } | null>(null);
  const latestBlocksRef = useRef<BlockState[]>(activeBlocks);
  latestBlocksRef.current = activeBlocks;
  const editingDeckRef = useRef<Deck | null>(editingDeck);
  editingDeckRef.current = editingDeck;
  const isDetachedEditorRef = useRef<boolean>(isDetachedEditor);
  isDetachedEditorRef.current = isDetachedEditor;
  const otherActiveBankIdRef = useRef<string | undefined>(otherActiveBankId);
  otherActiveBankIdRef.current = otherActiveBankId;
  const otherThemeRef = useRef<GameTheme>(otherTheme);
  otherThemeRef.current = otherTheme;
  const pendingOtherLoadRef = useRef<Promise<void> | null>(null);
  const viewRef = useRef<'games' | 'decks' | 'editor'>(view);
  viewRef.current = view;
  const hasUnsavedEditorChangesRef = useRef<boolean>(false);
  const lastSavedEditVersionRef = useRef<number>(0);
  const saveAttemptIdRef = useRef<number>(0);
  const isLeavingRef = useRef<boolean>(false);
  const cloudWarnedRef = useRef<boolean>(false);
  const onUpdateBlockQuestionRef = useRef(onUpdateBlockQuestion);
  onUpdateBlockQuestionRef.current = onUpdateBlockQuestion;
  const isLoggedInRef = useRef(isLoggedIn);
  isLoggedInRef.current = isLoggedIn;
  const driveConnectedRef = useRef(driveConnected);
  driveConnectedRef.current = driveConnected;
  const saveQuestionBankRef = useRef(saveQuestionBank);
  saveQuestionBankRef.current = saveQuestionBank;

  // Synchronize ref on state changes
  useEffect(() => {
    activeBlockIdRef.current = selectedBlockId;
  }, [selectedBlockId]);

  // Sanitize helper
  const sanitizeQuestion = useCallback((q: GameQuestion): GameQuestion => {
    return normalizeQuestionSync(q);
  }, []);

  // Helper to apply single-block update to either detached or host blocks
  const applyBlockUpdate = useCallback(
    (targetBlockId: number, sanitized: GameQuestion) => {
      if (isDetachedEditorRef.current) {
        setDetachedBlocks(prev => prev.map(b => (b.id === targetBlockId ? { ...b, question: sanitized } : b)));
      } else {
        onUpdateBlockQuestion(targetBlockId, sanitized);
      }
    },
    [onUpdateBlockQuestion]
  );

  // Flush pending save immediately
  const flushSave = useCallback(() => {
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    if (isDirtyRef.current) {
      const sanitized = sanitizeQuestion(editingQuestionRef.current);
      const targetBlockId = activeBlockIdRef.current;
      latestBlocksRef.current = latestBlocksRef.current.map(b =>
        b.id === targetBlockId ? { ...b, question: sanitized } : b
      );
      applyBlockUpdate(targetBlockId, sanitized);
      isDirtyRef.current = false;
      hasUnsavedEditorChangesRef.current = true;
      setSaveStatus('saved');
    }
  }, [applyBlockUpdate, sanitizeQuestion]);

  // When the deck is replaced from outside (library load, new deck), show the new
  // block's question instead of keeping the previous deck's draft in the editor.
  useEffect(() => {
    if (!currentBlock) return;
    if (selectedBlockId > activeBlocks.length) {
      activeBlockIdRef.current = 1;
      setSelectedBlockId(1);
      return;
    }
    if (isDirtyRef.current) return;
    const latest = currentBlock.question;
    if (latest === editingQuestionRef.current) return;
    const q = { ...latest };
    setEditingQuestion(q);
    editingQuestionRef.current = latest;
  }, [activeBlocks, currentBlock, selectedBlockId]);

  // Grow with blank blocks; shrinking only removes trailing blocks that are still empty
  const handleTotalCountChange = useCallback((newCount: number) => {
    if (isStateMode) return;
    const clamped = Math.max(10, Math.min(60, newCount));
    if (clamped === activeBlocks.length) return;
    flushSave();
    const currentQuestions = activeBlocks.map(b => (b.id === selectedBlockId ? sanitizeQuestion(editingQuestionRef.current) : b.question));
    const dropped = currentQuestions.slice(clamped);
    if (dropped.some(q => q.type === 'mystery_card' || (q.title && q.title.trim().length > 0))) {
      toast.error('Those blocks have questions', {
        description: 'Delete blocks individually to shrink past questions you have written.',
      });
      return;
    }
    const resizedQuestions = currentQuestions.length > clamped
      ? currentQuestions.slice(0, clamped)
      : [...currentQuestions, ...Array.from({ length: clamped - currentQuestions.length }, (_, i) => makeBlankQuestion(currentQuestions.length + i))];
    const resizedBlocks: BlockState[] = resizedQuestions.map((q, idx) => ({
      id: idx + 1,
      isOpened: false,
      isIncorrectCleared: false,
      question: { ...q, id: idx + 1, blockNumber: idx + 1 },
    }));
    latestBlocksRef.current = resizedBlocks;
    if (isDetachedEditorRef.current) {
      setDetachedBlocks(resizedBlocks);
    } else if (onReorderBlocks) {
      onReorderBlocks(resizedBlocks);
    } else if (onResizeBlocks) {
      onResizeBlocks(clamped);
    }
    if (selectedBlockId > clamped) {
      activeBlockIdRef.current = clamped;
      setSelectedBlockId(clamped);
    }
    hasUnsavedEditorChangesRef.current = true;
    setEditorEditVersion(v => v + 1);
  }, [isStateMode, activeBlocks, selectedBlockId, flushSave, sanitizeQuestion, onReorderBlocks, onResizeBlocks]);

  const commitDeckSizeInput = useCallback(() => {
    const val = parseInt(deckSizeInput, 10);
    if (Number.isNaN(val)) {
      setDeckSizeInput(String(totalCount));
      return;
    }
    const clamped = Math.max(10, Math.min(60, val));
    if (clamped === totalCount) {
      setDeckSizeInput(String(totalCount));
      return;
    }
    handleTotalCountChange(clamped);
    // Reset display if handleTotalCountChange rejected shrinking past written blocks
    setDeckSizeInput(String(totalCount));
  }, [deckSizeInput, totalCount, handleTotalCountChange]);

  // Push updates with 350ms debounce (side effects kept outside React state updater)
  const updateDraftQuestion = useCallback((updater: (prev: GameQuestion) => GameQuestion) => {
    const updated = updater(editingQuestionRef.current);
    editingQuestionRef.current = updated;
    setEditingQuestion(updated);
    isDirtyRef.current = true;
    hasUnsavedEditorChangesRef.current = true;
    setSaveStatus('saving');
    setEditorEditVersion(v => v + 1);

    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
    }
    debounceTimerRef.current = setTimeout(() => {
      const sanitized = sanitizeQuestion(editingQuestionRef.current);
      const targetBlockId = activeBlockIdRef.current;
      latestBlocksRef.current = latestBlocksRef.current.map(b =>
        b.id === targetBlockId ? { ...b, question: sanitized } : b
      );
      applyBlockUpdate(targetBlockId, sanitized);
      isDirtyRef.current = false;
      setSaveStatus('saved');
    }, 350);
  }, [applyBlockUpdate, sanitizeQuestion]);

  // Flush unsaved draft & deck edits on unmount or browser tab close/reload
  useEffect(() => {
    const flushNowSync = () => {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
      if (autosaveTimerRef.current) {
        clearTimeout(autosaveTimerRef.current);
        autosaveTimerRef.current = null;
      }
      if (isDirtyRef.current) {
        const sanitized = sanitizeQuestion(editingQuestionRef.current);
        const targetBlockId = activeBlockIdRef.current;
        latestBlocksRef.current = latestBlocksRef.current.map(b =>
          b.id === targetBlockId ? { ...b, question: sanitized } : b
        );
        if (!isDetachedEditorRef.current) {
          onUpdateBlockQuestionRef.current(targetBlockId, sanitized);
        }
        isDirtyRef.current = false;
        hasUnsavedEditorChangesRef.current = true;
      }
      if (viewRef.current === 'editor' && editingDeckRef.current && hasUnsavedEditorChangesRef.current) {
        const questions = latestBlocksRef.current.map(b =>
          b.id === activeBlockIdRef.current ? sanitizeQuestion(editingQuestionRef.current) : b.question
        );
        hasUnsavedEditorChangesRef.current = false;
        void persistDeck(
          { ...editingDeckRef.current, questions },
          isLoggedInRef.current && driveConnectedRef.current ? saveQuestionBankRef.current : undefined
        );
      }
    };

    window.addEventListener('beforeunload', flushNowSync);
    return () => {
      window.removeEventListener('beforeunload', flushNowSync);
      flushNowSync();
    };
  }, [sanitizeQuestion]);

  // Switching blocks safely flushes current draft first
  const handleSelectBlock = (newId: number) => {
    if (newId === selectedBlockId) return;
    sounds.playClick();
    flushSave();

    activeBlockIdRef.current = newId;
    setSelectedBlockId(newId);

    const targetBlock = activeBlocks.find(b => b.id === newId);
    if (targetBlock) {
      const q = { ...targetBlock.question };
      setEditingQuestion(q);
      editingQuestionRef.current = q;
      isDirtyRef.current = false;
      setSaveStatus('saved');
    }
  };

  const handlePrevBlock = () => {
    if (selectedBlockId > 1) {
      handleSelectBlock(selectedBlockId - 1);
    }
  };

  const handleNextBlock = () => {
    if (selectedBlockId < activeBlocks.length) {
      handleSelectBlock(selectedBlockId + 1);
    }
  };

  // Swap two US state slots without shifting any neighboring states
  const handleSwapStates = useCallback((fromIndex: number, toIndex: number) => {
    if (fromIndex === toIndex || fromIndex < 0 || toIndex < 0 || fromIndex >= activeBlocks.length || toIndex >= activeBlocks.length) return;
    flushSave();
    sounds.playClick();

    const currentQuestions = activeBlocks.map(b => (b.id === selectedBlockId ? editingQuestionRef.current : b.question));
    const fromQ = currentQuestions[fromIndex];
    const toQ = currentQuestions[toIndex];
    const fromState = US_STATES[fromIndex];
    const toState = US_STATES[toIndex];

    const updatedQuestions = [...currentQuestions];
    updatedQuestions[fromIndex] = {
      ...toQ,
      id: fromIndex + 1,
      blockNumber: fromIndex + 1,
      stateId: fromState?.id,
    };
    updatedQuestions[toIndex] = {
      ...fromQ,
      id: toIndex + 1,
      blockNumber: toIndex + 1,
      stateId: toState?.id,
    };

    const nextBlocks: BlockState[] = updatedQuestions.map((q, idx) => ({
      ...activeBlocks[idx],
      id: idx + 1,
      question: q,
    }));

    latestBlocksRef.current = nextBlocks;
    if (isDetachedEditorRef.current) {
      setDetachedBlocks(nextBlocks);
    } else if (onReorderBlocks) {
      onReorderBlocks(nextBlocks);
    } else {
      nextBlocks.forEach(b => onUpdateBlockQuestion(b.id, b.question));
    }

    const newTargetId = toIndex + 1;
    activeBlockIdRef.current = newTargetId;
    setSelectedBlockId(newTargetId);
    const newQ = { ...nextBlocks[toIndex].question };
    setEditingQuestion(newQ);
    editingQuestionRef.current = newQ;
    isDirtyRef.current = false;
    hasUnsavedEditorChangesRef.current = true;
    setEditorEditVersion(v => v + 1);
    setSaveStatus('saved');

    toast.info(
      fromState && toState
        ? `Swapped ${fromState.name} (${fromState.id}) ↔ ${toState.name} (${toState.id})`
        : `Swapped slot #${fromIndex + 1} ↔ #${toIndex + 1}`
    );
  }, [activeBlocks, selectedBlockId, flushSave, onReorderBlocks, onUpdateBlockQuestion]);

  // Reorder / Shift blocks
  const handleReorder = useCallback((fromIndex: number, toIndex: number) => {
    if (fromIndex === toIndex || fromIndex < 0 || toIndex < 0 || fromIndex >= activeBlocks.length || toIndex >= activeBlocks.length) return;
    flushSave();
    sounds.playClick();

    // Reconstruct list with current unsaved draft for selected block if any
    const currentQuestions = activeBlocks.map(b => (b.id === selectedBlockId ? editingQuestionRef.current : b.question));
    const moved = currentQuestions[fromIndex];
    const updatedQuestions = [...currentQuestions];
    updatedQuestions.splice(fromIndex, 1);
    updatedQuestions.splice(toIndex, 0, moved);

    // Re-index all blocks 1..N
    const reindexedBlocks: BlockState[] = updatedQuestions.map((q, idx) => ({
      ...activeBlocks[idx],
      id: idx + 1,
      question: {
        ...q,
        id: idx + 1,
        blockNumber: idx + 1,
      },
    }));

    latestBlocksRef.current = reindexedBlocks;
    if (isDetachedEditorRef.current) {
      setDetachedBlocks(reindexedBlocks);
    } else if (onReorderBlocks) {
      onReorderBlocks(reindexedBlocks);
    } else {
      reindexedBlocks.forEach(b => onUpdateBlockQuestion(b.id, b.question));
    }

    const newTargetId = toIndex + 1;
    activeBlockIdRef.current = newTargetId;
    setSelectedBlockId(newTargetId);
    const newQ = { ...reindexedBlocks[toIndex].question };
    setEditingQuestion(newQ);
    editingQuestionRef.current = newQ;
    isDirtyRef.current = false;
    hasUnsavedEditorChangesRef.current = true;
    setEditorEditVersion(v => v + 1);
    setSaveStatus('saved');

    toast.info(`Moved Question to Block #${newTargetId}`);
  }, [activeBlocks, selectedBlockId, flushSave, onReorderBlocks, onUpdateBlockQuestion]);

  const handleShiftBlock = (direction: 'left' | 'right') => {
    const currentIndex = activeBlocks.findIndex(b => b.id === selectedBlockId);
    if (currentIndex === -1) return;
    const targetIndex = direction === 'left' ? currentIndex - 1 : currentIndex + 1;
    handleReorder(currentIndex, targetIndex);
  };

  const handleInsertQuestionAfter = useCallback((afterId: number) => {
    if (isStateMode) return;
    flushSave();
    sounds.playPowerUp();

    const currentQuestions = activeBlocks.map(b => (b.id === selectedBlockId ? editingQuestionRef.current : b.question));
    const targetIdx = activeBlocks.findIndex(b => b.id === afterId);
    const insertIdx = targetIdx !== -1 ? targetIdx + 1 : currentQuestions.length;

    const newBlankQ = makeBlankQuestion(insertIdx);

    const updatedQuestions = [...currentQuestions];
    updatedQuestions.splice(insertIdx, 0, newBlankQ);

    const reindexedBlocks: BlockState[] = updatedQuestions.map((q, idx) => ({
      ...activeBlocks[Math.min(idx, activeBlocks.length - 1)],
      id: idx + 1,
      question: {
        ...q,
        id: idx + 1,
        blockNumber: idx + 1,
      },
    }));

    latestBlocksRef.current = reindexedBlocks;
    if (isDetachedEditorRef.current) {
      setDetachedBlocks(reindexedBlocks);
    } else if (onReorderBlocks) {
      onReorderBlocks(reindexedBlocks);
    } else if (onResizeBlocks) {
      onResizeBlocks(reindexedBlocks.length);
      reindexedBlocks.forEach(b => onUpdateBlockQuestion(b.id, b.question));
    }

    const newTargetId = insertIdx + 1;
    activeBlockIdRef.current = newTargetId;
    setSelectedBlockId(newTargetId);
    setEditingQuestion(newBlankQ);
    editingQuestionRef.current = newBlankQ;
    isDirtyRef.current = false;
    hasUnsavedEditorChangesRef.current = true;
    setEditorEditVersion(v => v + 1);
    setSaveStatus('saved');

    toast.success(`Inserted New Question at Block #${newTargetId}!`);
  }, [isStateMode, activeBlocks, selectedBlockId, flushSave, onReorderBlocks, onUpdateBlockQuestion, onResizeBlocks]);

  const handleDeleteCurrentBlock = useCallback(() => {
    if (isStateMode) return;
    if (activeBlocks.length <= 1) {
      toast.error('Cannot delete the only question block');
      return;
    }
    flushSave();
    sounds.playResetDeck();

    const currentIndex = activeBlocks.findIndex(b => b.id === selectedBlockId);
    if (currentIndex === -1) return;

    const currentQuestions = activeBlocks.map(b => (b.id === selectedBlockId ? editingQuestionRef.current : b.question));
    const updatedQuestions = [...currentQuestions];
    updatedQuestions.splice(currentIndex, 1);

    const reindexedBlocks: BlockState[] = updatedQuestions.map((q, idx) => ({
      ...activeBlocks[Math.min(idx, activeBlocks.length - 1)],
      id: idx + 1,
      question: {
        ...q,
        id: idx + 1,
        blockNumber: idx + 1,
      },
    }));

    latestBlocksRef.current = reindexedBlocks;
    if (isDetachedEditorRef.current) {
      setDetachedBlocks(reindexedBlocks);
    } else if (onReorderBlocks) {
      onReorderBlocks(reindexedBlocks);
    } else if (onResizeBlocks) {
      reindexedBlocks.forEach(b => onUpdateBlockQuestion(b.id, b.question));
      onResizeBlocks(reindexedBlocks.length);
    }

    const nextSelectedId = Math.min(selectedBlockId, reindexedBlocks.length);
    activeBlockIdRef.current = nextSelectedId;
    setSelectedBlockId(nextSelectedId);
    const newQ = { ...reindexedBlocks[nextSelectedId - 1].question };
    setEditingQuestion(newQ);
    editingQuestionRef.current = newQ;
    isDirtyRef.current = false;
    hasUnsavedEditorChangesRef.current = true;
    setEditorEditVersion(v => v + 1);
    setSaveStatus('saved');

    toast.info(`Deleted Question Block #${selectedBlockId}`);
  }, [isStateMode, activeBlocks, selectedBlockId, flushSave, onReorderBlocks, onUpdateBlockQuestion, onResizeBlocks]);

  // Questions as they stand, including an unflushed draft in the editor
  const currentQuestions = useCallback(() => {
    return latestBlocksRef.current.map(b =>
      b.id === activeBlockIdRef.current ? sanitizeQuestion(editingQuestionRef.current) : b.question
    );
  }, [sanitizeQuestion]);

  const saveEditingDeck = useCallback(async (deck: Deck, questions: GameQuestion[]): Promise<boolean> => {
    const attemptId = ++saveAttemptIdRef.current;
    setDeckSaveState('saving');
    const canCloudSave = isLoggedIn && driveConnected;
    try {
      const result = await persistDeck({ ...deck, questions }, canCloudSave ? saveQuestionBank : undefined);
      if (isDetachedEditorRef.current && deck.id === otherActiveBankIdRef.current) {
        void saveWorkingDeckLocal({
          theme: otherThemeRef.current,
          questions: result.deck.questions,
          lessonGoal: result.deck.lessonGoal,
          activeBankId: result.deck.id,
          activeBankName: result.deck.name,
          updatedAt: result.deck.updatedAt,
        });
      }
      if (attemptId !== saveAttemptIdRef.current) {
        return result.savedLocally || result.savedToCloud;
      }
      if (!result.savedLocally && !result.savedToCloud) {
        setDeckSaveState('error');
        toast.error(`Could not save “${deck.name}”`, {
          description: result.cloudError || 'Browser storage is full. Sign in to save to your Drive.',
        });
        return false;
      }
      if (canCloudSave && !result.savedToCloud) {
        setDeckSaveState('local_only');
        if (!cloudWarnedRef.current) {
          cloudWarnedRef.current = true;
          toast.warning(`Saved “${deck.name}” on this device only`, {
            description: result.cloudError || 'Could not reach Google Drive right now.',
          });
        }
        return true;
      }
      cloudWarnedRef.current = false;
      hasUnsavedEditorChangesRef.current = false;
      setDeckSaveState('saved');
      return true;
    } catch {
      if (attemptId !== saveAttemptIdRef.current) return false;
      setDeckSaveState('error');
      toast.error(`Could not save “${deck.name}”`, {
        description: 'Unexpected error while saving this deck.',
      });
      return false;
    }
  }, [isLoggedIn, driveConnected, saveQuestionBank]);

  const saveEditingDeckRef = useRef(saveEditingDeck);
  saveEditingDeckRef.current = saveEditingDeck;
  const currentQuestionsRef = useRef(currentQuestions);
  currentQuestionsRef.current = currentQuestions;

  // Autosave the open deck 2s after the latest edit (never re-triggers on save completion)
  useEffect(() => {
    if (
      view !== 'editor' ||
      !editingDeckRef.current ||
      editorEditVersion === 0 ||
      editorEditVersion <= lastSavedEditVersionRef.current
    ) {
      return;
    }
    const targetVersion = editorEditVersion;
    autosaveTimerRef.current = setTimeout(() => {
      autosaveTimerRef.current = null;
      const deckToSave = editingDeckRef.current;
      if (!deckToSave) return;
      lastSavedEditVersionRef.current = targetVersion;
      void saveEditingDeckRef.current(deckToSave, currentQuestionsRef.current());
    }, 2000);
    return () => {
      if (autosaveTimerRef.current) {
        clearTimeout(autosaveTimerRef.current);
        autosaveTimerRef.current = null;
      }
    };
  }, [view, editorEditVersion]);

  const handleLoadDeck = (deck: QuestionBank) => {
    flushSave();
    handleActiveBankChange(deck.id, deck.name);
    onApplyQuestionBank?.(deck.questions, deck.lessonGoal, deck.name, deck.id);
  };

  const handleLoadOtherCategory = useCallback(async (deck: QuestionBank, targetFormat: DeckFormat) => {
    const normalizedQuestions =
      targetFormat === 'us_states'
        ? adaptQuestionsToUsStates(deck.questions)
        : deck.questions.map(q => ({ ...q }));
    const updatedAt = new Date().toISOString();
    setOtherActiveBankId(deck.id);
    otherActiveBankIdRef.current = deck.id;
    const saveTask = (async () => {
      await saveWorkingDeckLocal({
        theme: otherTheme,
        questions: normalizedQuestions,
        lessonGoal: deck.lessonGoal,
        activeBankId: deck.id,
        activeBankName: deck.name,
        updatedAt,
      });
    })();
    pendingOtherLoadRef.current = saveTask;
    await saveTask;
    if (pendingOtherLoadRef.current === saveTask) {
      pendingOtherLoadRef.current = null;
    }
    if (isLoggedIn && driveConnected) {
      void saveQuestionsCloud(otherTheme, normalizedQuestions, {
        lessonGoal: deck.lessonGoal,
        updatedAt,
        activeBankId: deck.id,
        activeBankName: deck.name,
      });
    }
    if (!isLiveGame) {
      toast.success(`“${deck.name}” is ready to play`);
    } else {
      const targetLabel = targetFormat === 'us_states' ? 'Invade the USA' : 'Super Quiz Adventure';
      toast.success(`“${deck.name}” is set as active for ${targetLabel}`);
    }
  }, [otherTheme, isLoggedIn, driveConnected, saveQuestionsCloud, isLiveGame]);

  const handleEditDeck = (deck: Deck) => {
    const fmt = getDeckFormat(deck);
    const normalizedQuestions =
      fmt === 'us_states'
        ? adaptQuestionsToUsStates(deck.questions)
        : deck.questions;
    const editorBlocks: BlockState[] = normalizedQuestions.map((q, idx) => ({
      id: idx + 1,
      isOpened: false,
      isIncorrectCleared: false,
      question: {
        ...q,
        id: idx + 1,
        blockNumber: idx + 1,
        ...(fmt === 'us_states' && US_STATES[idx] ? { stateId: US_STATES[idx].id } : {}),
      },
    }));
    const deckToEdit: Deck = { ...deck, format: fmt, questions: normalizedQuestions };
    if (fmt === hostFormat) {
      isDetachedEditorRef.current = false;
      handleLoadDeck(deckToEdit);
    } else {
      isDetachedEditorRef.current = true;
      setDetachedBlocks(editorBlocks);
    }
    activeBlockIdRef.current = 1;
    setSelectedBlockId(1);
    const firstQ = editorBlocks[0]?.question ? { ...editorBlocks[0].question } : makeBlankQuestion(0);
    setEditingQuestion(firstQ);
    editingQuestionRef.current = firstQ;
    isDirtyRef.current = false;
    setSaveStatus('saved');
    latestBlocksRef.current = editorBlocks;
    setStateSearch('');
    setTypeFilter('all');
    setBlockFilter('all');
    cloudWarnedRef.current = false;
    hasUnsavedEditorChangesRef.current = false;
    lastSavedEditVersionRef.current = 0;
    setEditorEditVersion(0);
    setEditingDeck(deckToEdit);
    editingDeckRef.current = deckToEdit;
    setDeckSaveState('saved');
    setView('editor');
  };

  const updateDeckDetails = (patch: Partial<Deck>) => {
    hasUnsavedEditorChangesRef.current = true;
    setEditorEditVersion(v => v + 1);
    setEditingDeck(prev => (prev ? { ...prev, ...patch } : prev));
  };

  // Leaving the editor flushes & awaits saving if needed; blank prompts still confirm before leaving
  const [pendingLeave, setPendingLeave] = useState<(() => void) | null>(null);
  const guardLeave = async (leave: () => void | Promise<void>) => {
    if (isLeavingRef.current) return;
    isLeavingRef.current = true;
    try {
      flushSave();
      if (autosaveTimerRef.current) {
        clearTimeout(autosaveTimerRef.current);
        autosaveTimerRef.current = null;
      }
      sounds.playClick();
      if (
        view === 'editor' &&
        editingDeckRef.current &&
        (hasUnsavedEditorChangesRef.current || deckSaveState !== 'saved')
      ) {
        lastSavedEditVersionRef.current = editorEditVersion;
        await saveEditingDeck(editingDeckRef.current, currentQuestions());
      }
      if (view === 'editor' && editingDeckRef.current && blankPromptBlockIds.length > 0) {
        setIsMoreMenuOpen(false);
        setPendingLeave(() => () => {
          void leave();
        });
        return;
      }
      await leave();
    } finally {
      isLeavingRef.current = false;
    }
  };

  const handleClose = () => {
    void guardLeave(onClose);
  };
  const handlePlay = () => {
    const targetFormat: DeckFormat = view === 'editor' ? editorFormat : activeCategory;
    const openDeck = view === 'editor' ? editingDeckRef.current : null;
    void guardLeave(async () => {
      if (openDeck) {
        const latestQs = currentQuestions();
        const normalizedQs =
          targetFormat === 'us_states'
            ? adaptQuestionsToUsStates(latestQs)
            : latestQs.map(q => ({ ...q }));
        const targetTheme: GameTheme =
          targetFormat === 'us_states' ? 'alien_invasion' : UNIFIED_MARIO_DECK_THEME;
        const updatedAt = new Date().toISOString();
        if (targetFormat === hostFormat) {
          handleLoadDeck({
            id: openDeck.id,
            name: openDeck.name,
            lessonGoal: openDeck.lessonGoal,
            format: targetFormat,
            questions: normalizedQs,
          });
        } else {
          setOtherActiveBankId(openDeck.id);
          otherActiveBankIdRef.current = openDeck.id;
        }
        await saveWorkingDeckLocal({
          theme: targetTheme,
          questions: normalizedQs,
          lessonGoal: openDeck.lessonGoal,
          activeBankId: openDeck.id,
          activeBankName: openDeck.name,
          updatedAt,
        });
        if (isLoggedIn && driveConnected) {
          void saveQuestionsCloud(targetTheme, normalizedQs, {
            lessonGoal: openDeck.lessonGoal,
            updatedAt,
            activeBankId: openDeck.id,
            activeBankName: openDeck.name,
          });
        }
      }

      if (pendingOtherLoadRef.current) {
        await pendingOtherLoadRef.current;
      }
      await waitForPendingSaves();

      if (onPlayDeck && (standalone || targetFormat !== hostFormat)) {
        onPlayDeck(targetFormat);
        return;
      }
      onClose();
    });
  };
  const handleBackToDecks = () => {
    void guardLeave(() => {
      setView('decks');
      setEditingDeck(null);
      editingDeckRef.current = null;
      hasUnsavedEditorChangesRef.current = false;
      lastSavedEditVersionRef.current = 0;
      setEditorEditVersion(0);
    });
  };

  const handleExportJson = () => {
    sounds.playClick();
    const name = editingDeck?.name || currentActiveBankName || 'question_set';
    const payload = {
      name,
      format: editorFormat,
      lessonGoal: editingDeck?.lessonGoal ?? lessonGoal ?? '',
      description: editingDeck?.description ?? '',
      exportedAt: new Date().toISOString(),
      questions: currentQuestions(),
    };
    const url = URL.createObjectURL(new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `${name.toLowerCase().replace(/[^a-z0-9_-]/g, '_')}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // Keyboard navigation shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Alt+Left / Alt+Right for fast block switching
      if (e.altKey && e.key === 'ArrowLeft') {
        e.preventDefault();
        handlePrevBlock();
      } else if (e.altKey && e.key === 'ArrowRight') {
        e.preventDefault();
        handleNextBlock();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  });

  // Clear current block action with Undo
  const handleClearCurrent = () => {
    sounds.playPop();
    const prevQ = { ...editingQuestionRef.current };
    undoHistoryRef.current = { blockId: currentBlock.id, question: prevQ };

    let clearedQ: GameQuestion;
    if (prevQ.type === 'multiple_choice') {
      clearedQ = {
        ...prevQ,
        title: '',
        options: ['', '', '', ''],
        correctIndex: 0,
        rewardCoins: 1,
        imageUrl: undefined,
        image: undefined,
      };
    } else if (prevQ.type === 'true_false') {
      clearedQ = {
        ...prevQ,
        title: '',
        isTrue: true,
        explanation: '',
        rewardCoins: 1,
        imageUrl: undefined,
        image: undefined,
      };
    } else if (prevQ.type === 'unscramble') {
      clearedQ = {
        ...prevQ,
        title: '',
        targetWord: '',
        scrambledLetters: [],
        rewardCoins: 1,
        imageUrl: undefined,
        image: undefined,
      };
    } else if (prevQ.type === 'open_trivia') {
      clearedQ = {
        ...prevQ,
        title: '',
        answer: '',
        hint: '',
        rewardCoins: 1,
        imageUrl: undefined,
        image: undefined,
      };
    } else {
      clearedQ = {
        ...prevQ,
        title: '',
        description: '',
        rewardCoins: 0,
      };
    }

    updateDraftQuestion(() => clearedQ);
    flushSave();

    const currentStateInfo = US_STATES[currentBlock.id - 1];
    const clearedLabel = isStateMode && currentStateInfo
      ? `${currentStateInfo.name} (${currentStateInfo.id})`
      : `Block #${currentBlock.id}`;

    toast(`${clearedLabel} cleared`, {
      description: 'Prompt and answers were emptied.',
      action: {
        label: 'Undo',
        onClick: () => {
          sounds.playClick();
          updateDraftQuestion(() => prevQ);
          flushSave();
          toast.success(`${clearedLabel} restored`);
        },
      },
    });
  };

  // Reset block to default curriculum question with Undo
  const handleResetCurrentToDefault = () => {
    sounds.playClick();
    const prevQ = { ...editingQuestionRef.current };
    undoHistoryRef.current = { blockId: currentBlock.id, question: prevQ };

    const defaultDeck =
      effectiveEditorTheme === 'alien_invasion'
        ? INVASION_DEFAULT_GAME_QUESTIONS
        : effectiveEditorTheme === 'halloween'
        ? HALLOWEEN_QUESTIONS
        : effectiveEditorTheme === 'summer'
        ? SUMMER_QUESTIONS
        : effectiveEditorTheme === 'classic'
        ? CLASSIC_QUESTIONS
        : DEFAULT_QUESTIONS;
    const defaultQ = defaultDeck[currentBlock.id - 1] || defaultDeck[0];
    if (!defaultQ) return;

    const currentStateInfo = US_STATES[currentBlock.id - 1];
    updateDraftQuestion(() => ({
      ...defaultQ,
      id: currentBlock.id,
      blockNumber: currentBlock.id,
      ...(isStateMode && currentStateInfo ? { stateId: currentStateInfo.id } : {}),
    }));
    flushSave();

    const resetLabel = isStateMode && currentStateInfo
      ? `${currentStateInfo.name} (${currentStateInfo.id})`
      : `Block #${currentBlock.id}`;

    toast.info(`${resetLabel} reset to default`, {
      action: {
        label: 'Undo',
        onClick: () => {
          sounds.playClick();
          updateDraftQuestion(() => prevQ);
          flushSave();
        },
      },
    });
  };

  // Question type change
  const handleTypeChange = (type: QuestionType) => {
    if (type === editingQuestion.type) return;

    updateDraftQuestion((prev) => {
      const newQ: any = { ...prev, type };
      // If switching from mystery_card to regular question, clear mystery title
      if (prev.type === 'mystery_card') {
        newQ.title = '';
      }
      if (type === 'multiple_choice') {
        newQ.options = ['Option 1', 'Option 2', 'Option 3', 'Option 4'];
        newQ.correctIndex = 0;
        newQ.rewardCoins = Math.max(1, Number(newQ.rewardCoins) || 1);
      } else if (type === 'true_false') {
        newQ.isTrue = true;
        newQ.explanation = '';
        newQ.rewardCoins = Math.max(1, Number(newQ.rewardCoins) || 1);
      } else if (type === 'open_trivia') {
        newQ.answer = '';
        newQ.rewardCoins = Math.max(1, Number(newQ.rewardCoins) || 1);
      } else if (type === 'unscramble') {
        newQ.targetWord = 'WORD';
        newQ.scrambledLetters = ['W', 'O', 'R', 'D'];
        newQ.rewardCoins = Math.max(1, Number(newQ.rewardCoins) || 1);
      } else if (type === 'mystery_card') {
        newQ.title = 'Special Mystery Card';
        newQ.description =
          'You uncovered a Special Mystery Card! Pick a lucky mystery card for bonus coins, power-ups, or chaotic Mario surprises!';
        newQ.rewardCoins = 0;
      }
      return newQ as GameQuestion;
    });
  };

  // Cloud backup handlers
  const handleSaveToCloud = async () => {
    if (!onSaveCloud) return;
    flushSave();
    setIsCloudBusy(true);
    sounds.playSaveCloud();
    try {
      await onSaveCloud();
      toast.success('Question Deck Synced to Google Drive', {
        description: `All ${blocks.length} questions backed up to your Google Drive.`,
        duration: 3500,
      });
    } catch {
      toast.error('Google Drive Sync Failed', {
        description: 'Unable to connect to Google Drive.',
      });
    } finally {
      setIsCloudBusy(false);
    }
  };

  const handleLoadFromCloud = async () => {
    if (!onLoadCloud) return;
    setIsCloudBusy(true);
    sounds.playCloudSync();
    try {
      await onLoadCloud();
      toast.info('Restored from Google Drive', {
        description: 'Downloaded your question deck from Google Drive.',
        duration: 3500,
      });
    } catch {
      toast.error('Restore Failed', {
        description: 'Unable to load cloud questions.',
      });
    } finally {
      setIsCloudBusy(false);
    }
  };

  // Block metrics for navigator
  const isBlockFilled = useCallback((b: BlockState) => {
    const q = b.id === currentBlock.id ? editingQuestion : b.question;
    return Boolean(q.title && q.title.trim().length > 0 && q.title !== 'Blank Question') || q.type === 'mystery_card';
  }, [currentBlock.id, editingQuestion]);

  const filledBlocksCount = useMemo(() => {
    return activeBlocks.filter(isBlockFilled).length;
  }, [activeBlocks, isBlockFilled]);

  // Shrinking only removes empty blocks from the end, so the deck can't go below the last written block
  const minSafeCount = useMemo(() => {
    let lastFilled = 0;
    activeBlocks.forEach((b, i) => {
      if (isBlockFilled(b)) lastFilled = i + 1;
    });
    return Math.max(10, lastFilled);
  }, [activeBlocks, isBlockFilled]);

  // Written blocks with no prompt (a fresh blank deck starts this way)
  const blankPromptBlockIds = useMemo(() => {
    return activeBlocks
      .filter(b => {
        const q = b.id === currentBlock.id ? editingQuestion : b.question;
        return q.type !== 'mystery_card' && !(q.title && q.title.trim());
      })
      .map(b => b.id);
  }, [activeBlocks, currentBlock.id, editingQuestion]);

  const filteredBlocks = useMemo(() => {
    let result = activeBlocks;
    if (blockFilter === 'filled') result = activeBlocks.filter(isBlockFilled);
    else if (blockFilter === 'empty') result = activeBlocks.filter(b => !isBlockFilled(b));

    if (isStateMode && stateSearch.trim()) {
      const term = stateSearch.trim().toLowerCase();
      result = result.filter(b => {
        const st = US_STATES[b.id - 1];
        if (!st) return false;
        return st.id.toLowerCase().includes(term) || st.name.toLowerCase().includes(term);
      });
    }

    if (typeFilter !== 'all') {
      result = result.filter(b => {
        const q = b.id === currentBlock.id ? editingQuestion : b.question;
        return q.type === typeFilter;
      });
    }

    if (sortByType) {
      const typeRank: Record<QuestionType, number> = {
        open_trivia: 1,
        multiple_choice: 2,
        true_false: 3,
        unscramble: 4,
        mystery_card: 5,
      };
      result = [...result].sort((a, b) => {
        const qa = a.id === currentBlock.id ? editingQuestion : a.question;
        const qb = b.id === currentBlock.id ? editingQuestion : b.question;
        const diff = (typeRank[qa.type] || 99) - (typeRank[qb.type] || 99);
        return diff !== 0 ? diff : a.id - b.id;
      });
    }

    return result;
  }, [activeBlocks, blockFilter, isBlockFilled, isStateMode, stateSearch, typeFilter, sortByType, editingQuestion, currentBlock.id]);

  const currentState = isStateMode ? US_STATES[currentBlock.id - 1] : undefined;
  const prevState = isStateMode && selectedBlockId > 1 ? US_STATES[selectedBlockId - 2] : undefined;
  const nextState = isStateMode && selectedBlockId < activeBlocks.length ? US_STATES[selectedBlockId] : undefined;

  const renderTypeSpecificFields = () => {
    if (editingQuestion.type === 'mystery_card') {
      return (
        <div className="bg-amber-900/40 p-4 rounded-2xl border border-amber-500/50 shadow-inner">
          <p className="text-amber-300 text-sm font-bold flex items-center gap-2">
            <Star className="w-5 h-5 text-amber-300 fill-amber-300" />
            Special Mystery Card Block
          </p>
          <p className="text-amber-200/80 text-xs mt-1">
            When players choose this block, the reward roulette wheel triggers instead of a question.
          </p>
        </div>
      );
    }

    if (editingQuestion.type === 'multiple_choice') {
      const q = editingQuestion as MultipleChoiceQuestion;
      return (
        <div className="space-y-3 bg-black/20 p-3.5 rounded-2xl border border-white/10">
          <label className="text-xs font-bold text-indigo-200 block">
            Options & Correct Answer:
          </label>
          {q.options.map((opt, idx) => (
            <div key={idx} className="flex items-center gap-2.5">
              <input
                type="radio"
                name={`mc-answer-${currentBlock.id}`}
                checked={q.correctIndex === idx}
                onChange={() => updateDraftQuestion(prev => ({ ...prev, correctIndex: idx }))}
                className="w-4 h-4 text-emerald-500 focus:ring-emerald-500 bg-black/40 border-white/20 cursor-pointer"
                title="Mark as correct answer"
              />
              <input
                type="text"
                value={opt}
                onChange={(e) => {
                  const val = e.target.value;
                  updateDraftQuestion((prev: any) => {
                    const newOptions = [...(prev.options || [])];
                    newOptions[idx] = val;
                    return { ...prev, options: newOptions };
                  });
                }}
                placeholder={`Option ${idx + 1}`}
                className={`flex-1 bg-black/40 border rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:ring-2 ${
                  q.correctIndex === idx
                    ? 'border-emerald-500/60 focus:ring-emerald-400/60 bg-emerald-950/20'
                    : 'border-white/20 focus:ring-indigo-400/60'
                }`}
              />
              {q.correctIndex === idx && (
                <span className="text-[0.6875rem] font-bold text-emerald-400 shrink-0 px-2 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-500/30">
                  Correct
                </span>
              )}
            </div>
          ))}
        </div>
      );
    }

    if (editingQuestion.type === 'true_false') {
      const q = editingQuestion as TrueFalseQuestion;
      const isTrue = q.isTrue ?? true;
      return (
        <div className="space-y-3 bg-black/20 p-3.5 rounded-2xl border border-white/10">
          <label className="text-xs font-bold text-indigo-200 block">
            Correct Answer:
          </label>
          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => updateDraftQuestion(prev => ({ ...prev, isTrue: true }))}
              className={`p-3 rounded-2xl border-2 flex items-center justify-center gap-2.5 text-base sm:text-lg transition-colors cursor-pointer ${
                isTrue
                  ? 'bg-emerald-600 text-white border-emerald-300 ring-4 ring-emerald-400/50 shadow-lg font-black'
                  : 'bg-slate-800/80 hover:bg-slate-700 text-slate-300 border-white/15'
              }`}
            >
              <Check className="w-5 h-5 text-emerald-300" />
              <span>TRUE</span>
            </button>
            <button
              type="button"
              onClick={() => updateDraftQuestion(prev => ({ ...prev, isTrue: false }))}
              className={`p-3 rounded-2xl border-2 flex items-center justify-center gap-2.5 text-base sm:text-lg transition-colors cursor-pointer ${
                !isTrue
                  ? 'bg-rose-600 text-white border-rose-300 ring-4 ring-rose-400/50 shadow-lg font-black'
                  : 'bg-slate-800/80 hover:bg-slate-700 text-slate-300 border-white/15'
              }`}
            >
              <X className="w-5 h-5 text-rose-300" />
              <span>FALSE</span>
            </button>
          </div>
          <div>
            <label className="text-xs font-bold text-indigo-200 block mb-1">
              Explanation (optional fact shown after answer):
            </label>
            <input
              type="text"
              value={q.explanation || ''}
              onChange={(e) => {
                const val = e.target.value;
                updateDraftQuestion(prev => ({ ...prev, explanation: val }));
              }}
              placeholder="e.g. Kyoto was the capital of Japan for over a thousand years."
              className="w-full bg-black/40 border border-white/20 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:ring-2 focus:ring-indigo-400/60"
            />
          </div>
        </div>
      );
    }

    if (editingQuestion.type === 'open_trivia') {
      const q = editingQuestion as OpenTriviaQuestion;
      return (
        <div className="space-y-3 bg-black/20 p-3.5 rounded-2xl border border-white/10">
          <div>
            <label className="text-xs font-bold text-indigo-200 block mb-1">
              Correct Answer:
            </label>
            <input
              type="text"
              value={q.answer || ''}
              onChange={(e) => {
                const val = e.target.value;
                updateDraftQuestion(prev => ({ ...prev, answer: val }));
              }}
              placeholder="e.g. Mount Fuji"
              className="w-full bg-black/40 border border-white/20 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:ring-2 focus:ring-indigo-400/60"
            />
          </div>
          <div>
            <label className="text-xs font-bold text-indigo-200 block mb-1">
              Hint (optional):
            </label>
            <input
              type="text"
              value={q.hint || ''}
              onChange={(e) => {
                const val = e.target.value;
                updateDraftQuestion(prev => ({ ...prev, hint: val }));
              }}
              placeholder="e.g. eat → eaten"
              className="w-full bg-black/40 border border-white/20 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:ring-2 focus:ring-indigo-400/60"
            />
          </div>
        </div>
      );
    }

    if (editingQuestion.type === 'unscramble') {
      const q = editingQuestion as UnscrambleQuestion;
      return (
        <div className="bg-black/20 p-3.5 rounded-2xl border border-white/10 space-y-2">
          <label className="text-xs font-bold text-indigo-200 block">
            Target Word to Unscramble:
          </label>
          <input
            type="text"
            value={q.targetWord || ''}
            onChange={(e) => {
              const val = e.target.value.toUpperCase();
              updateDraftQuestion(prev => ({
                ...prev,
                targetWord: val,
                scrambledLetters: shuffleWordLetters(val),
              }));
            }}
            placeholder="e.g. NINTENDO"
            className="w-full bg-black/40 border border-white/20 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:ring-2 focus:ring-indigo-400/60"
          />
          <p className="text-[0.6875rem] text-white/50">
            Letters are scrambled automatically for the students during the game.
          </p>
        </div>
      );
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900 overflow-hidden">
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.15 }}
        className="relative w-full h-full bg-slate-900 overflow-hidden flex flex-col"
      >
        {/* Header: where you are on the left; save state, More and Play on the right */}
        <div className="bg-slate-950 px-3 sm:px-5 h-14 text-white grid grid-cols-[1fr_auto] items-center gap-3 border-b border-white/10 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            {view === 'editor' ? (
              <button
                type="button"
                onClick={handleBackToDecks}
                className="flex items-center gap-1.5 pl-2 pr-3 py-1.5 rounded-xl text-slate-300 hover:text-white hover:bg-white/10 text-sm font-semibold transition-colors cursor-pointer shrink-0"
                title="Save and go back to My Decks"
              >
                <ArrowLeft className="w-4 h-4" />
                <span className="hidden sm:inline">My Decks</span>
              </button>
            ) : view === 'decks' && standalone ? (
              <button
                type="button"
                onClick={() => {
                  sounds.playClick();
                  setView('games');
                }}
                className="flex items-center gap-1.5 pl-2 pr-3 py-1.5 rounded-xl text-slate-300 hover:text-white hover:bg-white/10 text-sm font-semibold transition-colors cursor-pointer shrink-0"
                title="Back to all game question banks"
              >
                <ArrowLeft className="w-4 h-4" />
                <span className="hidden sm:inline">All Games</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={handleClose}
                className="flex items-center gap-1.5 pl-2 pr-3 py-1.5 rounded-xl text-slate-300 hover:text-white hover:bg-white/10 text-sm font-semibold transition-colors cursor-pointer shrink-0"
                title={standalone ? 'Go back to Activity Library' : 'Go back to the game'}
              >
                <ArrowLeft className="w-4 h-4" />
                <span className="hidden sm:inline">{standalone ? 'Activity Library' : 'Back to game'}</span>
              </button>
            )}
            <div className="min-w-0 leading-tight">
              <h2 className="text-lg font-bold text-white truncate">
                {view === 'editor'
                  ? 'Question Editor'
                  : view === 'games'
                  ? 'Question Studio'
                  : activeCategory === 'us_states'
                  ? 'Invade the USA — Question Bank'
                  : 'Super Quiz Adventure — Question Bank'}
              </h2>
              <p className="text-xs text-slate-400 truncate">
                {view === 'editor'
                  ? editingDeck?.name
                  : view === 'games'
                  ? 'Choose a game to manage its question banks'
                  : standalone
                  ? activeCategory === 'us_states'
                    ? '50-State US Map Takeover decks'
                    : 'Blast & Classic classroom decks'
                  : `Playing: ${currentActiveBankName || 'built-in questions'} · ${activityLabel || (effectiveMode === 'blast' ? 'Blast' : 'Classic')}`}
              </p>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2">
            {view === 'games' ? (
              <AccountMenu />
            ) : (
            <>
            {view === 'editor' && (
              <div className="hidden sm:flex items-center gap-2">
                <span
                  className={`flex items-center gap-1 text-xs font-semibold ${
                    deckSaveState === 'error'
                      ? 'text-rose-300'
                      : saveStatus === 'saving' || deckSaveState === 'saving' || deckSaveState === 'local_only'
                      ? 'text-amber-300'
                      : 'text-slate-400'
                  }`}
                  aria-live="polite"
                >
                  {deckSaveState === 'error' ? (
                    'Not saved'
                  ) : saveStatus === 'saving' || deckSaveState === 'saving' ? (
                    'Saving…'
                  ) : deckSaveState === 'local_only' ? (
                    'Saved locally (Drive sync failed)'
                  ) : (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                      {isLoggedIn && driveConnected ? 'Saved to Google Drive' : 'Saved on this device'}
                    </>
                  )}
                </span>
                {isLoggedIn && !driveConnected && (
                  <button
                    type="button"
                    onClick={async () => {
                      sounds.playClick();
                      const ok = await reconnectDrive();
                      if (ok && editingDeckRef.current) {
                        cloudWarnedRef.current = false;
                        await saveEditingDeck(editingDeckRef.current, currentQuestions());
                      }
                    }}
                    className="px-2 py-1 rounded-lg bg-amber-400/20 hover:bg-amber-400/30 text-amber-200 border border-amber-400/40 text-[0.6875rem] font-semibold cursor-pointer transition-colors"
                    title="Google Drive backup is paused. Reconnect to back up this deck"
                  >
                    Reconnect Drive
                  </button>
                )}
              </div>
            )}

            {/* Less-used actions live in one menu */}
            <div className="relative" ref={moreMenuRef}>
              <button
                type="button"
                onClick={() => {
                  sounds.playClick();
                  setIsMoreMenuOpen(open => !open);
                }}
                aria-haspopup="menu"
                aria-expanded={isMoreMenuOpen}
                className="flex items-center gap-1 px-3 py-1.5 rounded-xl text-slate-300 hover:text-white hover:bg-white/10 border border-white/15 text-sm font-semibold transition-colors cursor-pointer"
              >
                <MoreHorizontal className="w-4 h-4" />
                <span className="hidden md:inline">More</span>
              </button>
              {isMoreMenuOpen && (
                <div role="menu" className="absolute right-0 top-full mt-2 w-64 rounded-xl bg-slate-800 border border-white/15 shadow-2xl py-1.5 z-[60] text-sm">
                  {view === 'decks' && isLiveGame && (
                    <button
                      id="studio-board-export-pdf-btn"
                      role="menuitem"
                      type="button"
                      onClick={() => {
                        sounds.playClick();
                        setIsMoreMenuOpen(false);
                        setIsExportPdfOpen(true);
                      }}
                      className="w-full flex items-center gap-2.5 px-3.5 py-2 text-left text-slate-200 hover:bg-white/10 cursor-pointer"
                    >
                      <FileDown className="w-4 h-4 text-emerald-400 shrink-0" />
                      Download Board Answer Key (PDF)
                    </button>
                  )}
                  {view === 'editor' && (
                    <>
                      <button
                        id="studio-export-pdf-btn"
                        role="menuitem"
                        type="button"
                        onClick={() => {
                          sounds.playClick();
                          setIsMoreMenuOpen(false);
                          flushSave();
                          setIsExportPdfOpen(true);
                        }}
                        className="w-full flex items-center gap-2.5 px-3.5 py-2 text-left text-slate-200 hover:bg-white/10 cursor-pointer"
                      >
                        <FileDown className="w-4 h-4 text-slate-400" />
                        Download PDF
                      </button>
                      <button
                        role="menuitem"
                        type="button"
                        onClick={() => {
                          setIsMoreMenuOpen(false);
                          handleExportJson();
                        }}
                        className="w-full flex items-center gap-2.5 px-3.5 py-2 text-left text-slate-200 hover:bg-white/10 cursor-pointer"
                      >
                        <DownloadCloud className="w-4 h-4 text-slate-400" />
                        Download backup (JSON)
                      </button>
                    </>
                  )}
                  {onBackToLauncher && (
                    <button
                      role="menuitem"
                      type="button"
                      onClick={() => {
                        setIsMoreMenuOpen(false);
                        void guardLeave(() => {
                          onClose();
                          onBackToLauncher();
                        });
                      }}
                      className="w-full flex items-center gap-2.5 px-3.5 py-2 text-left text-slate-200 hover:bg-white/10 cursor-pointer"
                    >
                      <ArrowLeft className="w-4 h-4 text-slate-400" />
                      Activity Library
                    </button>
                  )}
                  <div className="my-1.5 border-t border-white/10" />
                  {isLoggedIn && user ? (
                    <div className="flex items-center gap-2.5 px-3.5 py-2 text-slate-400">
                      <Avatar className="w-5 h-5">
                        {user.photoURL && <AvatarImage src={user.photoURL} alt={user.displayName || ''} referrerPolicy="no-referrer" />}
                        <AvatarFallback className="text-[0.625rem] bg-indigo-800 text-amber-200">
                          {(user.displayName || user.email || 'U')[0].toUpperCase()}
                        </AvatarFallback>
                      </Avatar>
                      <span className="truncate">{user.displayName || user.email}</span>
                      <Cloud className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                    </div>
                  ) : (
                    <button
                      role="menuitem"
                      type="button"
                      onClick={() => {
                        setIsMoreMenuOpen(false);
                        void loginWithGoogle();
                      }}
                      className="w-full flex items-center gap-2.5 px-3.5 py-2 text-left text-slate-200 hover:bg-white/10 cursor-pointer"
                    >
                      <LogIn className="w-4 h-4 text-slate-400" />
                      Sign in to back up decks
                    </button>
                  )}
                </div>
              )}
            </div>

            {view === 'editor' && isDetachedEditor && isLiveGame ? (
              <button
                type="button"
                onClick={handleBackToDecks}
                className="flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold transition-colors cursor-pointer"
                title="Save and return to My Decks"
              >
                <Check className="w-4 h-4" />
                <span>Done</span>
              </button>
            ) : (
              (standalone ? Boolean(onPlayDeck) : (view === 'editor' ? editorFormat === hostFormat : activeCategory === hostFormat) || (!isLiveGame && Boolean(onPlayDeck))) && (
                <button
                  type="button"
                  onClick={handlePlay}
                  className="flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold transition-colors cursor-pointer"
                  title={
                    (view === 'editor' ? editorFormat : activeCategory) === 'us_states'
                      ? 'Launch Invade the USA with this deck'
                      : 'Launch Super Quiz Adventure with this deck'
                  }
                >
                  <Play className="w-4 h-4 fill-current" />
                  <span>Play</span>
                </button>
              )
            )}
            {standalone && <AccountMenu />}
            </>
            )}
          </div>
        </div>

        {/* Deck details: title, optional goal and description; saved with the deck */}
        {view === 'editor' && editingDeck && (
          <div className="bg-slate-950/80 px-4 sm:px-5 py-2.5 border-b border-white/10 grid grid-cols-1 md:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)_minmax(0,1.3fr)] gap-2.5 shrink-0">
            <label className="flex flex-col gap-1 text-xs font-semibold text-slate-300">
              Lesson title
              <input
                value={editingDeck.name}
                maxLength={40}
                onChange={(e) => {
                  updateDeckDetails({ name: e.target.value });
                  if (e.target.value.trim()) handleActiveBankChange(editingDeck.id, e.target.value.trim());
                }}
                onBlur={() => {
                  const name = editingDeck.name.trim() || 'Untitled deck';
                  updateDeckDetails({ name });
                  handleActiveBankChange(editingDeck.id, name);
                }}
                className="bg-black/40 border border-white/15 rounded-lg px-3 py-1.5 text-sm text-white font-semibold focus:outline-none focus:ring-2 focus:ring-indigo-400/50"
              />
            </label>
            <label className="flex flex-col gap-1 text-xs font-semibold text-slate-300">
              <span>Lesson goal <span className="font-normal text-slate-500">(optional, shown above each question)</span></span>
              <input
                value={editingDeck.lessonGoal}
                maxLength={80}
                onChange={(e) => {
                  updateDeckDetails({ lessonGoal: e.target.value });
                  onLessonGoalChange?.(e.target.value);
                }}
                onBlur={() => onLessonGoalCommit?.(editingDeck.lessonGoal)}
                placeholder={theme === 'classic' ? DEFAULT_CLASSIC_LESSON_GOAL : 'Summer vocabulary review'}
                className="bg-black/40 border border-white/15 rounded-lg px-3 py-1.5 text-sm text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-400/50"
              />
            </label>
            <label className="flex flex-col gap-1 text-xs font-semibold text-slate-300">
              <span>Description <span className="font-normal text-slate-500">(optional, only you see it)</span></span>
              <input
                value={editingDeck.description ?? ''}
                maxLength={120}
                onChange={(e) => updateDeckDetails({ description: e.target.value })}
                placeholder="Review for Thursday's 4th graders"
                className="bg-black/40 border border-white/15 rounded-lg px-3 py-1.5 text-sm text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-400/50"
              />
            </label>
          </div>
        )}

        {/* Blank prompts check before leaving */}
        <AnimatePresence>
          {pendingLeave && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 z-[70] bg-black/75 flex items-center justify-center p-4"
              role="alertdialog"
              aria-labelledby="blank-prompts-title"
            >
              <div className="w-full max-w-md bg-slate-900 border border-amber-400/50 rounded-2xl p-5 shadow-2xl space-y-3">
                <h3 id="blank-prompts-title" className="text-lg text-amber-300 flex items-center gap-2">
                  <AlertTriangle className="w-5 h-5" />
                  {isStateMode
                    ? `${blankPromptBlockIds.length} ${blankPromptBlockIds.length === 1 ? 'state has' : 'states have'} no prompt`
                    : `${blankPromptBlockIds.length} ${blankPromptBlockIds.length === 1 ? 'question has' : 'questions have'} no prompt`}
                </h3>
                <p className="text-sm text-slate-300">
                  {isStateMode ? (
                    <>
                      {blankPromptBlockIds.length === 1 ? 'State ' : 'States '}
                      {blankPromptBlockIds
                        .slice(0, 12)
                        .map(id => US_STATES[id - 1]?.id ?? `#${id}`)
                        .join(', ')}
                      {blankPromptBlockIds.length > 12 ? ` and ${blankPromptBlockIds.length - 12} more` : ''}{' '}
                      {blankPromptBlockIds.length === 1 ? 'is' : 'are'} empty and will fall back to other questions during play. Your work is saved either way.
                    </>
                  ) : (
                    <>
                      {blankPromptBlockIds.length === 1 ? 'Block' : 'Blocks'}{' '}
                      {blankPromptBlockIds.slice(0, 12).join(', ')}
                      {blankPromptBlockIds.length > 12 ? ` and ${blankPromptBlockIds.length - 12} more` : ''}{' '}
                      {blankPromptBlockIds.length === 1 ? 'is' : 'are'} empty and will show as blank blocks in the game. Your work is saved either way.
                    </>
                  )}
                </p>
                <div className="flex flex-wrap justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      sounds.playClick();
                      setPendingLeave(null);
                      handleSelectBlock(blankPromptBlockIds[0]);
                    }}
                    className="px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-sm font-semibold cursor-pointer"
                  >
                    {isStateMode && US_STATES[blankPromptBlockIds[0] - 1]
                      ? `Go to ${US_STATES[blankPromptBlockIds[0] - 1].name} (${US_STATES[blankPromptBlockIds[0] - 1].id})`
                      : `Go to block ${blankPromptBlockIds[0]}`}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const leave = pendingLeave;
                      setPendingLeave(null);
                      leave();
                    }}
                    className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-sm font-semibold border border-white/15 cursor-pointer"
                  >
                    Leave anyway
                  </button>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Main Body */}
        {view === 'games' ? (
          <div className="flex-1 min-h-0 overflow-y-auto p-5 sm:p-8 flex flex-col">
            <div className="max-w-5xl w-full mx-auto space-y-6">
              <div>
                <h3 className="text-xl sm:text-2xl font-bold text-white">
                  Game Question Banks
                </h3>
                <p className="text-sm text-slate-400 mt-1">
                  Pick a game below to open and manage only that game&apos;s question decks.
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                {STUDIO_GAME_CARDS.map(card => {
                  const deckCount = gameDeckCounts[card.format] ?? 0;
                  return (
                    <button
                      key={card.format}
                      type="button"
                      onClick={() => {
                        sounds.playPop();
                        setActiveCategory(card.format);
                        setView('decks');
                      }}
                      className={`group text-left rounded-3xl overflow-hidden bg-slate-950/80 border-2 border-white/15 transition-all cursor-pointer flex flex-col shadow-xl ${card.borderHover}`}
                    >
                      <div className="relative aspect-[16/9] w-full overflow-hidden bg-slate-900">
                        <img
                          src={card.image}
                          alt={card.title}
                          className="w-full h-full object-cover object-center transition-transform duration-300 group-hover:scale-105"
                        />
                        <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/30 to-transparent" />
                        <div className="absolute top-3 left-3 flex items-center gap-2">
                          <span className="px-2.5 py-1 rounded-full bg-black/70 border border-white/20 text-[0.6875rem] font-bold uppercase tracking-wider text-white">
                            {card.badge}
                          </span>
                        </div>
                        <div className="absolute top-3 right-3">
                          <span className="px-2.5 py-1 rounded-full bg-black/75 border border-white/20 text-xs font-bold text-amber-200">
                            {deckCount} {deckCount === 1 ? 'deck' : 'decks'}
                          </span>
                        </div>
                      </div>

                      <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                        <div>
                          <span className={`text-xs font-bold uppercase tracking-wider ${card.accentText}`}>
                            {card.subtitle}
                          </span>
                          <h4 className="font-mario text-xl sm:text-2xl text-white mt-0.5">
                            {card.title}
                          </h4>
                          <p className="text-sm text-slate-300 mt-1.5 leading-relaxed">
                            {card.description}
                          </p>
                        </div>

                        <div className="flex items-center justify-between pt-3 border-t border-white/10">
                          <span className="text-sm font-bold text-white group-hover:text-amber-200 transition-colors">
                            Open Question Bank
                          </span>
                          <ChevronRight className="w-5 h-5 text-slate-400 group-hover:text-amber-300 group-hover:translate-x-0.5 transition-all" />
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        ) : view === 'decks' ? (
          <MyDecksPanel
            activeBankId={currentActiveBankId}
            theme={theme}
            hostFormat={hostFormat}
            activeCategory={activeCategory}
            onCategoryChange={setActiveCategory}
            otherActiveBankId={otherActiveBankId}
            onLoadOtherCategory={(d, fmt) => void handleLoadOtherCategory(d, fmt)}
            isLiveGame={isLiveGame}
            liveBoardQuestions={isLiveGame ? blocks.map(b => b.question) : undefined}
            isShuffleEnabled={isShuffleEnabled}
            onPreparedShuffleChange={onPreparedShuffleChange}
            showStarterExamples={true}
            onLoad={handleLoadDeck}
            onPlay={activeCategory === hostFormat || (!isLiveGame && Boolean(onPlayDeck)) ? handlePlay : undefined}
            onEdit={handleEditDeck}
            onActiveDeckRemoved={() => handleActiveBankChange(undefined, undefined)}
          />
        ) : (
          <div className="p-3 sm:p-5 overflow-hidden flex-1 grid grid-cols-1 md:grid-cols-12 gap-3 sm:gap-4 min-h-0">
            {/* Left Block Navigator Rail */}
            <div className="md:col-span-4 bg-slate-950/70 p-3 sm:p-3.5 rounded-2xl border border-white/15 flex flex-col h-full min-h-0 overflow-hidden shadow-inner">
              {/* Header & Filter Chips */}
              <div className="shrink-0 mb-2.5">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-bold text-indigo-300 uppercase tracking-wider">
                    {isStateMode ? 'States' : 'Blocks Navigator'}
                  </span>
                  <span className="text-[0.6875rem] text-emerald-300 font-semibold bg-emerald-950/50 px-2 py-0.5 rounded-full border border-emerald-500/30">
                    {isStateMode
                      ? `${filledBlocksCount} / 50`
                      : `${filledBlocksCount} / ${activeBlocks.length} Filled`}
                  </span>
                </div>

                {/* State Search (US States mode only) */}
                {isStateMode && (
                  <div className="relative mb-2">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={stateSearch}
                      onChange={e => setStateSearch(e.target.value)}
                      placeholder="Search state (e.g. Texas, TX)…"
                      aria-label="Search US states"
                      className="w-full bg-black/40 border border-white/15 rounded-lg pl-8 pr-7 py-1.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:ring-1 focus:ring-fuchsia-400/60"
                    />
                    {stateSearch && (
                      <button
                        type="button"
                        onClick={() => setStateSearch('')}
                        className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
                        aria-label="Clear state search"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                )}

                {/* Question Type Color Legend */}
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 mb-2 px-2 py-1.5 rounded-xl bg-black/40 border border-white/10 text-[0.625rem] text-slate-300">
                  <span className="flex items-center gap-1">
                    <span className="w-2 h-2 rounded-full bg-emerald-400 shadow-[0_0_4px_rgba(52,211,153,0.8)]" />
                    <span>Trivia</span>
                  </span>
                  <span className="flex items-center gap-1">
                    <span className="w-2 h-2 rounded-full bg-sky-400 shadow-[0_0_4px_rgba(56,189,248,0.8)]" />
                    <span>MC</span>
                  </span>
                  <span className="flex items-center gap-1">
                    <span className="w-2 h-2 rounded-full bg-purple-400 shadow-[0_0_4px_rgba(192,132,252,0.8)]" />
                    <span>T/F</span>
                  </span>
                  <span className="flex items-center gap-1">
                    <span className="w-2 h-2 rounded-full bg-amber-400 shadow-[0_0_4px_rgba(251,191,36,0.8)]" />
                    <span>Unscramble</span>
                  </span>
                  {!isStateMode && (
                    <span className="flex items-center gap-1">
                      <span className="w-2 h-2 rounded-full bg-yellow-300 shadow-[0_0_4px_rgba(253,224,71,0.8)]" />
                      <span>Mystery</span>
                    </span>
                  )}
                </div>

                <div className="flex items-center justify-between gap-1 text-[0.6875rem] mb-1.5 flex-wrap">
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        setBlockFilter('all');
                        setTypeFilter('all');
                      }}
                      className={`px-2 py-0.5 rounded-lg font-bold border transition-colors cursor-pointer ${
                        blockFilter === 'all'
                          ? 'bg-indigo-600 text-white border-indigo-400'
                          : 'bg-slate-800/80 text-slate-400 border-white/10 hover:text-white'
                      }`}
                    >
                      All ({activeBlocks.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setBlockFilter('filled')}
                      className={`px-2 py-0.5 rounded-lg font-bold border transition-colors cursor-pointer ${
                        blockFilter === 'filled'
                          ? 'bg-emerald-600 text-white border-emerald-400'
                          : 'bg-slate-800/80 text-slate-400 border-white/10 hover:text-white'
                      }`}
                    >
                      Filled ({filledBlocksCount})
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setBlockFilter('empty');
                        setTypeFilter('all');
                      }}
                      className={`px-2 py-0.5 rounded-lg font-bold border transition-colors cursor-pointer ${
                        blockFilter === 'empty'
                          ? 'bg-slate-700 text-white border-slate-500'
                          : 'bg-slate-800/80 text-slate-400 border-white/10 hover:text-white'
                      }`}
                    >
                      Empty ({activeBlocks.length - filledBlocksCount})
                    </button>
                  </div>

                  {/* Sort by Type Toggle */}
                  <button
                    type="button"
                    onClick={() => setSortByType(prev => !prev)}
                    className={`px-2 py-0.5 rounded-lg font-bold text-[0.625rem] border transition-colors cursor-pointer flex items-center gap-1 ${
                      sortByType
                        ? 'bg-amber-500 text-slate-950 border-amber-300 font-black'
                        : 'bg-slate-800 text-slate-300 border-white/10 hover:text-white'
                    }`}
                    title={
                      sortByType
                        ? 'Viewing grouped by question type'
                        : isStateMode
                        ? 'Viewing alphabetically by state code (AK–WY)'
                        : 'Viewing in numerical board order (1..N)'
                    }
                  >
                    <ArrowDownUp className="w-3 h-3" />
                    <span>{sortByType ? 'Grouped' : isStateMode ? 'A–Z States' : 'Board Order'}</span>
                  </button>
                </div>

                {/* Sub-Filter by Question Type */}
                <div className="flex items-center gap-1 text-[0.625rem] overflow-x-auto pb-0.5 scrollbar-none">
                  {(
                    isStateMode
                      ? (['all', 'open_trivia', 'multiple_choice', 'true_false', 'unscramble'] as const)
                      : (['all', 'open_trivia', 'multiple_choice', 'true_false', 'unscramble', 'mystery_card'] as const)
                  ).map(t => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setTypeFilter(t)}
                      className={`px-1.5 py-0.5 rounded-md font-bold transition-all shrink-0 cursor-pointer ${
                        typeFilter === t
                          ? 'bg-white/20 text-white border border-white/40 shadow-sm'
                          : 'text-slate-400 hover:text-slate-200 bg-black/20'
                      }`}
                    >
                      {t === 'all' && 'All Types'}
                      {t === 'open_trivia' && 'Trivia'}
                      {t === 'multiple_choice' && 'MC'}
                      {t === 'true_false' && 'T/F'}
                      {t === 'unscramble' && 'Unscramble'}
                      {t === 'mystery_card' && 'Mystery'}
                    </button>
                  ))}
                </div>
              </div>

              {/* Blocks Grid with Drag & Drop */}
              <div className="flex-1 min-h-0 overflow-y-auto p-1.5">
                <div className={`grid gap-1.5 ${isStateMode ? 'grid-cols-[repeat(auto-fill,minmax(4.5rem,1fr))]' : 'grid-cols-[repeat(auto-fill,minmax(4rem,1fr))]'}`}>
                  {filteredBlocks.map((b) => {
                    const isCurrent = selectedBlockId === b.id;
                    const q = isCurrent ? editingQuestion : b.question;
                    const isMystery = q.type === 'mystery_card';
                    const hasEmptyPromptWarning = !isMystery && (!q.title || !q.title.trim());
                    const filled = Boolean(q.title && q.title.trim().length > 0 && q.title !== 'Blank Question');
                    const hasImage = Boolean(q.imageUrl || q.image);
                    const isBeingDragged = draggedBlockId === b.id;
                    const isDragOver = dragOverBlockId === b.id && draggedBlockId !== b.id;
                    const tileState = isStateMode ? US_STATES[b.id - 1] : undefined;

                    // Question type color dot
                    const typeDotColor =
                      q.type === 'open_trivia'
                        ? 'bg-emerald-400 shadow-[0_0_4px_rgba(52,211,153,0.8)]'
                        : q.type === 'multiple_choice'
                        ? 'bg-sky-400 shadow-[0_0_4px_rgba(56,189,248,0.8)]'
                        : q.type === 'true_false'
                        ? 'bg-purple-400 shadow-[0_0_4px_rgba(192,132,252,0.8)]'
                        : q.type === 'unscramble'
                        ? 'bg-amber-400 shadow-[0_0_4px_rgba(251,191,36,0.8)]'
                        : 'bg-yellow-300 shadow-[0_0_4px_rgba(253,224,71,0.8)]';

                    return (
                      <button
                        key={b.id}
                        type="button"
                        draggable
                        onDragStart={(e) => {
                          setDraggedBlockId(b.id);
                          e.dataTransfer.setData('text/plain', String(b.id));
                          e.dataTransfer.effectAllowed = 'move';
                        }}
                        onDragOver={(e) => {
                          e.preventDefault();
                          e.dataTransfer.dropEffect = 'move';
                          if (dragOverBlockId !== b.id) {
                            setDragOverBlockId(b.id);
                          }
                        }}
                        onDragLeave={() => {
                          if (dragOverBlockId === b.id) {
                            setDragOverBlockId(null);
                          }
                        }}
                        onDrop={(e) => {
                          e.preventDefault();
                          setDragOverBlockId(null);
                          const sourceIdStr = e.dataTransfer.getData('text/plain');
                          const sourceId = parseInt(sourceIdStr, 10);
                          setDraggedBlockId(null);
                          if (!isNaN(sourceId) && sourceId !== b.id) {
                            const fromIdx = activeBlocks.findIndex(item => item.id === sourceId);
                            const toIdx = activeBlocks.findIndex(item => item.id === b.id);
                            if (fromIdx !== -1 && toIdx !== -1) {
                              if (isStateMode) {
                                handleSwapStates(fromIdx, toIdx);
                              } else {
                                handleReorder(fromIdx, toIdx);
                              }
                            }
                          }
                        }}
                        onClick={() => handleSelectBlock(b.id)}
                        className={`aspect-square p-1.5 rounded-xl border transition-all cursor-grab active:cursor-grabbing relative flex flex-col items-center justify-center ${
                          isStateMode ? 'text-base' : 'text-lg'
                        } ${
                          isBeingDragged
                            ? 'opacity-40 scale-95 border-dashed border-yellow-400'
                            : isDragOver
                            ? 'ring-2 ring-yellow-400 bg-indigo-900/60 scale-105 z-20 shadow-lg'
                            : isCurrent
                            ? 'bg-amber-400 text-slate-950 border-amber-400 shadow-sm z-10'
                            : isMystery
                            ? 'bg-amber-950/50 text-amber-300 border-amber-500/40 hover:bg-amber-900/60'
                            : filled
                            ? 'bg-slate-800/90 text-slate-100 border-white/20 hover:bg-slate-700'
                            : 'bg-slate-900/60 text-slate-400 border-white/10 hover:bg-slate-800/60'
                        } ${hasEmptyPromptWarning && !isCurrent ? 'ring-1 ring-rose-500/60' : ''}`}
                        title={
                          tileState
                            ? `${tileState.name} (${tileState.id}): ${q.type.replace('_', ' ')} (Drag onto another state to swap)`
                            : `Block #${b.id}: ${q.type.replace('_', ' ')} (Drag to reorder)`
                        }
                      >
                        {tileState ? (
                          <>
                            <span className="font-bold leading-none">{tileState.id}</span>
                            <span
                              className={`text-[0.5625rem] leading-tight mt-0.5 max-w-full truncate px-0.5 ${
                                isCurrent ? 'text-slate-900/80 font-semibold' : 'text-slate-400'
                              }`}
                            >
                              {tileState.name}
                            </span>
                          </>
                        ) : (
                          b.id
                        )}

                        {/* Color-coded dot indicator for question type */}
                        {!isCurrent && (
                          <span
                            className={`absolute top-1 left-1 w-1.5 h-1.5 rounded-full ${typeDotColor}`}
                            title={`Type: ${q.type}`}
                          />
                        )}

                        {/* Warning outline icon if question prompt is empty */}
                        {hasEmptyPromptWarning && !isCurrent && (
                          <span className="absolute top-0.5 right-0.5 text-[0.5rem] text-rose-400" title="Question prompt is empty">
                            ⚠️
                          </span>
                        )}

                        {/* Mystery block star */}
                        {isMystery && (
                          <span className="absolute -top-1 -right-1 text-[0.5rem]">⭐</span>
                        )}

                        {/* Image clue icon */}
                        {hasImage && !isMystery && (
                          <span className="absolute -bottom-1 -right-1 text-[0.5625rem] drop-shadow">🖼️</span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Navigator Bottom Bar: Block Ordering, Total Questions Stepper & Shuffled/Sequential Toggle */}
              <div className="shrink-0 mt-2.5 pt-2.5 border-t border-white/10 space-y-2">
                {isStateMode ? (
                  <div className="flex items-center justify-center bg-slate-900/90 px-2.5 py-2 rounded-xl border border-fuchsia-400/20 text-[0.6875rem] text-slate-400">
                    Drag any state onto another to swap
                  </div>
                ) : (
                  <>
                    <div className="flex items-center justify-between gap-2 bg-slate-900/90 p-2 rounded-xl border border-white/10">
                      <span className="text-[0.6875rem] font-bold text-indigo-200 shrink-0">
                        Block #{selectedBlockId}:
                      </span>
                      <div className="flex items-center gap-1 flex-wrap justify-end">
                        <button
                          type="button"
                          disabled={selectedBlockId <= 1}
                          onClick={() => handleShiftBlock('left')}
                          className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-30 text-slate-200 border border-white/15 text-[0.625rem] font-bold transition-colors cursor-pointer flex items-center gap-1"
                          aria-label="Move block earlier"
                          title="Move this question earlier (swap with previous block)"
                        >
                          <span>◀</span>
                          <span>Shift</span>
                        </button>
                        <button
                          type="button"
                          disabled={selectedBlockId >= activeBlocks.length}
                          onClick={() => handleShiftBlock('right')}
                          className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-30 text-slate-200 border border-white/15 text-[0.625rem] font-bold transition-colors cursor-pointer flex items-center gap-1"
                          aria-label="Move block later"
                          title="Move this question later (swap with next block)"
                        >
                          <span>Shift</span>
                          <span>▶</span>
                        </button>
                        <button
                          type="button"
                          disabled={activeBlocks.length >= 60}
                          onClick={() => handleInsertQuestionAfter(selectedBlockId)}
                          className="px-2 py-1 rounded-lg bg-indigo-600/80 hover:bg-indigo-500 disabled:opacity-30 text-white border border-indigo-300/40 text-[0.625rem] font-bold transition-all cursor-pointer flex items-center gap-1 shadow-sm active:scale-95"
                          title="Insert a blank question block immediately after this one"
                        >
                          <Plus className="w-3 h-3 text-yellow-300" />
                          <span>Insert After</span>
                        </button>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 bg-slate-900/90 p-2 rounded-xl border border-white/10">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="text-[0.6875rem] font-bold text-indigo-200">Deck Size:</span>
                        <span className="text-xs text-amber-300">
                          {totalCount} blocks
                        </span>
                      </div>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          disabled={totalCount <= minSafeCount}
                          onClick={() => handleTotalCountChange(totalCount - 1)}
                          className="w-6 h-6 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-30 text-white font-bold text-xs flex items-center justify-center border border-white/15 cursor-pointer active:scale-95"
                          title={totalCount <= minSafeCount && minSafeCount > 10
                            ? `Block ${minSafeCount} has a question. Delete blocks individually to go smaller.`
                            : 'Remove an empty block from the end'}
                        >
                          -
                        </button>
                        <input
                          type="number"
                          min={10}
                          max={60}
                          value={deckSizeInput}
                          onChange={(e) => setDeckSizeInput(e.target.value)}
                          onBlur={commitDeckSizeInput}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              commitDeckSizeInput();
                              (e.currentTarget as HTMLInputElement).blur();
                            }
                          }}
                          className="w-11 h-6 bg-black/60 border border-white/20 rounded-lg text-center text-xs text-yellow-300 focus:outline-none focus:ring-1 focus:ring-amber-400"
                        />
                        <button
                          type="button"
                          disabled={totalCount >= 60}
                          onClick={() => handleTotalCountChange(totalCount + 1)}
                          className="w-6 h-6 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-30 text-white font-bold text-xs flex items-center justify-center border border-white/15 cursor-pointer active:scale-95"
                          title="Increase total questions"
                        >
                          +
                        </button>
                      </div>
                    </div>
                    {totalCount <= minSafeCount && minSafeCount > 10 && (
                      <p className="text-[0.6875rem] text-slate-400 px-1 -mt-1">
                        Smallest size that keeps your questions is {minSafeCount}. To go smaller, delete blocks one at a time.
                      </p>
                    )}
                  </>
                )}

                <div className="flex items-center justify-between gap-2">
                  <span className="text-[0.6875rem] font-semibold text-slate-300">Order</span>
                  <ToggleGroup
                    type="single"
                    value={isShuffleEnabled ? 'shuffle' : 'sequential'}
                    // Single toggle groups emit '' when the active item is clicked again; keep the current order
                    onValueChange={(value) => {
                      if (value) handleSetShuffle(value === 'shuffle');
                    }}
                    aria-label="Question order"
                    className="flex-1"
                  >
                    <ToggleGroupItem
                      value="sequential"
                      title={
                        isStateMode
                          ? 'Each question stays on its assigned US state'
                          : 'Questions appear in order 1, 2, 3…'
                      }
                    >
                      <ArrowDownUp />
                      {isStateMode ? 'Pinned' : 'Sequential'}
                    </ToggleGroupItem>
                    <ToggleGroupItem
                      value="shuffle"
                      title={
                        isStateMode
                          ? 'Questions are shuffled across states when the activity starts'
                          : 'Questions are shuffled when the game starts'
                      }
                    >
                      <Shuffle />
                      {isStateMode ? 'Shuffle' : 'Auto-Shuffle'}
                    </ToggleGroupItem>
                  </ToggleGroup>
                </div>
              </div>
            </div>

            {/* Right Editor Pane */}
            <div className="md:col-span-8 bg-slate-950/60 rounded-2xl border border-white/15 flex flex-col h-full min-h-0 overflow-hidden shadow-xl">
              {/* Header: Block Info & Question Type Selector */}
              <div className="p-3.5 sm:p-4 border-b border-white/15 bg-slate-900/70 flex flex-col gap-2.5 shrink-0">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <div className="leading-tight">
                      <span className="block text-[0.6875rem] font-semibold uppercase tracking-wider text-slate-400">
                        {isStateMode ? 'State Question' : 'Question Editor'}
                      </span>
                      <h3 className="text-xl text-yellow-300 flex items-center gap-2">
                        <span>{isStateMode && currentState ? currentState.name : `Block #${currentBlock.id}`}</span>
                        {isStateMode && currentState && (
                          <span className="text-xs font-bold px-2 py-0.5 rounded-md bg-fuchsia-500/25 text-fuchsia-200 border border-fuchsia-400/40">
                            {currentState.id}
                          </span>
                        )}
                      </h3>
                    </div>
                    <span className="text-[0.625rem] bg-indigo-500/20 text-indigo-300 px-2.5 py-0.5 rounded-full border border-indigo-400/30 font-bold uppercase tracking-wider">
                      {editingQuestion.type.replace('_', ' ')}
                    </span>
                  </div>

                  {/* Delete Block Button (hidden for fixed 50-state decks) */}
                  {!isStateMode && (
                    <button
                      type="button"
                      disabled={activeBlocks.length <= 1}
                      onClick={handleDeleteCurrentBlock}
                      className="px-2.5 py-1.5 rounded-lg bg-rose-950/60 hover:bg-rose-900/80 disabled:opacity-30 text-rose-300 border border-rose-400/40 text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 shadow-sm active:scale-95"
                      title="Delete this question block (shifts following questions earlier)"
                    >
                      <Trash2 className="w-3.5 h-3.5 text-rose-400" />
                      <span>Delete</span>
                    </button>
                  )}
                </div>

                {/* Segmented Type Switcher */}
                <div className="flex flex-wrap gap-2">
                  {(
                    isStateMode
                      ? (['multiple_choice', 'true_false', 'unscramble', 'open_trivia'] as QuestionType[])
                      : (['multiple_choice', 'true_false', 'unscramble', 'open_trivia', 'mystery_card'] as QuestionType[])
                  ).map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => handleTypeChange(t)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                        editingQuestion.type === t
                          ? 'bg-indigo-600 text-white border-indigo-300 shadow glass-glow-blue'
                          : 'bg-slate-800/80 text-slate-300 border-white/10 hover:bg-slate-700'
                      }`}
                    >
                      {t === 'multiple_choice' && '🖼️ Multiple Choice'}
                      {t === 'true_false' && '⚖️ True or False'}
                      {t === 'unscramble' && '🔤 Unscramble'}
                      {t === 'open_trivia' && '🎁 Open Trivia'}
                      {t === 'mystery_card' && '⭐ Mystery Card'}
                    </button>
                  ))}
                </div>
              </div>

              {/* Scrollable Form Fields */}
              <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-5 space-y-4 [scrollbar-gutter:stable]">
                {/* Empty Question Warning Banner */}
                {editingQuestion.type !== 'mystery_card' && (!editingQuestion.title || !editingQuestion.title.trim()) && (
                  <div className="flex items-center gap-2.5 px-3.5 py-2.5 rounded-2xl bg-rose-950/60 border border-rose-500/50 text-rose-300 text-xs font-semibold">
                    <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
                    <span>⚠️ Question prompt is empty! Enter a question prompt or title below so students can see it in game.</span>
                  </div>
                )}

                {/* Prompt Field */}
                {effectiveEditorTheme === 'classic' || isStateMode ? (
                  <PromptMarkField
                    value={editingQuestion.title}
                    onChange={(title) => updateDraftQuestion(prev => ({ ...prev, title }))}
                    onEnter={handleNextBlock}
                  />
                ) : (
                  <div>
                    <label className="text-xs font-bold text-indigo-200 block mb-1">
                      Question Prompt / Title:
                    </label>
                    <input
                      type="text"
                      value={editingQuestion.title}
                      onChange={(e) => {
                        const val = e.target.value;
                        updateDraftQuestion(prev => ({ ...prev, title: val }));
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleNextBlock();
                        }
                      }}
                      placeholder="e.g. Where is the Eiffel Tower located?"
                      className="w-full bg-black/40 border border-white/20 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:ring-2 focus:ring-indigo-400/60"
                    />
                  </div>
                )}

                {/* Description / Clue (Optional for other themes) */}
                {editingQuestion.type !== 'mystery_card' && effectiveEditorTheme !== 'classic' && !isStateMode && (
                  <div>
                    <label className="text-xs font-bold text-indigo-200 block mb-1">
                      Description / Clue (Optional):
                    </label>
                    <textarea
                      value={editingQuestion.description || ''}
                      onChange={(e) => {
                        const val = e.target.value;
                        updateDraftQuestion(prev => ({ ...prev, description: val }));
                      }}
                      rows={2}
                      placeholder="Optional extra hints for players"
                      className="w-full bg-black/40 border border-white/20 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:ring-2 focus:ring-indigo-400/60"
                    />
                  </div>
                )}

                {/* Type Specific Fields */}
                {renderTypeSpecificFields()}

                {/* Image Clue Upload & Link */}
                {editingQuestion.type !== 'mystery_card' && (
                  <div className="pt-2 border-t border-white/10">
                    <ImageUploader
                      currentImageUrl={editingQuestion.imageUrl || editingQuestion.image}
                      onImageChange={(newImg) => {
                        updateDraftQuestion(prev => ({
                          ...prev,
                          imageUrl: newImg,
                          image: undefined,
                        }));
                      }}
                      isLoggedIn={isLoggedIn}
                      userEmail={user?.displayName || user?.email}
                      onPromptLogin={loginWithGoogle}
                      titlePrompt={isStateMode && currentState ? `${currentState.name} (${currentState.id})` : `Block #${currentBlock.id}`}
                      questionType={editingQuestion.type}
                    />
                  </div>
                )}

              </div>

              {/* Bottom Action Bar */}
              <div className="p-3 sm:px-5 bg-slate-900/95 border-t border-white/15 flex flex-wrap items-center justify-between gap-3 shrink-0">
                {/* Left: Clear Question & Reset Block */}
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleClearCurrent}
                    className="px-3 py-1.5 bg-rose-950/40 hover:bg-rose-900/60 text-rose-300 rounded-xl text-xs font-bold border border-rose-500/30 flex items-center gap-1.5 transition-colors cursor-pointer"
                    title="Empties prompt and answers for this block (with undo)"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Clear Question</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleResetCurrentToDefault}
                    className="px-3 py-1.5 bg-slate-800/80 hover:bg-slate-700 text-slate-300 rounded-xl text-xs font-bold border border-white/15 flex items-center gap-1.5 transition-colors cursor-pointer"
                    title={isStateMode ? 'Restore standard question for this state' : 'Restore standard curriculum question for this block'}
                  >
                    <RotateCcw className="w-3.5 h-3.5 text-sky-400" />
                    <span>{isStateMode ? 'Reset State' : 'Reset Block'}</span>
                  </button>
                </div>

                {/* Right: Quick Block / State Navigation */}
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handlePrevBlock}
                    disabled={selectedBlockId <= 1}
                    className="px-3.5 py-1.5 bg-slate-800/80 hover:bg-slate-700 disabled:opacity-40 text-slate-200 rounded-xl text-xs font-bold border border-white/15 flex items-center gap-1 transition-colors cursor-pointer"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                    <span>{isStateMode && prevState ? `Prev (${prevState.id})` : 'Prev Block'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleNextBlock}
                    disabled={selectedBlockId >= activeBlocks.length}
                    className="px-4 py-1.5 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-white rounded-xl text-xs font-bold border border-indigo-400/50 flex items-center gap-1 transition-colors cursor-pointer shadow"
                  >
                    <span>{isStateMode && nextState ? `Next (${nextState.id})` : 'Next Block'}</span>
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </motion.div>

      {/* Export Deck as PDF Modal */}
      <AnimatePresence>
        {isExportPdfOpen && (
          <ExportPdfModal
            questions={
              view === 'decks'
                ? blocks.map(b => b.question)
                : activeBlocks.map(b =>
                    b.id === currentBlock.id
                      ? { ...editingQuestion, title: legacySlashesToMarks(editingQuestion.title) }
                      : b.question
                  )
            }
            deckName={editingDeck?.name || currentActiveBankName || (THEME_UI[effectiveEditorTheme]?.gameTitle ?? 'ESL Quiz Deck')}
            lessonGoal={editingDeck?.lessonGoal ?? lessonGoal}
            theme={view === 'decks' ? theme : effectiveEditorTheme}
            deckFormat={view === 'decks' ? hostFormat : editorFormat}
            isBoardOrder={isLiveGame && (view === 'decks' || !isDetachedEditor)}
            autoShuffleEnabled={view === 'editor' ? isShuffleEnabled : false}
            onPreparedShuffleChange={onPreparedShuffleChange}
            onClose={() => setIsExportPdfOpen(false)}
          />
        )}
      </AnimatePresence>
    </div>
  );
});
