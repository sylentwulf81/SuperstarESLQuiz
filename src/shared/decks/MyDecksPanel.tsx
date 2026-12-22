import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertTriangle,
  ArrowDownUp,
  ArrowRightLeft,
  Check,
  ChevronDown,
  ChevronRight,
  CloudDownload,
  Copy,
  FileDown,
  Folder,
  FolderPlus,
  Layers,
  Loader2,
  Map as MapIcon,
  Pencil,
  Play,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { DeckFormat, GameTheme, Question, QuestionType, UNIFIED_MARIO_DECK_THEME } from '@/shared/types';
import { useAuth } from '@/shared/context/AuthContext';
import { STARTER_QUESTION_BANKS, QuestionBank } from '@/games/mario-blast-classic/data/questionBanks';
import { countTrailingDefaultFiller, isAutoShuffleEnabled, makeBlankQuestion } from '@/games/mario-party-quiz/createBlocks';
import { ExportPdfModal } from '@/shared/components/ExportPdfModal';
import { MarkedPrompt } from '@/shared/components/MarkedPrompt';
import { hasValidDriveToken, pickAndReadDriveJsonFile } from '@/shared/utils/googleDrive';
import { sounds } from '@/shared/utils/sound';
import {
  adaptQuestionsToBlocks,
  adaptQuestionsToUsStates,
  getDeckFormat,
  getFormatForTheme,
  makeBlankStateQuestions,
  parseImportedDeckJson,
} from './deckFormat';
import {
  Deck,
  deleteLocalDeck,
  findDecksNeedingCloudSync,
  loadAllLocalDecks,
  loadLocalDecks,
  loadStoredFolders,
  mergeDecksByUpdatedAt,
  newDeckId,
  parseUpdatedAt,
  persistDeck,
  saveStoredFolders,
  waitForPendingSaves,
} from './deckLibrary';

interface MyDecksPanelProps {
  /** The deck the game is currently using. */
  activeBankId?: string;
  /** Theme for persisting pre-game prepared shuffles. */
  theme?: GameTheme;
  /** Host activity deck format (defaults to theme's format). */
  hostFormat?: DeckFormat;
  /** Currently selected category tab. */
  activeCategory: DeckFormat;
  /** Called when the user switches category tabs. */
  onCategoryChange: (category: DeckFormat) => void;
  /** Active deck ID for the other category (non-host). */
  otherActiveBankId?: string;
  /** Hide the category switcher tabs when explicitly requested. */
  hideCategoryTabs?: boolean;
  /** Set a deck as active for the other category without touching the host board. */
  onLoadOtherCategory?: (deck: QuestionBank, targetFormat: DeckFormat) => void;
  /** Optional built-in deck for the current theme so users can copy or reload it. */
  builtInDeck?: QuestionBank;
  /** Whether a game board is currently active (not on Setup screen). */
  isLiveGame?: boolean;
  /** Current board question order when a game is live. */
  liveBoardQuestions?: Question[];
  /** Whether Auto-Shuffle is enabled for this theme. */
  isShuffleEnabled?: boolean;
  /** Notifies parent when a prepared shuffle is saved or updated. */
  onPreparedShuffleChange?: () => void;
  /** Classic-only "Have you ever…?" starters. */
  showStarterExamples?: boolean;
  /** Make this deck the game's deck. */
  onLoad: (deck: QuestionBank) => void;
  /** Launch or return directly to the appropriate game launcher with the active deck. */
  onPlay?: () => void;
  /** Make this deck the game's deck and open it in the Question Editor. */
  onEdit: (deck: Deck) => void;
  /** The game's deck was deleted. */
  onActiveDeckRemoved?: () => void;
}

type Armed = { id: string; mode: 'load' | 'edit' | 'delete' | 'trim' } | null;
type DeckSortMode = 'recent' | 'name' | 'questions';

const DECK_SORT_STORAGE_KEY = 'superstar_deck_sort_v1';
const DECK_DRAG_TYPE = 'application/x-superstar-deck';
const DECK_GRID = 'grid grid-cols-[repeat(auto-fill,minmax(16.75rem,20.5rem))] gap-3';
const QUESTION_TYPE_OPTIONS: { value: QuestionType; label: string }[] = [
  { value: 'open_trivia', label: 'Open answer' },
  { value: 'multiple_choice', label: 'Multiple choice' },
  { value: 'true_false', label: 'True or false' },
  { value: 'unscramble', label: 'Unscramble' },
];

function loadSavedSortMode(): DeckSortMode {
  try {
    const raw = localStorage.getItem(DECK_SORT_STORAGE_KEY);
    if (raw === 'recent' || raw === 'name' || raw === 'questions') return raw;
  } catch {
    // ignore
  }
  return 'recent';
}

function countFilledQuestions(questions: Question[]): number {
  return questions.filter(
    q => q.type === 'mystery_card' || Boolean(q.title && q.title.trim().length > 0 && q.title !== 'Blank Question')
  ).length;
}

function sortDecks(decks: Deck[], mode: DeckSortMode): Deck[] {
  const copy = [...decks];
  if (mode === 'name') {
    copy.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }));
    return copy;
  }
  if (mode === 'questions') {
    copy.sort((a, b) => {
      const diffFilled = countFilledQuestions(b.questions) - countFilledQuestions(a.questions);
      if (diffFilled !== 0) return diffFilled;
      const diffLen = b.questions.length - a.questions.length;
      if (diffLen !== 0) return diffLen;
      return a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });
    });
    return copy;
  }
  copy.sort((a, b) => parseUpdatedAt(b.updatedAt) - parseUpdatedAt(a.updatedAt));
  return copy;
}

