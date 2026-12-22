import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertTriangle,
  ArrowRightLeft,
  ChevronDown,
  ChevronRight,
  CloudDownload,
  Copy,
  FileDown,
  Folder,
  FolderPlus,
  Layers,
  Map as MapIcon,
  MoreHorizontal,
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
import { sounds } from '@/shared/utils/sound';
import {
  adaptQuestionsToBlocks,
  adaptQuestionsToUsStates,
  getDeckFormat,
  getFormatForTheme,
  makeBlankStateQuestions,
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
  /** Hide the category switcher tabs when the user already picked a game container card. */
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
  /** Play the currently loaded deck immediately (closes Studio). */
  onPlay?: () => void;
  /** Make this deck the game's deck and open it in the Question Editor. */
  onEdit: (deck: Deck) => void;
  /** The game's deck was deleted. */
  onActiveDeckRemoved?: () => void;
}

type Armed = { id: string; mode: 'load' | 'edit' | 'delete' | 'trim' } | null;

const DECK_DRAG_TYPE = 'application/x-superstar-deck';
const DECK_GRID = 'grid grid-cols-[repeat(auto-fill,minmax(16.5rem,1fr))] gap-3';
const QUESTION_TYPE_OPTIONS: { value: QuestionType; label: string }[] = [
  { value: 'open_trivia', label: 'Open answer' },
  { value: 'multiple_choice', label: 'Multiple choice' },
  { value: 'true_false', label: 'True or false' },
  { value: 'unscramble', label: 'Unscramble' },
];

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
  const { isLoggedIn, driveConnected, loginWithGoogle, reconnectDrive, listQuestionBanks, saveQuestionBank, deleteQuestionBank } = useAuth();
  const [mine, setMine] = useState<Deck[]>(loadLocalDecks);
  const [loadingMine, setLoadingMine] = useState(false);
  const [busy, setBusy] = useState(false);
  const [armed, setArmed] = useState<Armed>(null);
  const [storedFolders, setStoredFolders] = useState<string[]>(loadStoredFolders);
  const [selectedFolder, setSelectedFolder] = useState<string>('__all');
  const [dropTarget, setDropTarget] = useState<string | null>(null);
  const [dialog, setDialog] = useState<'deck' | 'folder' | null>(null);
  const [exportPdfDeck, setExportPdfDeck] = useState<{ questions: Question[]; name: string; goal: string; isBoardOrder: boolean; format: DeckFormat } | null>(null);
  const [importingDrive, setImportingDrive] = useState(false);

  const cloudSave = isLoggedIn && driveConnected ? saveQuestionBank : undefined;

  // Cloud + local (IndexedDB + localStorage) decks merged by newest updatedAt
  useEffect(() => {
    let cancelled = false;
    const syncMine = async () => {
      await waitForPendingSaves();
      const localDecks = await loadAllLocalDecks();
      if (cancelled) return;

      if (!isLoggedIn || !driveConnected) {
        setMine(localDecks);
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
    () => mine.filter(d => getDeckFormat(d) === activeCategory),
    [mine, activeCategory]
  );

  const visibleStarters = useMemo(
    () => STARTER_QUESTION_BANKS.filter(d => getDeckFormat(d) === activeCategory),
    [activeCategory]
  );

  const activeIsMine = Boolean(effectiveActiveBankId && visibleMine.some(d => d.id === effectiveActiveBankId));

  const folders = useMemo(() => {
    const names = new Set<string>(storedFolders);
    for (const deck of visibleMine) if (deck.folder?.trim()) names.add(deck.folder.trim());
    return [...names].sort((a, b) => a.localeCompare(b));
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
  const saveDeck = async (deck: Deck, successMessage?: string): Promise<Deck | null> => {
    setBusy(true);
    let result;
    try {
      result = await persistDeck(deck, cloudSave);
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
    if (isLoggedIn && driveConnected && !result.savedToCloud) {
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

  const handleImportFromDrive = async () => {
    sounds.playClick();
    if (!isLoggedIn) {
      await loginWithGoogle();
      return;
    }
    if (!driveConnected) {
      const ok = await reconnectDrive();
      if (!ok) return;
    }
    setImportingDrive(true);
    try {
      const localDecks = await loadAllLocalDecks();
      const cloudDecks = await listQuestionBanks();
      if (cloudDecks.length === 0) {
        toast.info('No decks found in your Google Drive “SuperstarESL” folder');
        return;
      }
      const localById = new Map(localDecks.map(d => [d.id, d]));
      const newlyImported = cloudDecks.filter(d => !localById.has(d.id));
      const updatedFromCloud = cloudDecks.filter(d => {
        const local = localById.get(d.id);
        return local && Date.parse(d.updatedAt || '') > Date.parse(local.updatedAt || '');
      });

      const merged = mergeDecksByUpdatedAt(localDecks, cloudDecks);
      setMine(merged);

      for (const deck of [...newlyImported, ...updatedFromCloud]) {
        await persistDeck(deck);
      }

      if (newlyImported.length > 0 || updatedFromCloud.length > 0) {
        const parts: string[] = [];
        if (newlyImported.length > 0) parts.push(`${newlyImported.length} new`);
        if (updatedFromCloud.length > 0) parts.push(`${updatedFromCloud.length} updated`);
        toast.success(`Imported from Google Drive (${parts.join(', ')})`);
      } else {
        toast.info(`All ${cloudDecks.length} Google Drive decks are already up to date`);
      }
    } catch {
      toast.error('Could not import decks from Google Drive');
    } finally {
      setImportingDrive(false);
    }
  };

  // Loading replaces the game's questions; ask first only when they aren't saved in a deck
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
        isHostCategory={isHostCategory}
        targetActivityLabel={activeCategory === 'us_states' ? 'Invade the USA' : 'Super Quiz Adventure'}
        onLoad={() => {
          if (!isHostCategory) {
            sounds.playCorrect();
            onLoadOtherCategory?.({ ...deck, format: deckFormat, questions: deck.questions.map(q => ({ ...q })) }, activeCategory);
            return;
          }
          confirmThen(deck, 'load', () => {
            sounds.playCorrect();
            onLoad({ ...deck, format: deckFormat, questions: deck.questions.map(q => ({ ...q })) });
            toast.success(`“${deck.name}” is ready to play`);
          });
        }}
        onPlay={onPlay ? () => {
          sounds.playClick();
          onPlay();
        } : undefined}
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

  const displayedMine = useMemo(() => {
    if (selectedFolder === '__all') return visibleMine;
    return decksByFolder.get(selectedFolder) || [];
  }, [selectedFolder, visibleMine, decksByFolder]);

  return (
    <div className="flex-1 min-h-0 flex flex-col">
      {/* Compact Unified Toolbar: Folder Filter Pills + Primary Actions */}
      <div className="px-4 sm:px-5 py-2.5 bg-slate-950/50 border-b border-white/10 flex flex-wrap items-center justify-between gap-2.5 shrink-0">
        <div className="flex flex-wrap items-center gap-1.5 min-w-0">
          <button
            type="button"
            onClick={() => {
              sounds.playClick();
              setSelectedFolder('__all');
            }}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors cursor-pointer ${
              selectedFolder === '__all'
                ? 'bg-amber-500/20 text-amber-200 border-amber-400/70'
                : 'bg-slate-900/70 text-slate-300 border-white/10 hover:text-white hover:bg-slate-800'
            }`}
          >
            <span>All</span>
            <span className="opacity-75">({visibleMine.length})</span>
          </button>

          {[...folders, ''].map(folder => {
            const count = (decksByFolder.get(folder) || []).length;
            if (folder === '' && count === 0 && folders.length === 0) return null;
            const isSelected = selectedFolder === folder;
            const isDrop = dropTarget === folder;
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
                className={`group inline-flex items-center gap-1 pl-2.5 pr-1.5 py-1 rounded-full text-xs font-semibold border transition-colors ${
                  isDrop
                    ? 'border-sky-400 bg-sky-900/60 text-white'
                    : isSelected
                    ? 'bg-amber-500/20 text-amber-200 border-amber-400/70'
                    : 'bg-slate-900/70 text-slate-300 border-white/10 hover:text-white hover:bg-slate-800'
                }`}
              >
                <button
                  type="button"
                  onClick={() => {
                    sounds.playClick();
                    setSelectedFolder(folder);
                  }}
                  className="inline-flex items-center gap-1.5 cursor-pointer py-0.5 pr-1"
                >
                  <Folder className={`w-3.5 h-3.5 ${folder ? 'text-sky-300' : 'text-slate-500'}`} />
                  <span>{folder || 'Unfiled'}</span>
                  <span className="opacity-75">({count})</span>
                </button>
                {folder && (
                  <button
                    type="button"
                    onClick={() => {
                      if (selectedFolder === folder) setSelectedFolder('__all');
                      handleDeleteFolder(folder);
                    }}
                    className="p-0.5 rounded-full text-slate-500 hover:text-rose-300 hover:bg-white/10 cursor-pointer"
                    title="Remove folder (its decks become unfiled)"
                    aria-label={`Remove folder ${folder}`}
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>
            );
          })}

          <button
            type="button"
            onClick={() => {
              sounds.playClick();
              setDialog('folder');
            }}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full text-xs font-semibold text-slate-400 hover:text-white border border-dashed border-white/20 hover:border-white/40 cursor-pointer transition-colors"
            title="Create a new folder"
          >
            <FolderPlus className="w-3.5 h-3.5" />
            <span>Folder</span>
          </button>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              sounds.playClick();
              setDialog('deck');
            }}
            className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs sm:text-sm font-semibold cursor-pointer shadow-sm"
          >
            <Plus className="w-4 h-4" />
            New Deck
          </button>
          <button
            type="button"
            disabled={importingDrive || loadingMine}
            onClick={() => void handleImportFromDrive()}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-slate-300 hover:text-white hover:bg-white/10 disabled:opacity-50 border border-white/10 text-xs sm:text-sm font-semibold cursor-pointer"
            title="Import decks from your Google Drive"
          >
            <CloudDownload className="w-3.5 h-3.5" />
            {importingDrive ? 'Importing…' : 'Import'}
          </button>
        </div>
      </div>

      {/* Category Switcher Tabs (hidden when opened inside a single game container card) */}
      {!hideCategoryTabs && (
      <div className="px-5 py-2 bg-slate-950/60 border-b border-white/10 flex flex-wrap items-center gap-2 shrink-0" role="tablist" aria-label="Deck categories">
        <button
          id="studio-category-blocks-tab"
          role="tab"
          type="button"
          aria-selected={activeCategory === 'blocks'}
          onClick={() => {
            if (activeCategory !== 'blocks') {
              sounds.playClick();
              setArmed(null);
              setSelectedFolder('__all');
              onCategoryChange('blocks');
            }
          }}
          className={`flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
            activeCategory === 'blocks'
              ? 'bg-amber-500/20 text-amber-200 border-amber-400/70 shadow-sm'
              : 'bg-slate-900/60 text-slate-400 border-white/10 hover:text-white hover:bg-slate-800/80'
          }`}
        >
          <Layers className="w-3.5 h-3.5" />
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
              setSelectedFolder('__all');
              onCategoryChange('us_states');
            }
          }}
          className={`flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
            activeCategory === 'us_states'
              ? 'bg-fuchsia-500/20 text-fuchsia-200 border-fuchsia-400/70 shadow-sm'
              : 'bg-slate-900/60 text-slate-400 border-white/10 hover:text-white hover:bg-slate-800/80'
          }`}
        >
          <MapIcon className="w-3.5 h-3.5" />
          <span>Invade the USA</span>
          <span className="text-[0.6875rem] px-1.5 py-0.5 rounded-md bg-black/40 text-slate-300 font-normal">
            {statesCount}
          </span>
        </button>
      </div>
      )}

      <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-5 space-y-5">
        {!isLoggedIn && (
          <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 rounded-xl bg-slate-800/50 border border-white/10 text-xs text-slate-300">
            <span>Saved in this browser. Sign in to back up decks to Google Drive.</span>
            <button
              type="button"
              onClick={() => void loginWithGoogle()}
              className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-white text-xs font-semibold cursor-pointer"
            >
              Sign in
            </button>
          </div>
        )}
        {isLoggedIn && !driveConnected && (
          <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 rounded-xl bg-amber-500/10 border border-amber-400/30 text-xs text-amber-100">
            <span>Session expired. Sign in to sync your decks across devices.</span>
            <button
              type="button"
              onClick={() => void reconnectDrive()}
              className="px-2.5 py-1 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-semibold cursor-pointer"
            >
              Sign in
            </button>
          </div>
        )}
        {isLoggedIn && driveConnected && loadingMine && (
          <p className="text-xs text-slate-400">Syncing decks from Google Drive…</p>
        )}

        {/* My Decks — single compact responsive grid */}
        <section>
          <div className="flex items-center justify-between mb-2.5">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              My Decks ({displayedMine.length})
            </h4>
            {folders.length > 0 && displayedMine.length > 0 && (
              <span className="text-[0.6875rem] text-slate-500 hidden sm:inline">
                Tip: drag a deck onto a folder pill above
              </span>
            )}
          </div>
          {displayedMine.length === 0 ? (
            <p className="text-sm text-slate-400 py-4 px-4 rounded-2xl border border-dashed border-white/10 bg-slate-900/30">
              {selectedFolder === '__all'
                ? `No decks yet. Click New Deck to create one${showStarterExamples ? ', or load a starter deck below' : ''}.`
                : 'No decks in this folder yet. Drag a deck onto this folder pill to move it here.'}
            </p>
          ) : (
            <div className={DECK_GRID}>
              {displayedMine.map(deck => renderCard(deck, true))}
            </div>
          )}
        </section>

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

const ICON_BUTTON = 'p-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 border border-white/10 cursor-pointer transition-colors disabled:opacity-60';

const DeckCard = React.memo(function DeckCard({
  deck,
  armed,
  busy,
  isMine,
  isActive,
  isHostCategory,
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
  isHostCategory: boolean;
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
  const filledCount = useMemo(
    () =>
      deck.questions.filter(
        q => q.type === 'mystery_card' || (q.title && q.title.trim().length > 0 && q.title !== 'Blank Question')
      ).length,
    [deck.questions]
  );
  const fillerCount = useMemo(
    () => (onTrimFiller ? countTrailingDefaultFiller(deck.questions) : 0),
    [deck.questions, Boolean(onTrimFiller)]
  );
  const description = deck.description?.trim();

  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (!menuRef.current?.contains(e.target as Node)) setMenuOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [menuOpen]);

  const folderName = isMine && 'folder' in deck ? (deck as { folder?: string }).folder : undefined;

  return (
    <div
      id={`library-bank-${deck.id}`}
      draggable={isMine}
      onDragStart={isMine ? e => {
        e.dataTransfer.setData(DECK_DRAG_TYPE, deck.id);
        e.dataTransfer.effectAllowed = 'move';
      } : undefined}
      className={`relative h-44 rounded-2xl border p-3.5 flex flex-col gap-1.5 bg-indigo-950/45 transition-colors ${
        isMine ? 'cursor-grab active:cursor-grabbing' : ''
      } ${isActive ? 'border-emerald-400/80 ring-1 ring-emerald-400/50' : 'border-indigo-300/20 hover:border-indigo-300/45'}`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-base font-bold text-white leading-tight truncate" title={deck.name}>{deck.name}</span>
          {isActive && (
            <span className="px-2 py-0.5 rounded-full text-[0.625rem] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-400/40 shrink-0">
              Active
            </span>
          )}
        </div>
        <div className="flex items-center gap-1 shrink-0" ref={menuRef}>
          <span className={`text-xs font-semibold ${isStatesDeck ? 'text-fuchsia-300' : 'text-amber-300'}`}>
            {isStatesDeck
              ? filledCount < 50
                ? `${filledCount}/50`
                : '50 states'
              : `${deck.questions.length} Qs`}
          </span>
          <button
            type="button"
            onClick={() => setMenuOpen(o => !o)}
            className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 cursor-pointer"
            aria-label={`More actions for ${deck.name}`}
          >
            <MoreHorizontal className="w-4 h-4" />
          </button>
          {menuOpen && (
            <div className="absolute right-3 top-10 z-30 w-48 rounded-xl bg-slate-900 border border-white/15 shadow-2xl py-1 text-xs font-semibold">
              {onDuplicate && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    setMenuOpen(false);
                    onDuplicate();
                  }}
                  className="w-full px-3 py-2 flex items-center gap-2 text-slate-200 hover:bg-white/10 cursor-pointer text-left"
                >
                  <Copy className="w-3.5 h-3.5 text-slate-400" />
                  Copy to My Decks
                </button>
              )}
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setMenuOpen(false);
                  onCopyToOtherCategory();
                }}
                className="w-full px-3 py-2 flex items-center gap-2 text-slate-200 hover:bg-white/10 cursor-pointer text-left"
              >
                <ArrowRightLeft className="w-3.5 h-3.5 text-slate-400" />
                <span className="truncate">{copyToOtherTooltip}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onExportPdf();
                }}
                className="w-full px-3 py-2 flex items-center gap-2 text-slate-200 hover:bg-white/10 cursor-pointer text-left"
              >
                <FileDown className="w-3.5 h-3.5 text-slate-400" />
                Export PDF
              </button>
              {onDelete && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    if (isArmed('delete')) {
                      setMenuOpen(false);
                      onDelete();
                    } else {
                      onArm({ id: deck.id, mode: 'delete' });
                    }
                  }}
                  className={`w-full px-3 py-2 flex items-center gap-2 cursor-pointer text-left border-t border-white/10 mt-1 pt-2 ${
                    isArmed('delete')
                      ? 'text-rose-200 bg-rose-600/30'
                      : 'text-rose-300 hover:bg-rose-950/50'
                  }`}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  {isArmed('delete') ? 'Click again to delete' : 'Delete Deck'}
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {folderName && (
        <span className="inline-flex items-center gap-1 w-fit px-2 py-0.5 rounded-full text-[0.625rem] font-semibold bg-sky-500/15 text-sky-200 border border-sky-400/25">
          <Folder className="w-2.5 h-2.5" />
          {folderName}
        </span>
      )}

      {deck.lessonGoal?.trim() && (
        <p className="text-xs text-rose-200 leading-snug line-clamp-1" title={deck.lessonGoal}>{deck.lessonGoal}</p>
      )}
      {description ? (
        <p className="text-xs text-slate-300 leading-snug line-clamp-2">{description}</p>
      ) : (
        <p className="text-xs text-slate-500 leading-snug line-clamp-2">
          <MarkedPrompt text={deck.questions[0]?.title || 'No questions written yet'} />
        </p>
      )}

      {fillerCount > 0 && (
        <div
          className="flex items-center gap-1.5 px-2 py-1 rounded-lg bg-amber-500/15 border border-amber-500/40 text-[0.6875rem] text-amber-100"
          title={`Questions ${deck.questions.length - fillerCount + 1}–${deck.questions.length} are built-in examples added by an older version.`}
        >
          <AlertTriangle className="w-3 h-3 text-amber-400 shrink-0" />
          <span className="flex-1 truncate">Filler Q{deck.questions.length - fillerCount + 1}–{deck.questions.length}</span>
          <button
            type="button"
            disabled={busy}
            onClick={() => (isArmed('trim') ? onTrimFiller?.(fillerCount) : onArm({ id: deck.id, mode: 'trim' }))}
            className="px-1.5 py-0.5 rounded font-semibold bg-slate-800 hover:bg-slate-700 text-amber-200 border border-white/15 cursor-pointer shrink-0"
          >
            {isArmed('trim') ? 'Sure?' : 'Trim'}
          </button>
        </div>
      )}

      <div className="flex items-center gap-2 mt-auto pt-1">
        {isActive && isHostCategory && onPlay ? (
          <button
            type="button"
            disabled={busy}
            onClick={onPlay}
            className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-xs sm:text-sm font-semibold border cursor-pointer transition-colors bg-emerald-500 hover:bg-emerald-400 text-slate-950 border-emerald-200 shadow-sm"
            title="Start playing with this deck"
          >
            <Play className="w-3.5 h-3.5 fill-current" />
            Play
          </button>
        ) : (
          <button
            type="button"
            disabled={busy}
            onClick={onLoad}
            className={`flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-xs sm:text-sm font-semibold border cursor-pointer transition-colors ${
              isArmed('load') ? 'bg-emerald-500 hover:bg-emerald-400 text-slate-950 border-emerald-200' : 'bg-slate-800 hover:bg-slate-700 text-slate-100 border-white/15'
            }`}
            title={
              isHostCategory
                ? 'Use this deck in the activity'
                : `Set as active deck for ${targetActivityLabel}`
            }
          >
            <Play className="w-3.5 h-3.5" />
            {isArmed('load') ? 'Replace?' : isHostCategory ? 'Load' : 'Set Active'}
          </button>
        )}
        {onEdit && (
          <button
            type="button"
            disabled={busy}
            onClick={onEdit}
            className={`flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-xs sm:text-sm font-semibold border cursor-pointer transition-colors ${
              isArmed('edit') ? 'bg-emerald-500 hover:bg-emerald-400 text-slate-950 border-emerald-200' : 'bg-indigo-600 hover:bg-indigo-500 text-white border-indigo-400/60'
            }`}
            title="Open in the Question Editor"
          >
            <Pencil className="w-3.5 h-3.5" />
            {isArmed('edit') ? 'Replace?' : 'Edit'}
          </button>
        )}
      </div>
    </div>
  );
});