export const MyDecksPanel = React.memo(function MyDecksPanel({
  activeBankId,
  theme,
  hostFormat,
  activeCategory,
  onCategoryChange,
  otherActiveBankId,
  hideCategoryTabs = false,
  onLoadOtherCategory,
  builtInDeck,
  isLiveGame = false,
  liveBoardQuestions,
  isShuffleEnabled = false,
  onPreparedShuffleChange,
  showStarterExamples = true,
  onLoad,
  onPlay,
  onEdit,
  onActiveDeckRemoved,
}: MyDecksPanelProps) {
  const effectiveHostFormat: DeckFormat = hostFormat ?? (theme ? getFormatForTheme(theme) : 'blocks');
  const isHostCategory = activeCategory === effectiveHostFormat;
  const effectiveActiveBankId = isHostCategory ? activeBankId : otherActiveBankId;
  // Outside a live mid-game board (i.e. in Standalone Studio or on a game's startup/setup screen),
  // any category's deck can be loaded as ready-to-play and launched directly into its game launcher.
  const canLaunchDirectly = Boolean(onPlay) && (isHostCategory || !isLiveGame);

  const {
    user,
    isLoggedIn,
    driveConnected,
    loginWithGoogle,
    reconnectDrive,
    listQuestionBanks,
    saveQuestionBank,
    deleteQuestionBank,
  } = useAuth();

  const [mine, setMine] = useState<Deck[]>(loadLocalDecks);
  const [loadingMine, setLoadingMine] = useState(false);
  const [busy, setBusy] = useState(false);
  const [armed, setArmed] = useState<Armed>(null);
  const [storedFolders, setStoredFolders] = useState<string[]>(loadStoredFolders);
  const [collapsedFolders, setCollapsedFolders] = useState<Set<string>>(() => new Set());
  const [sortMode, setSortMode] = useState<DeckSortMode>(loadSavedSortMode);
  const [dropTarget, setDropTarget] = useState<string | null>(null);
  const [dialog, setDialog] = useState<'deck' | 'folder' | null>(null);
  const [exportPdfDeck, setExportPdfDeck] = useState<{
    questions: Question[];
    name: string;
    goal: string;
    isBoardOrder: boolean;
    format: DeckFormat;
  } | null>(null);
  const [driveImportStage, setDriveImportStage] = useState<'signin' | 'opening' | 'reading' | null>(null);

  const cloudSave = isLoggedIn && driveConnected ? saveQuestionBank : undefined;

  const handleChangeSortMode = (next: DeckSortMode) => {
    sounds.playClick();
    setSortMode(next);
    try {
      localStorage.setItem(DECK_SORT_STORAGE_KEY, next);
    } catch {
      // ignore
    }
  };

  // Cloud + local (IndexedDB + localStorage) decks merged by newest updatedAt
  useEffect(() => {
    let cancelled = false;
    const syncMine = async () => {
      await waitForPendingSaves();
      const localDecks = await loadAllLocalDecks();
      if (cancelled) return;

      if (!isLoggedIn || !driveConnected) {
        // A lapsed Drive pass must not make Drive-only decks vanish from the screen
        setMine(shown => (isLoggedIn ? mergeDecksByUpdatedAt(localDecks, shown) : localDecks));
        return;
      }

      setLoadingMine(true);
      try {
        const cloudDecks = await listQuestionBanks();
        if (cancelled) return;
        const merged = mergeDecksByUpdatedAt(localDecks, cloudDecks);
        setMine(merged);

        // Silently heal cloud with any newer local-only edits (sequential; stop on error)
        const toUpload = findDecksNeedingCloudSync(localDecks, cloudDecks);
        for (const deck of toUpload) {
          if (cancelled) break;
          const res = await saveQuestionBank({
            id: deck.id,
            name: deck.name,
            lessonGoal: deck.lessonGoal,
            questions: deck.questions,
            folder: deck.folder ?? '',
            description: deck.description ?? '',
            ...(deck.format ? { format: deck.format } : {}),
            updatedAt: deck.updatedAt,
          }).catch(() => ({ success: false }));
          if (!res.success) break;
        }
      } catch {
        if (!cancelled) setMine(localDecks);
      } finally {
        if (!cancelled) setLoadingMine(false);
      }
    };

    void syncMine();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isLoggedIn, driveConnected]);

  const blocksCount = useMemo(
    () => mine.filter(d => getDeckFormat(d) === 'blocks').length,
    [mine]
  );
  const statesCount = useMemo(
    () => mine.filter(d => getDeckFormat(d) === 'us_states').length,
    [mine]
  );

  const visibleMine = useMemo(
    () => sortDecks(mine.filter(d => getDeckFormat(d) === activeCategory), sortMode),
    [mine, activeCategory, sortMode]
  );

  const visibleStarters = useMemo(
    () => STARTER_QUESTION_BANKS.filter(d => getDeckFormat(d) === activeCategory),
    [activeCategory]
  );

  const activeIsMine = Boolean(effectiveActiveBankId && visibleMine.some(d => d.id === effectiveActiveBankId));

  const folders = useMemo(() => {
    const names = new Set<string>(storedFolders);
    for (const deck of visibleMine) if (deck.folder?.trim()) names.add(deck.folder.trim());
    return [...names].sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' }));
  }, [storedFolders, visibleMine]);

  const decksByFolder = useMemo(() => {
    const map = new Map<string, Deck[]>();
    for (const deck of visibleMine) {
      const key = deck.folder?.trim() || '';
      map.set(key, [...(map.get(key) || []), deck]);
    }
    return map;
  }, [visibleMine]);

  // Save a deck and report the outcome; returns the saved deck or null
  const saveDeck = async (
    deck: Deck,
    successMessage?: string,
    forceCloudSave?: typeof saveQuestionBank
  ): Promise<Deck | null> => {
    setBusy(true);
    let result;
    try {
      result = await persistDeck(deck, forceCloudSave ?? cloudSave);
    } finally {
      setBusy(false);
    }
    if (!result.savedLocally && !result.savedToCloud) {
      toast.error(`Could not save “${deck.name}”`, {
        description:
          isLoggedIn && driveConnected
            ? result.cloudError || 'Browser storage is full and Google Drive save failed.'
            : 'Browser storage is full (large question images use it up). Sign in to back up, or remove images.',
      });
      return null;
    }
    setMine(prev => [result.deck, ...prev.filter(d => d.id !== result.deck.id)]);
    if ((forceCloudSave || (isLoggedIn && driveConnected)) && !result.savedToCloud) {
      toast.warning(`Saved “${deck.name}” on this computer only`, { description: result.cloudError });
    } else if (successMessage) {
      toast.success(successMessage);
    }
    return result.deck;
  };

  const handleCreateDeck = async (values: NewDeckValues) => {
    const deck: Deck = {
      id: newDeckId(),
      name: values.name,
      lessonGoal: values.lessonGoal,
      description: values.description,
      folder: values.folder,
      format: activeCategory,
      questions:
        activeCategory === 'us_states'
          ? makeBlankStateQuestions(values.type as Exclude<QuestionType, 'mystery_card'>)
          : Array.from({ length: values.count }, (_, i) => makeBlankQuestion(i, values.type)),
      updatedAt: new Date().toISOString(),
    };
    const saved = await saveDeck(deck);
    if (!saved) return;
    sounds.playPowerUp();
    setDialog(null);
    onEdit(saved);
  };

  const handleCreateFolder = (name: string) => {
    if (folders.some(f => f.toLowerCase() === name.toLowerCase())) {
      toast.error(`A folder named “${name}” already exists`);
      return;
    }
    const next = [...storedFolders, name];
    setStoredFolders(next);
    saveStoredFolders(next);
    setDialog(null);
    sounds.playPop();
  };

  // Move a deck into a folder ('' = unfiled)
  const handleMoveToFolder = async (deckId: string, folder: string) => {
    const deck = mine.find(d => d.id === deckId);
    if (!deck || (deck.folder?.trim() || '') === folder) return;
    sounds.playPop();
    const moved: Deck = { ...deck, folder };
    setMine(prev => prev.map(d => (d.id === deckId ? moved : d)));
    const result = await persistDeck(moved, cloudSave);
    setMine(prev => prev.map(d => (d.id === deckId ? result.deck : d)));
    if (isLoggedIn && driveConnected && !result.savedToCloud) {
      toast.warning(`Moved “${deck.name}” on this computer only`, { description: result.cloudError });
    }
  };

  // Removing a folder keeps its decks: they become unfiled
  const handleDeleteFolder = (folder: string) => {
    const next = storedFolders.filter(f => f !== folder);
    setStoredFolders(next);
    saveStoredFolders(next);
    setCollapsedFolders(prev => {
      const copy = new Set(prev);
      copy.delete(folder);
      return copy;
    });
    for (const deck of decksByFolder.get(folder) || []) void handleMoveToFolder(deck.id, '');
    toast.info(`Folder “${folder}” removed; its decks are now unfiled`);
  };

  const handleDelete = async (deckId: string) => {
    setBusy(true);
    try {
      await deleteLocalDeck(deckId);
      if (isLoggedIn && driveConnected) {
        try {
          await deleteQuestionBank(deckId);
        } catch {}
      }
      setArmed(null);
      if (activeBankId === deckId) onActiveDeckRemoved?.();
      setMine(prev => prev.filter(d => d.id !== deckId));
      toast.info('Deck deleted');
    } finally {
      setBusy(false);
    }
  };

  // Older builds padded short decks with built-in questions; remove them from the saved deck
  const handleTrimFiller = async (deck: Deck, fillerCount: number) => {
    setArmed(null);
    const saved = await saveDeck(
      { ...deck, questions: deck.questions.slice(0, deck.questions.length - fillerCount) },
      `Removed ${fillerCount} filler questions from “${deck.name}”`
    );
    if (saved && activeBankId === deck.id) onLoad(saved);
  };

  const handleDuplicate = async (deck: QuestionBank) => {
    sounds.playClick();
    const deckFormat = getDeckFormat(deck);
    await saveDeck(
      {
        id: newDeckId(),
        name: `${deck.name} (copy)`.slice(0, 40),
        lessonGoal: deck.lessonGoal,
        format: deckFormat,
        questions: deck.questions.map(q => ({ ...q })),
        updatedAt: new Date().toISOString(),
      },
      `Copied “${deck.name}” to your decks`
    );
  };

  const handleCopyToOtherCategory = async (deck: QuestionBank) => {
    sounds.playClick();
    const sourceFormat = getDeckFormat(deck);
    const targetFormat: DeckFormat = sourceFormat === 'us_states' ? 'blocks' : 'us_states';
    const adaptedQuestions =
      targetFormat === 'us_states'
        ? adaptQuestionsToUsStates(deck.questions)
        : adaptQuestionsToBlocks(deck.questions);
    const suffix = targetFormat === 'us_states' ? ' (USA)' : ' (Blocks)';
    const targetLabel = targetFormat === 'us_states' ? 'Invade the USA' : 'Super Quiz Adventure';
    const baseName = deck.name.slice(0, 40 - suffix.length);
    const saved = await saveDeck(
      {
        id: newDeckId(),
        name: `${baseName}${suffix}`,
        lessonGoal: deck.lessonGoal,
        format: targetFormat,
        questions: adaptedQuestions,
        updatedAt: new Date().toISOString(),
      },
      `Copied “${deck.name}” to ${targetLabel}`
    );
    if (saved) {
      onCategoryChange(targetFormat);
    }
  };

  const importDeckContent = async (content: string, fileName: string) => {
    const parsed = parseImportedDeckJson(content, fileName, activeCategory);
    if (parsed.ok === false) {
      toast.error(parsed.error);
      return;
    }

    if (parsed.folder) {
      setCollapsedFolders(prev => {
        if (!prev.has(parsed.folder!)) return prev;
        const copy = new Set(prev);
        copy.delete(parsed.folder!);
        return copy;
      });
    }

    const canSaveToDriveNow = hasValidDriveToken(user?.email) ? saveQuestionBank : undefined;
    const saved = await saveDeck(
      {
        id: newDeckId(),
        name: parsed.name,
        lessonGoal: parsed.lessonGoal,
        description: parsed.description,
        folder: parsed.folder,
        format: parsed.format,
        questions: parsed.questions,
        updatedAt: new Date().toISOString(),
      },
      parsed.format === 'us_states'
        ? `Imported “${parsed.name}” from Google Drive (50 US states)`
        : `Imported “${parsed.name}” from Google Drive (${parsed.questions.length} questions)`,
      canSaveToDriveNow
    );

    if (saved && parsed.format !== activeCategory) {
      onCategoryChange(parsed.format);
    }
  };

  const handleImportFromDrivePicker = async () => {
    sounds.playClick();
    const onStage = (stage: 'picker-open' | 'reading') =>
      // Once the picker is on screen it takes over; it may never report back if Google rejects it
      setDriveImportStage(stage === 'reading' ? 'reading' : null);

    try {
      if (!isLoggedIn) {
        setDriveImportStage('signin');
        await loginWithGoogle();
        if (!hasValidDriveToken()) return;
      } else if (!driveConnected && !hasValidDriveToken(user?.email)) {
        setDriveImportStage('signin');
        const ok = await reconnectDrive();
        if (!ok) return;
      }

      setDriveImportStage('opening');
      let picked = await pickAndReadDriveJsonFile(user?.email, onStage);
      if (picked.status === 'needs_auth') {
        setDriveImportStage('signin');
        const ok = await reconnectDrive();
        if (!ok) return;
        setDriveImportStage('opening');
        picked = await pickAndReadDriveJsonFile(user?.email, onStage);
      }

      if (picked.status === 'cancelled' || picked.status === 'needs_auth') {
        return;
      }

      if (picked.status === 'error') {
        toast.error('Could not import from Google Drive', {
          description: picked.error,
        });
        return;
      }

      await importDeckContent(picked.content, picked.fileName);
    } catch {
      toast.error('Could not import that file from Google Drive');
    } finally {
      setDriveImportStage(null);
    }
  };

  // Loading replaces the host game's questions; ask first only when they aren't saved in a deck
  const confirmThen = (deck: QuestionBank, mode: 'load' | 'edit', run: () => void) => {
    if (activeIsMine || deck.id === activeBankId || (armed?.id === deck.id && armed.mode === mode)) {
      setArmed(null);
      run();
      return;
    }
    sounds.playClick();
    setArmed({ id: deck.id, mode });
  };

  const renderCard = (deck: QuestionBank, isMine: boolean) => {
    const deckFormat = getDeckFormat(deck);
    const otherLabel = deckFormat === 'us_states' ? 'Super Quiz Adventure' : 'Invade the USA';
    return (
      <DeckCard
        key={deck.id}
        deck={deck}
        armed={armed}
        busy={busy}
        isMine={isMine}
        isActive={deck.id === effectiveActiveBankId}
        useReadyLoadLabel={isHostCategory || !isLiveGame}
        targetActivityLabel={activeCategory === 'us_states' ? 'Invade the USA' : 'Super Quiz Adventure'}
        onLoad={() => {
          if (!isHostCategory) {
            sounds.playCorrect();
            onLoadOtherCategory?.(
              { ...deck, format: deckFormat, questions: deck.questions.map(q => ({ ...q })) },
              activeCategory
            );
            return;
          }
          confirmThen(deck, 'load', () => {
            sounds.playCorrect();
            onLoad({ ...deck, format: deckFormat, questions: deck.questions.map(q => ({ ...q })) });
            toast.success(`“${deck.name}” is ready to play`);
          });
        }}
        onPlay={
          canLaunchDirectly && onPlay
            ? () => {
                sounds.playClick();
                onPlay();
              }
            : undefined
        }
        onEdit={
          isMine
            ? () => {
                if (!isHostCategory) {
                  onEdit(deck as Deck);
                  return;
                }
                confirmThen(deck, 'edit', () => onEdit(deck as Deck));
              }
            : undefined
        }
        onDuplicate={!isMine ? () => void handleDuplicate(deck) : undefined}
        onCopyToOtherCategory={() => void handleCopyToOtherCategory(deck)}
        copyToOtherTooltip={
          deckFormat === 'us_states'
            ? `Copy & adapt for ${otherLabel} (numbered blocks)`
            : `Copy & adapt for ${otherLabel} (50 US states)`
        }
        onExportPdf={() => {
          sounds.playClick();
          const useLiveBoard = Boolean(
            isHostCategory && isLiveGame && deck.id === activeBankId && liveBoardQuestions && liveBoardQuestions.length > 0
          );
          setExportPdfDeck({
            questions: useLiveBoard ? liveBoardQuestions! : deck.questions,
            name: deck.name,
            goal: deck.lessonGoal,
            isBoardOrder: useLiveBoard,
            format: deckFormat,
          });
        }}
        onArm={setArmed}
        onDelete={isMine ? () => void handleDelete(deck.id) : undefined}
        onTrimFiller={isMine && deckFormat !== 'us_states' ? count => void handleTrimFiller(deck as Deck, count) : undefined}
      />
    );
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col">
      {/* Header Toolbar */}
      <div className="px-5 py-3.5 border-b border-white/10 flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div>
          <h3 className="text-xl font-bold text-white">My Decks</h3>
          <p className="text-sm text-slate-400">
            {visibleMine.length} {visibleMine.length === 1 ? 'deck' : 'decks'}
            {visibleMine.length > 0 && ' · drag a deck onto a folder to file it'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              sounds.playClick();
              setDialog('deck');
            }}
            className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-semibold cursor-pointer shadow-sm"
          >
            <Plus className="w-4 h-4" />
            New Question Set
          </button>
          <button
            type="button"
            onClick={() => {
              sounds.playClick();
              setDialog('folder');
            }}
            className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-100 text-sm font-semibold border border-white/15 cursor-pointer"
          >
            <FolderPlus className="w-4 h-4 text-sky-300" />
            New Folder
          </button>
          <button
            type="button"
            disabled={driveImportStage !== null || loadingMine}
            aria-busy={driveImportStage !== null}
            onClick={() => void handleImportFromDrivePicker()}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-800/80 hover:bg-slate-700 text-slate-200 hover:text-white disabled:opacity-50 border border-white/15 text-sm font-semibold cursor-pointer"
            title="Pick a JSON backup or shared question bank from Google Drive"
          >
            {driveImportStage ? (
              <Loader2 className="w-4 h-4 text-emerald-300 animate-spin" />
            ) : (
              <CloudDownload className="w-4 h-4 text-emerald-300" />
            )}
            {driveImportStage === 'signin'
              ? 'Signing in…'
              : driveImportStage === 'opening'
              ? 'Opening Drive…'
              : driveImportStage === 'reading'
              ? 'Importing…'
              : 'Import from Drive'}
          </button>
        </div>
      </div>

      {/* Category Switcher Tabs & Deck Sort Control */}
      <div className="px-5 py-2.5 bg-slate-950/60 border-b border-white/10 flex flex-wrap items-center justify-between gap-2.5 shrink-0">
        {!hideCategoryTabs ? (
          <div className="flex flex-wrap items-center gap-2" role="tablist" aria-label="Deck categories">
            <button
              id="studio-category-blocks-tab"
              role="tab"
              type="button"
              aria-selected={activeCategory === 'blocks'}
              onClick={() => {
                if (activeCategory !== 'blocks') {
                  sounds.playClick();
                  setArmed(null);
                  onCategoryChange('blocks');
                }
              }}
              className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-sm font-semibold border transition-colors cursor-pointer ${
                activeCategory === 'blocks'
                  ? 'bg-amber-500/20 text-amber-200 border-amber-400/70 shadow-sm'
                  : 'bg-slate-900/60 text-slate-400 border-white/10 hover:text-white hover:bg-slate-800/80'
              }`}
            >
              <Layers className="w-4 h-4" />
              <span>Super Quiz Adventure</span>
              <span className="text-[0.6875rem] px-1.5 py-0.5 rounded-md bg-black/40 text-slate-300 font-normal">
                {blocksCount}
              </span>
            </button>

            <button
              id="studio-category-states-tab"
              role="tab"
              type="button"
              aria-selected={activeCategory === 'us_states'}
              onClick={() => {
                if (activeCategory !== 'us_states') {
                  sounds.playClick();
                  setArmed(null);
                  onCategoryChange('us_states');
                }
              }}
              className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-sm font-semibold border transition-colors cursor-pointer ${
                activeCategory === 'us_states'
                  ? 'bg-fuchsia-500/20 text-fuchsia-200 border-fuchsia-400/70 shadow-sm'
                  : 'bg-slate-900/60 text-slate-400 border-white/10 hover:text-white hover:bg-slate-800/80'
              }`}
            >
              <MapIcon className="w-4 h-4" />
              <span>Invade the USA</span>
              <span className="text-[0.6875rem] px-1.5 py-0.5 rounded-md bg-black/40 text-slate-300 font-normal">
                {statesCount}
              </span>
            </button>
          </div>
        ) : (
          <div />
        )}

        {/* Deck Sort Order */}
        <div className="flex items-center gap-1.5" role="group" aria-label="Sort decks">
          <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-400 mr-0.5">
            <ArrowDownUp className="w-3.5 h-3.5" />
            <span>Sort:</span>
          </span>
          {(
            [
              { id: 'recent', label: 'Recent' },
              { id: 'name', label: 'A–Z' },
              { id: 'questions', label: 'Questions' },
            ] as const
          ).map(option => {
            const active = sortMode === option.id;
            return (
              <button
                key={option.id}
                type="button"
                aria-pressed={active}
                onClick={() => handleChangeSortMode(option.id)}
                className={`px-2.5 py-1 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                  active
                    ? 'bg-indigo-600/35 text-indigo-100 border-indigo-400/70'
                    : 'bg-slate-900/60 text-slate-400 border-white/10 hover:text-white hover:bg-slate-800'
                }`}
              >
                {option.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto p-5 space-y-5">
        {!isLoggedIn && (
          <div className="flex flex-wrap items-center gap-3 px-4 py-2.5 rounded-xl bg-slate-800/60 border border-white/10 text-sm text-slate-300">
            <span>Decks are saved in this browser. Sign in to back them up in your Google Drive.</span>
            <button
              type="button"
              onClick={() => void loginWithGoogle()}
              className="px-3 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-white text-sm font-semibold cursor-pointer"
            >
              Sign in
            </button>
          </div>
        )}
        {isLoggedIn && !driveConnected && (
          <div className="flex flex-wrap items-center gap-3 px-4 py-2.5 rounded-xl bg-amber-500/15 border border-amber-400/35 text-sm text-amber-100">
            <span>You’re still signed in. Google Drive backup is paused, so changes are saved on this device only.</span>
            <button
              type="button"
              onClick={() => void reconnectDrive()}
              className="px-3 py-1 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 text-sm font-semibold cursor-pointer"
            >
              Reconnect
            </button>
          </div>
        )}
        {isLoggedIn && driveConnected && loadingMine && (
          <p className="text-sm text-slate-400">Loading your decks from Google Drive…</p>
        )}

        {/* Collapsible Folder Containers with Drag-and-Drop Filing */}
        <div className="space-y-3">
          {[...folders, ''].map(folder => {
            const decks = decksByFolder.get(folder) || [];
            // With no folders and no decks there is nothing to drop onto; once folders exist, Unfiled stays as a drop zone
            if (folder === '' && decks.length === 0 && folders.length === 0) {
              return (
                <p key="__empty" className="text-sm text-slate-400">
                  No decks yet. Click New Question Set to make one{showStarterExamples ? ', or copy an example below' : ''}.
                </p>
              );
            }
            const isCollapsed = collapsedFolders.has(folder);
            return (
              <div
                key={folder || '__unfiled'}
                onDragOver={e => {
                  if (!e.dataTransfer.types.includes(DECK_DRAG_TYPE)) return;
                  e.preventDefault();
                  e.dataTransfer.dropEffect = 'move';
                  if (dropTarget !== folder) setDropTarget(folder);
                }}
                onDragLeave={e => {
                  if (!e.currentTarget.contains(e.relatedTarget as Node)) setDropTarget(null);
                }}
                onDrop={e => {
                  e.preventDefault();
                  setDropTarget(null);
                  const deckId = e.dataTransfer.getData(DECK_DRAG_TYPE);
                  if (deckId) void handleMoveToFolder(deckId, folder);
                }}
                className={`rounded-2xl border p-3 transition-colors ${
                  dropTarget === folder ? 'border-sky-400 bg-sky-950/40' : 'border-white/10 bg-slate-900/40'
                }`}
              >
                <div className="flex items-center gap-2 px-1 pb-2.5">
                  <button
                    type="button"
                    onClick={() =>
                      setCollapsedFolders(prev => {
                        const next = new Set(prev);
                        if (next.has(folder)) next.delete(folder);
                        else next.add(folder);
                        return next;
                      })
                    }
                    className="flex items-center gap-1.5 text-sm font-semibold text-slate-200 hover:text-white cursor-pointer"
                    aria-expanded={!isCollapsed}
                  >
                    {isCollapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                    <Folder className={`w-4 h-4 ${folder ? 'text-sky-300' : 'text-slate-500'}`} />
                    {folder || 'Unfiled'}
                    <span className="text-xs font-normal text-slate-400">({decks.length})</span>
                  </button>
                  {folder && (
                    <button
                      type="button"
                      onClick={() => handleDeleteFolder(folder)}
                      className="ml-auto p-1 rounded-md text-slate-500 hover:text-rose-300 hover:bg-white/5 cursor-pointer"
                      title="Remove folder (its decks become unfiled)"
                      aria-label={`Remove folder ${folder}`}
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>
                {!isCollapsed &&
                  (decks.length > 0 ? (
                    <div className={DECK_GRID}>{decks.map(deck => renderCard(deck, true))}</div>
                  ) : (
                    <p className="px-1 pb-1 text-sm text-slate-500">
                      {folder ? 'Empty folder. Drag decks here.' : 'Drag decks here to take them out of a folder.'}
                    </p>
                  ))}
              </div>
            );
          })}
        </div>

        {(showStarterExamples || builtInDeck) && (
          <section>
            <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">
              {showStarterExamples
                ? activeCategory === 'us_states'
                  ? 'Built-in Deck'
                  : 'Built-in & Starter Decks'
                : 'Built-in Edition Deck'}
            </h4>
            <div className={DECK_GRID}>
              {(showStarterExamples ? visibleStarters : builtInDeck ? [builtInDeck] : []).map(deck =>
                renderCard(deck, false)
              )}
            </div>
          </section>
        )}
      </div>

      <AnimatePresence>
        {dialog === 'deck' && (
          <NewDeckDialog
            category={activeCategory}
            folders={folders}
            busy={busy}
            onCancel={() => setDialog(null)}
            onCreate={values => void handleCreateDeck(values)}
          />
        )}
        {dialog === 'folder' && (
          <NewFolderDialog onCancel={() => setDialog(null)} onCreate={handleCreateFolder} />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {exportPdfDeck && (() => {
          const pdfTheme: GameTheme =
            exportPdfDeck.format === 'us_states'
              ? 'alien_invasion'
              : theme === 'alien_invasion' || !theme
              ? UNIFIED_MARIO_DECK_THEME
              : theme;
          return (
            <ExportPdfModal
              questions={exportPdfDeck.questions}
              deckName={exportPdfDeck.name}
              lessonGoal={exportPdfDeck.goal}
              theme={pdfTheme}
              deckFormat={exportPdfDeck.format}
              isBoardOrder={exportPdfDeck.isBoardOrder}
              autoShuffleEnabled={
                !exportPdfDeck.isBoardOrder &&
                (isHostCategory && exportPdfDeck.format === effectiveHostFormat
                  ? Boolean(isShuffleEnabled)
                  : isAutoShuffleEnabled(pdfTheme))
              }
              onPreparedShuffleChange={onPreparedShuffleChange}
              onClose={() => setExportPdfDeck(null)}
            />
          );
        })()}
      </AnimatePresence>
    </div>
  );
});

interface NewDeckValues {
  name: string;
  lessonGoal: string;
  description: string;
  folder: string;
  count: number;
  type: QuestionType;
}

function DialogShell({ title, onCancel, children }: { title: string; onCancel: () => void; children: React.ReactNode }) {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancel();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [onCancel]);

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, transition: { duration: 0.12 } }}
      className="fixed inset-0 z-[70] bg-black/70 flex items-center justify-center p-4"
      onMouseDown={e => {
        if (e.target === e.currentTarget) onCancel();
      }}
    >
      <div role="dialog" aria-modal="true" aria-label={title} className="w-full max-w-lg bg-slate-900 border border-white/15 rounded-2xl shadow-2xl">
        <div className="flex items-center justify-between px-5 pt-4 pb-2">
          <h3 className="text-lg font-bold text-white">{title}</h3>
          <button type="button" onClick={onCancel} className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 cursor-pointer" aria-label="Close">
            <X className="w-4 h-4" />
          </button>
        </div>
        {children}
      </div>
    </motion.div>
  );
}

const FIELD = 'w-full bg-black/40 border border-white/15 rounded-xl px-3 py-2 text-sm text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-400/50';
const LABEL = 'block text-sm font-semibold text-slate-200 mb-1';

function NewDeckDialog({
  category,
  folders,
  busy,
  onCancel,
  onCreate,
}: {
  category: DeckFormat;
  folders: string[];
  busy: boolean;
  onCancel: () => void;
  onCreate: (values: NewDeckValues) => void;
}) {
  const isStates = category === 'us_states';
  const [values, setValues] = useState<NewDeckValues>({
    name: '',
    lessonGoal: '',
    description: '',
    folder: '',
    count: isStates ? 50 : 20,
    type: 'open_trivia',
  });
  const [countInput, setCountInput] = useState(isStates ? '50' : '20');
  const [nameError, setNameError] = useState(false);
  const set = (patch: Partial<NewDeckValues>) => setValues(prev => ({ ...prev, ...patch }));
  const commitCount = (raw: string): number => {
    if (isStates) return 50;
    const parsed = parseInt(raw, 10);
    const clamped = Number.isNaN(parsed) ? 10 : Math.max(10, Math.min(60, parsed));
    set({ count: clamped });
    setCountInput(String(clamped));
    return clamped;
  };

  return (
    <DialogShell title="New Question Set" onCancel={onCancel}>
      <form
        className="px-5 pb-5 space-y-3.5"
        onSubmit={e => {
          e.preventDefault();
          const name = values.name.trim();
          if (!name) {
            setNameError(true);
            return;
          }
          const count = commitCount(countInput);
          onCreate({ ...values, count, name, lessonGoal: values.lessonGoal.trim(), description: values.description.trim() });
        }}
      >
        <div>
          <label htmlFor="new-deck-name" className={LABEL}>Lesson title</label>
          <input
            id="new-deck-name"
            autoFocus
            maxLength={40}
            value={values.name}
            onChange={e => {
              set({ name: e.target.value });
              setNameError(false);
            }}
            placeholder={isStates ? 'Unit 4: US Geography & Grammar' : 'Unit 4: Animals'}
            className={FIELD}
          />
          {nameError && <p className="mt-1 text-xs text-rose-300">Enter a lesson title first.</p>}
        </div>
        <div>
          <label htmlFor="new-deck-goal" className={LABEL}>
            Lesson goal <span className="font-normal text-slate-400">(optional, shown above each question)</span>
          </label>
          <input id="new-deck-goal" maxLength={80} value={values.lessonGoal} onChange={e => set({ lessonGoal: e.target.value })} placeholder="Ask and answer “Can you…?”" className={FIELD} />
        </div>
        <div>
          <label htmlFor="new-deck-description" className={LABEL}>
            Description <span className="font-normal text-slate-400">(optional, only you see it)</span>
          </label>
          <input id="new-deck-description" maxLength={120} value={values.description} onChange={e => set({ description: e.target.value })} placeholder="Review for Thursday's 4th graders" className={FIELD} />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="new-deck-count" className={LABEL}>
              Questions
            </label>
            {isStates ? (
              <div
                id="new-deck-count"
                className="w-full bg-black/30 border border-fuchsia-400/30 rounded-xl px-3 py-2 text-sm text-fuchsia-200 font-semibold"
              >
                50 states (AK–WY)
              </div>
            ) : (
              <input
                id="new-deck-count"
                type="number"
                min={10}
                max={60}
                value={countInput}
                onChange={e => setCountInput(e.target.value)}
                onBlur={() => commitCount(countInput)}
                className={FIELD}
              />
            )}
          </div>
          <div>
            <label htmlFor="new-deck-type" className={LABEL}>Start each question as</label>
            <select id="new-deck-type" value={values.type} onChange={e => set({ type: e.target.value as QuestionType })} className={FIELD}>
              {QUESTION_TYPE_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          </div>
        </div>
        {folders.length > 0 && (
          <div>
            <label htmlFor="new-deck-folder" className={LABEL}>Folder</label>
            <select id="new-deck-folder" value={values.folder} onChange={e => set({ folder: e.target.value })} className={FIELD}>
              <option value="">Unfiled</option>
              {folders.map(f => <option key={f} value={f}>{f}</option>)}
            </select>
          </div>
        )}
        <div className="flex justify-end gap-2 pt-1">
          <button type="button" onClick={onCancel} className="px-4 py-2 rounded-xl text-slate-300 hover:text-white hover:bg-white/10 text-sm font-semibold cursor-pointer">
            Cancel
          </button>
          <button type="submit" disabled={busy} className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-60 text-white text-sm font-semibold cursor-pointer">
            Create and edit
          </button>
        </div>
      </form>
    </DialogShell>
  );
}

function NewFolderDialog({ onCancel, onCreate }: { onCancel: () => void; onCreate: (name: string) => void }) {
  const [name, setName] = useState('');
  const [error, setError] = useState(false);
  return (
    <DialogShell title="New Folder" onCancel={onCancel}>
      <form
        className="px-5 pb-5 space-y-3.5"
        onSubmit={e => {
          e.preventDefault();
          const trimmed = name.trim();
          if (!trimmed) {
            setError(true);
            return;
          }
          onCreate(trimmed.slice(0, 40));
        }}
      >
        <div>
          <label htmlFor="new-folder-name" className={LABEL}>Folder name</label>
          <input
            id="new-folder-name"
            autoFocus
            maxLength={40}
            value={name}
            onChange={e => {
              setName(e.target.value);
              setError(false);
            }}
            placeholder="Grade 4"
            className={FIELD}
          />
          {error && <p className="mt-1 text-xs text-rose-300">Enter a folder name first.</p>}
        </div>
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onCancel} className="px-4 py-2 rounded-xl text-slate-300 hover:text-white hover:bg-white/10 text-sm font-semibold cursor-pointer">
            Cancel
          </button>
          <button type="submit" className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-semibold cursor-pointer">
            Create folder
          </button>
        </div>
      </form>
    </DialogShell>
  );
}

const ICON_BUTTON =
  'p-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 border border-white/10 cursor-pointer transition-colors disabled:opacity-60';

const DeckCard = React.memo(function DeckCard({
  deck,
  armed,
  busy,
  isMine,
  isActive,
  useReadyLoadLabel,
  targetActivityLabel,
  onLoad,
  onPlay,
  onEdit,
  onDuplicate,
  onCopyToOtherCategory,
  copyToOtherTooltip,
  onExportPdf,
  onArm,
  onDelete,
  onTrimFiller,
}: {
  key?: React.Key;
  deck: QuestionBank & { description?: string };
  armed: Armed;
  busy: boolean;
  isMine: boolean;
  isActive: boolean;
  useReadyLoadLabel: boolean;
  targetActivityLabel: string;
  onLoad: () => void;
  onPlay?: () => void;
  onEdit?: () => void;
  onDuplicate?: () => void;
  onCopyToOtherCategory: () => void;
  copyToOtherTooltip: string;
  onExportPdf: () => void;
  onArm: (next: Armed) => void;
  onDelete?: () => void;
  onTrimFiller?: (count: number) => void;
}) {
  const isArmed = (mode: NonNullable<Armed>['mode']) => armed?.id === deck.id && armed.mode === mode;
  const isStatesDeck = getDeckFormat(deck) === 'us_states';
  const filledCount = useMemo(() => countFilledQuestions(deck.questions), [deck.questions]);
  const fillerCount = useMemo(
    () => (onTrimFiller ? countTrailingDefaultFiller(deck.questions) : 0),
    [deck.questions, Boolean(onTrimFiller)]
  );
  const description = deck.description?.trim();

  return (
    <div
      id={`library-bank-${deck.id}`}
      draggable={isMine}
      onDragStart={
        isMine
          ? e => {
              e.dataTransfer.setData(DECK_DRAG_TYPE, deck.id);
              e.dataTransfer.effectAllowed = 'move';
            }
          : undefined
      }
      className={`rounded-2xl border p-3.5 flex flex-col gap-2 bg-indigo-950/45 transition-colors ${
        isMine ? 'cursor-grab active:cursor-grabbing' : ''
      } ${isActive ? 'border-emerald-400/80 ring-1 ring-emerald-400/50' : 'border-indigo-300/20 hover:border-indigo-300/45'}`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-base font-bold text-white leading-tight truncate" title={deck.name}>
            {deck.name}
          </span>
          {isActive && (
            <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-emerald-500/20 text-emerald-300 border border-emerald-400/40 shrink-0">
              Active
            </span>
          )}
        </div>
        <span className={`text-xs font-semibold shrink-0 ${isStatesDeck ? 'text-fuchsia-300' : 'text-amber-300'}`}>
          {isStatesDeck
            ? filledCount < 50
              ? `${filledCount}/50`
              : '50 states'
            : `${deck.questions.length} Qs`}
        </span>
      </div>

      {deck.lessonGoal?.trim() && (
        <p className="text-sm text-rose-200 leading-snug line-clamp-1" title={deck.lessonGoal}>
          {deck.lessonGoal}
        </p>
      )}
      {description ? (
        <p className="text-sm text-slate-300 leading-snug line-clamp-2">{description}</p>
      ) : (
        <p className="text-sm text-slate-500 leading-snug line-clamp-2">
          <MarkedPrompt text={deck.questions[0]?.title || 'No questions written yet'} />
        </p>
      )}

      {fillerCount > 0 && (
        <div
          className="flex items-center gap-2 px-2 py-1 rounded-lg bg-amber-500/15 border border-amber-500/40 text-xs text-amber-100"
          title={`Questions ${deck.questions.length - fillerCount + 1}–${deck.questions.length} are built-in examples added by an older version.`}
        >
          <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
          <span className="flex-1 truncate">
            Q{deck.questions.length - fillerCount + 1}–{deck.questions.length} are built-in filler
          </span>
          <button
            type="button"
            disabled={busy}
            onClick={() => (isArmed('trim') ? onTrimFiller?.(fillerCount) : onArm({ id: deck.id, mode: 'trim' }))}
            className="px-2 py-0.5 rounded-md font-semibold bg-slate-800 hover:bg-slate-700 text-amber-200 border border-white/15 cursor-pointer shrink-0"
          >
            {isArmed('trim') ? `Remove ${fillerCount}?` : 'Remove'}
          </button>
        </div>
      )}

      <div className="flex items-center gap-1.5 mt-auto pt-1">
        {isActive && onPlay ? (
          <button
            type="button"
            disabled={busy}
            onClick={onPlay}
            className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-sm font-semibold border cursor-pointer transition-colors bg-emerald-500 hover:bg-emerald-400 text-slate-950 border-emerald-200 shadow-sm"
            title={`Launch ${targetActivityLabel} with “${deck.name}”`}
          >
            <Play className="w-3.5 h-3.5 fill-current" />
            Play
          </button>
        ) : (
          <button
            type="button"
            disabled={busy}
            onClick={onLoad}
            className={`flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-sm font-semibold border cursor-pointer transition-colors ${
              isArmed('load')
                ? 'bg-emerald-500 hover:bg-emerald-400 text-slate-950 border-emerald-200'
                : 'bg-slate-800 hover:bg-slate-700 text-slate-100 border-white/15'
            }`}
            title={
              useReadyLoadLabel
                ? `Load “${deck.name}” for ${targetActivityLabel}`
                : `Set as active deck for ${targetActivityLabel}`
            }
          >
            <Check className="w-3.5 h-3.5" />
            {isArmed('load') ? 'Replace?' : useReadyLoadLabel ? 'Load' : 'Set Active'}
          </button>
        )}
        {onEdit && (
          <button
            type="button"
            disabled={busy}
            onClick={onEdit}
            className={`flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-sm font-semibold border cursor-pointer transition-colors ${
              isArmed('edit')
                ? 'bg-emerald-500 hover:bg-emerald-400 text-slate-950 border-emerald-200'
                : 'bg-indigo-600 hover:bg-indigo-500 text-white border-indigo-400/60'
            }`}
            title="Open in the Question Editor"
          >
            <Pencil className="w-3.5 h-3.5" />
            {isArmed('edit') ? 'Replace?' : 'Edit'}
          </button>
        )}
        {onDuplicate && (
          <button
            type="button"
            disabled={busy}
            onClick={onDuplicate}
            className={ICON_BUTTON}
            title="Copy to my decks so you can edit it"
            aria-label={`Copy ${deck.name} to my decks`}
          >
            <Copy className="w-4 h-4" />
          </button>
        )}
        <button
          type="button"
          disabled={busy}
          onClick={onCopyToOtherCategory}
          className={ICON_BUTTON}
          title={copyToOtherTooltip}
          aria-label={copyToOtherTooltip}
        >
          <ArrowRightLeft className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={onExportPdf}
          className={ICON_BUTTON}
          title="Download as PDF with a teacher answer key"
          aria-label={`Download ${deck.name} as PDF`}
        >
          <FileDown className="w-4 h-4" />
        </button>
        {onDelete &&
          (isArmed('delete') ? (
            <button
              type="button"
              disabled={busy}
              onClick={onDelete}
              className="px-2.5 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-sm font-semibold cursor-pointer"
            >
              Delete?
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onArm({ id: deck.id, mode: 'delete' })}
              className={`${ICON_BUTTON} hover:bg-rose-950 hover:text-rose-200`}
              title="Delete this deck"
              aria-label={`Delete ${deck.name}`}
            >
              <Trash2 className="w-4 h-4" />
            </button>
          ))}
      </div>
    </div>
  );
});
