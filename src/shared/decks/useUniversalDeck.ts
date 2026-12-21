import { useCallback, useEffect, useRef, useState } from 'react';
import { BlockState, GameQuestion, GameTheme, QuestionType } from '@/shared/types';
import { useAuth } from '@/shared/context/AuthContext';
import { resetCloudWriteCooldown } from '@/shared/utils/googleDrive';
import {
  createGameBlocks,
  getSavedWorkingDeck,
  makeBlankQuestion,
} from '@/games/mario-party-quiz/createBlocks';
import { loadPartyLessonGoal, persistPartyLessonGoal } from '@/games/mario-party-quiz/data/lessonGoal';
import {
  loadClassicLessonGoal,
  persistClassicLessonGoal,
  resetClassicLessonGoal,
} from '@/games/mario-blast-classic/data/classicLesson';
import {
  clearWorkingDeckLocal,
  findDecksNeedingCloudSync,
  loadAllLocalDecks,
  loadWorkingDeckLocal,
  loadWorkingDeckMeta,
  mergeDecksByUpdatedAt,
  normalizeQuestionSync,
  parseUpdatedAt,
  prepareQuestionsForStorage,
  saveWorkingDeckLocal,
  shouldApplyCloudWorkingDeck,
  waitForPendingSaves,
  WorkingDeckRecord,
} from './deckLibrary';
import { adaptQuestionsToUsStates } from './deckFormat';

export interface UseUniversalDeckOptions {
  theme: GameTheme;
  blocks: BlockState[];
  isStudioOpen: boolean;
  isLiveGame?: boolean;
  onReplaceBlocks: (blocks: BlockState[], toast?: string) => void;
  onUpdateBlock: (blockId: number, question: GameQuestion) => void;
  showToast: (msg: string) => void;
}

function readInitialGoal(theme: GameTheme): string {
  return theme === 'classic' ? loadClassicLessonGoal() : loadPartyLessonGoal(theme);
}

function writeLocalGoal(theme: GameTheme, goal: string): void {
  if (theme === 'classic') {
    persistClassicLessonGoal(goal);
  } else {
    persistPartyLessonGoal(theme, goal);
  }
}

function readInitialBankKey(key: string): string | undefined {
  try {
    return localStorage.getItem(key) || undefined;
  } catch {
    return undefined;
  }
}

function sanitizeForTheme(theme: GameTheme, question: GameQuestion): GameQuestion {
  const normalized = normalizeQuestionSync(question);
  if (normalized.type === 'mystery_card') {
    return { ...normalized, rewardCoins: 0 };
  }
  const minCoins = theme === 'classic' ? 0 : 1;
  return {
    ...normalized,
    rewardCoins: Math.max(minCoins, Number(normalized.rewardCoins) || minCoins),
  };
}

export function useUniversalDeck({
  theme,
  blocks,
  isStudioOpen,
  isLiveGame = false,
  onReplaceBlocks,
  onUpdateBlock,
  showToast,
}: UseUniversalDeckOptions) {
  const {
    user,
    isLoggedIn,
    driveConnected,
    reconnectDrive,
    saveQuestionsCloud,
    loadQuestionsCloud,
    saveQuestionBank,
    listQuestionBanks,
  } = useAuth();

  const [lessonGoal, setLessonGoal] = useState<string>(() => readInitialGoal(theme));
  const [activeBankId, setActiveBankId] = useState<string | undefined>(() =>
    readInitialBankKey(`mp_active_bank_id_${theme}`)
  );
  const [activeBankName, setActiveBankName] = useState<string | undefined>(() =>
    readInitialBankKey(`mp_active_bank_name_${theme}`)
  );

  const workingQuestionsRef = useRef<GameQuestion[]>(
    getSavedWorkingDeck(theme).map(q => sanitizeForTheme(theme, q))
  );
  const [deckLength, setDeckLength] = useState<number>(() => workingQuestionsRef.current.length);
  const workingUpdatedAtRef = useRef<string | undefined>(loadWorkingDeckMeta(theme).updatedAt);

  const blocksRef = useRef(blocks);
  blocksRef.current = blocks;

  const lessonGoalRef = useRef(lessonGoal);
  lessonGoalRef.current = lessonGoal;

  const activeBankIdRef = useRef(activeBankId);
  activeBankIdRef.current = activeBankId;

  const activeBankNameRef = useRef(activeBankName);
  activeBankNameRef.current = activeBankName;

  const isStudioOpenRef = useRef(isStudioOpen);
  isStudioOpenRef.current = isStudioOpen;

  const isLiveGameRef = useRef(isLiveGame);
  isLiveGameRef.current = isLiveGame;

  const cloudSyncRevRef = useRef(0);
  const prevStudioOpenRef = useRef(isStudioOpen);
  const hasStudioEditedRef = useRef(false);

  const syncToCloudSerialized = useCallback(
    async (
      questions: GameQuestion[],
      extras: { lessonGoal: string; updatedAt: string; activeBankId?: string; activeBankName?: string }
    ): Promise<boolean> => {
      if (!isLoggedIn || !user) return false;
      const rev = ++cloudSyncRevRef.current;
      const prepared = await prepareQuestionsForStorage(questions);
      if (cloudSyncRevRef.current !== rev) return false;
      return saveQuestionsCloud(theme, prepared, {
        lessonGoal: extras.lessonGoal,
        updatedAt: extras.updatedAt,
        activeBankId: extras.activeBankId ?? '',
        activeBankName: extras.activeBankName ?? '',
      });
    },
    [isLoggedIn, user, saveQuestionsCloud, theme]
  );

  const persistWorkingDeck = useCallback(
    async (
      questions: GameQuestion[],
      overrides?: {
        lessonGoal?: string;
        activeBankId?: string;
        activeBankName?: string;
        updatedAt?: string;
        skipCloud?: boolean;
      }
    ): Promise<{ savedLocally: boolean; savedToCloud: boolean }> => {
      const nextGoal = overrides?.lessonGoal !== undefined ? overrides.lessonGoal : lessonGoalRef.current;
      const nextBankId = overrides && 'activeBankId' in overrides ? overrides.activeBankId : activeBankIdRef.current;
      const nextBankName = overrides && 'activeBankName' in overrides ? overrides.activeBankName : activeBankNameRef.current;
      const updatedAt = overrides?.updatedAt || new Date().toISOString();

      const sanitized = questions.map(q => sanitizeForTheme(theme, q));
      workingQuestionsRef.current = sanitized;
      workingUpdatedAtRef.current = updatedAt;
      setDeckLength(sanitized.length);

      const savedLocally = await saveWorkingDeckLocal({
        theme,
        questions: sanitized,
        lessonGoal: nextGoal,
        activeBankId: nextBankId,
        activeBankName: nextBankName,
        updatedAt,
      });

      let savedToCloud = false;
      if (!overrides?.skipCloud && isLoggedIn && driveConnected && user) {
        try {
          savedToCloud = await syncToCloudSerialized(sanitized, {
            lessonGoal: nextGoal,
            updatedAt,
            activeBankId: nextBankId,
            activeBankName: nextBankName,
          });
        } catch {
          savedToCloud = false;
        }
      }

      if (!savedLocally && !savedToCloud) {
        showToast('⚠️ Could not save questions — browser storage may be full. Connect Google Drive to back them up.');
      }

      return { savedLocally, savedToCloud };
    },
    [theme, isLoggedIn, driveConnected, user, syncToCloudSerialized, showToast]
  );

  const handleActiveBankChange = useCallback(
    (bankId?: string, bankName?: string) => {
      setActiveBankId(bankId);
      setActiveBankName(bankName);
      activeBankIdRef.current = bankId;
      activeBankNameRef.current = bankName;
      try {
        if (bankId) localStorage.setItem(`mp_active_bank_id_${theme}`, bankId);
        else localStorage.removeItem(`mp_active_bank_id_${theme}`);
        if (bankName) localStorage.setItem(`mp_active_bank_name_${theme}`, bankName);
        else localStorage.removeItem(`mp_active_bank_name_${theme}`);
      } catch {
        // storage unavailable
      }
    },
    [theme]
  );

  // Hydrate working deck and sync universal decks across IndexedDB, localStorage, and Firestore
  useEffect(() => {
    let cancelled = false;

    const hydrate = async () => {
      await waitForPendingSaves();
      if (cancelled) return;

      const localWorking = await loadWorkingDeckLocal(theme);
      const localDecks = await loadAllLocalDecks();
      if (cancelled) return;

      const hasLocalCustom = Boolean(localWorking && localWorking.questions.length > 0);
      let resolved: WorkingDeckRecord | null = localWorking;
      let resolvedToast: string | undefined;
      let shouldUpdateState = Boolean(localWorking);

      let mergedDecks = localDecks;

      if (isLoggedIn && driveConnected && user) {
        const [cloudWorking, cloudDecks] = await Promise.all([
          loadQuestionsCloud(theme).catch(() => null),
          listQuestionBanks().catch(() => []),
        ]);
        if (cancelled) return;

        mergedDecks = mergeDecksByUpdatedAt(localDecks, cloudDecks);

        // Background-sync any local library decks missing or newer than cloud (sequential; stop on error)
        const unsynced = findDecksNeedingCloudSync(localDecks, cloudDecks);
        for (const deck of unsynced) {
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

        if (cloudWorking && cloudWorking.questions.length > 0) {
          if (shouldApplyCloudWorkingDeck(localWorking?.updatedAt, hasLocalCustom, cloudWorking.updatedAt)) {
            const nextGoal =
              cloudWorking.lessonGoal !== undefined
                ? theme === 'classic'
                  ? cloudWorking.lessonGoal.trim()
                  : cloudWorking.lessonGoal
                : localWorking?.lessonGoal ?? lessonGoalRef.current;

            resolved = {
              theme,
              questions: cloudWorking.questions.map(q => sanitizeForTheme(theme, q)),
              lessonGoal: nextGoal,
              activeBankId: cloudWorking.activeBankId ?? localWorking?.activeBankId,
              activeBankName: cloudWorking.activeBankName ?? localWorking?.activeBankName,
              updatedAt: cloudWorking.updatedAt || new Date().toISOString(),
            };
            shouldUpdateState = true;
            resolvedToast = `☁️ Synced ${resolved.questions.length} custom questions from Google Drive (${user.displayName || 'User'})!`;
            await saveWorkingDeckLocal(resolved);
          } else if (
            hasLocalCustom &&
            localWorking &&
            parseUpdatedAt(localWorking.updatedAt) > parseUpdatedAt(cloudWorking.updatedAt)
          ) {
            void syncToCloudSerialized(localWorking.questions.map(q => sanitizeForTheme(theme, q)), {
              lessonGoal: localWorking.lessonGoal,
              updatedAt: localWorking.updatedAt || new Date().toISOString(),
              activeBankId: localWorking.activeBankId,
              activeBankName: localWorking.activeBankName,
            });
          }
        } else if (hasLocalCustom && localWorking) {
          void syncToCloudSerialized(localWorking.questions.map(q => sanitizeForTheme(theme, q)), {
            lessonGoal: localWorking.lessonGoal,
            updatedAt: localWorking.updatedAt || new Date().toISOString(),
            activeBankId: localWorking.activeBankId,
            activeBankName: localWorking.activeBankName,
          });
        }
      }

      // Universal cross-version sync: if the active library deck was edited elsewhere more recently, adopt it
      const linkedBankId = resolved?.activeBankId ?? activeBankIdRef.current;
      if (linkedBankId) {
        const linkedDeck = mergedDecks.find(d => d.id === linkedBankId);
        if (
          linkedDeck &&
          linkedDeck.questions.length > 0 &&
          parseUpdatedAt(linkedDeck.updatedAt) > parseUpdatedAt(resolved?.updatedAt)
        ) {
          const adapted =
            theme === 'alien_invasion'
              ? adaptQuestionsToUsStates(linkedDeck.questions)
              : linkedDeck.questions;
          resolved = {
            theme,
            questions: adapted.map(q => sanitizeForTheme(theme, q)),
            lessonGoal: linkedDeck.lessonGoal,
            activeBankId: linkedDeck.id,
            activeBankName: linkedDeck.name,
            updatedAt: linkedDeck.updatedAt,
          };
          shouldUpdateState = true;
          resolvedToast = `📚 Synced “${linkedDeck.name}”`;
          await saveWorkingDeckLocal(resolved);
          if (isLoggedIn && driveConnected && user) {
            void syncToCloudSerialized(resolved.questions.map(q => sanitizeForTheme(theme, q)), {
              lessonGoal: resolved.lessonGoal,
              updatedAt: resolved.updatedAt,
              activeBankId: resolved.activeBankId,
              activeBankName: resolved.activeBankName,
            });
          }
        }
      }

      if (cancelled || isStudioOpenRef.current || isLiveGameRef.current) return;

      if (resolved && shouldUpdateState) {
        const sanitized = resolved.questions.map(q => sanitizeForTheme(theme, q));
        workingQuestionsRef.current = sanitized;
        workingUpdatedAtRef.current = resolved.updatedAt || undefined;
        setDeckLength(sanitized.length);
        handleActiveBankChange(resolved.activeBankId, resolved.activeBankName);
        if (resolved.lessonGoal !== undefined) {
          setLessonGoal(resolved.lessonGoal);
          writeLocalGoal(theme, resolved.lessonGoal);
        }
        onReplaceBlocks(createGameBlocks(theme, sanitized), resolvedToast);
      }
    };

    void hydrate();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [theme, isLoggedIn, driveConnected, user?.uid]);

  const getStartBlocks = useCallback((): BlockState[] => {
    return createGameBlocks(theme, workingQuestionsRef.current, true);
  }, [theme]);

  const handleUpdateBlockQuestion = useCallback(
    (blockId: number, updatedQuestion: GameQuestion) => {
      const sanitized = sanitizeForTheme(theme, updatedQuestion);
      const nextBlocks = blocksRef.current.map(b =>
        b.id === blockId ? { ...b, question: sanitized } : b
      );
      blocksRef.current = nextBlocks;
      onUpdateBlock(blockId, sanitized);
      if (isStudioOpenRef.current) {
        hasStudioEditedRef.current = true;
      }
      void persistWorkingDeck(nextBlocks.map(b => b.question), {
        skipCloud: isStudioOpenRef.current,
      });
    },
    [theme, onUpdateBlock, persistWorkingDeck]
  );

  // Sync the working deck once to Firestore when closing Question Studio after edits
  useEffect(() => {
    const wasOpen = prevStudioOpenRef.current;
    prevStudioOpenRef.current = isStudioOpen;
    if (wasOpen && !isStudioOpen && hasStudioEditedRef.current) {
      hasStudioEditedRef.current = false;
      if (isLoggedIn && driveConnected && user) {
        void syncToCloudSerialized(workingQuestionsRef.current, {
          lessonGoal: lessonGoalRef.current,
          updatedAt: workingUpdatedAtRef.current || new Date().toISOString(),
          activeBankId: activeBankIdRef.current,
          activeBankName: activeBankNameRef.current,
        });
      }
    }
  }, [isStudioOpen, isLoggedIn, driveConnected, user, syncToCloudSerialized]);

  const handleReorderBlocks = useCallback(
    (newBlocks: BlockState[]) => {
      blocksRef.current = newBlocks;
      onReplaceBlocks(newBlocks);
      void persistWorkingDeck(newBlocks.map(b => b.question));
    },
    [onReplaceBlocks, persistWorkingDeck]
  );

  const handleResizeBlocks = useCallback(
    (newCount: number) => {
      const rawQuestions = blocksRef.current.map(b => b.question);
      const resizedBlocks = createGameBlocks(theme, rawQuestions, false, newCount);
      blocksRef.current = resizedBlocks;
      onReplaceBlocks(resizedBlocks, `📏 Deck adjusted to ${resizedBlocks.length} blocks!`);
      void persistWorkingDeck(resizedBlocks.map(b => b.question));
    },
    [theme, onReplaceBlocks, persistWorkingDeck]
  );

  const handleCreateBlankDeck = useCallback(
    (count?: number, defaultType: QuestionType = 'open_trivia') => {
      handleActiveBankChange(undefined, undefined);
      const target = count ?? blocksRef.current.length;
      const blankQuestions = Array.from({ length: target }, (_, i) => makeBlankQuestion(i, defaultType));
      const newBlocks = createGameBlocks(theme, blankQuestions, false, target);
      blocksRef.current = newBlocks;
      setLessonGoal('');
      lessonGoalRef.current = '';
      writeLocalGoal(theme, '');
      onReplaceBlocks(newBlocks, `✨ Created a fresh blank question deck (${target} blocks)!`);
      void persistWorkingDeck(newBlocks.map(b => b.question), {
        lessonGoal: '',
        activeBankId: undefined,
        activeBankName: undefined,
      });
    },
    [theme, handleActiveBankChange, onReplaceBlocks, persistWorkingDeck]
  );

  const handleResetAllQuestions = useCallback(() => {
    handleActiveBankChange(undefined, undefined);
    void clearWorkingDeckLocal(theme);
    const defaultBlocks = createGameBlocks(theme);
    blocksRef.current = defaultBlocks;

    const nextGoal = theme === 'classic' ? resetClassicLessonGoal() : '';
    if (theme !== 'classic') {
      writeLocalGoal(theme, '');
    }
    setLessonGoal(nextGoal);
    lessonGoalRef.current = nextGoal;

    const defaultQuestions = defaultBlocks.map(b => sanitizeForTheme(theme, b.question));
    workingQuestionsRef.current = defaultQuestions;
    const updatedAt = new Date().toISOString();
    workingUpdatedAtRef.current = updatedAt;
    setDeckLength(defaultBlocks.length);

    const toastMsg =
      theme === 'classic'
        ? `🔄 Restored the default Have You Ever lesson (${defaultBlocks.length} prompts)!`
        : `🔄 Restored all ${defaultBlocks.length} block questions to default curriculum!`;
    onReplaceBlocks(defaultBlocks, toastMsg);

    if (isLoggedIn && driveConnected && user) {
      void syncToCloudSerialized(defaultQuestions, {
        lessonGoal: nextGoal,
        updatedAt,
        activeBankId: '',
        activeBankName: '',
      });
    }
  }, [theme, handleActiveBankChange, onReplaceBlocks, isLoggedIn, driveConnected, user, syncToCloudSerialized]);

  const handleApplyQuestionBank = useCallback(
    (questions: GameQuestion[], goal: string, name: string, bankId?: string) => {
      handleActiveBankChange(bankId, name);
      const nextGoal = goal.trim();
      const sourceQuestions =
        theme === 'alien_invasion' ? adaptQuestionsToUsStates(questions) : questions;
      const normalized = sourceQuestions.map(q => sanitizeForTheme(theme, q));
      const next = createGameBlocks(theme, normalized);
      blocksRef.current = next;
      setLessonGoal(nextGoal);
      lessonGoalRef.current = nextGoal;
      writeLocalGoal(theme, nextGoal);
      onReplaceBlocks(next, `📚 ${name}`);
      void persistWorkingDeck(
        next.map(b => b.question),
        { lessonGoal: nextGoal, activeBankId: bankId, activeBankName: name }
      );
    },
    [theme, handleActiveBankChange, onReplaceBlocks, persistWorkingDeck]
  );

  const handleLessonGoalChange = useCallback(
    (goal: string) => {
      setLessonGoal(goal);
      lessonGoalRef.current = goal;
      writeLocalGoal(theme, goal);
    },
    [theme]
  );

  const commitLessonGoal = useCallback(
    (goal: string) => {
      const next = theme === 'classic' ? goal.trim() : goal;
      setLessonGoal(next);
      lessonGoalRef.current = next;
      writeLocalGoal(theme, next);
      void persistWorkingDeck(workingQuestionsRef.current, { lessonGoal: next });
    },
    [theme, persistWorkingDeck]
  );

  const handleManualSync = useCallback(async (): Promise<boolean> => {
    if (!isLoggedIn || !user) {
      showToast('ℹ️ Sign in with Google to back up questions to Google Drive.');
      return false;
    }
    if (!driveConnected) {
      const ok = await reconnectDrive();
      if (!ok) {
        showToast('⚠️ Connect Google Drive to back up your questions.');
        return false;
      }
    }
    resetCloudWriteCooldown();
    const questions = workingQuestionsRef.current;
    const updatedAt = workingUpdatedAtRef.current || new Date().toISOString();
    const prepared = await prepareQuestionsForStorage(questions);
    const success = await saveQuestionsCloud(theme, prepared, {
      lessonGoal: lessonGoalRef.current,
      updatedAt,
      activeBankId: activeBankIdRef.current ?? '',
      activeBankName: activeBankNameRef.current ?? '',
    });
    showToast(
      success
        ? `☁️ All ${prepared.length} questions successfully backed up to Google Drive!`
        : '⚠️ Could not sync to Google Drive. Check connection or permissions.'
    );
    return success;
  }, [isLoggedIn, driveConnected, reconnectDrive, user, saveQuestionsCloud, theme, showToast]);

  const handleManualLoad = useCallback(async (): Promise<boolean> => {
    if (!isLoggedIn || !user) {
      showToast('ℹ️ Sign in with Google to load your questions from Google Drive.');
      return false;
    }
    if (!driveConnected) {
      const ok = await reconnectDrive();
      if (!ok) {
        showToast('⚠️ Connect Google Drive to load your saved questions.');
        return false;
      }
    }
    const cloud = await loadQuestionsCloud(theme);
    if (cloud && cloud.questions.length > 0) {
      const sanitized = cloud.questions.map(q => sanitizeForTheme(theme, q));
      const next = createGameBlocks(theme, sanitized);
      const nextGoal =
        cloud.lessonGoal !== undefined
          ? theme === 'classic'
            ? cloud.lessonGoal.trim()
            : cloud.lessonGoal
          : lessonGoalRef.current;
      blocksRef.current = next;
      handleActiveBankChange(cloud.activeBankId, cloud.activeBankName);
      setLessonGoal(nextGoal);
      lessonGoalRef.current = nextGoal;
      writeLocalGoal(theme, nextGoal);
      onReplaceBlocks(next, `☁️ Loaded ${cloud.questions.length} custom questions from Google Drive!`);
      await persistWorkingDeck(sanitized, {
        lessonGoal: nextGoal,
        activeBankId: cloud.activeBankId,
        activeBankName: cloud.activeBankName,
        updatedAt: cloud.updatedAt || new Date().toISOString(),
        skipCloud: true,
      });
      return true;
    }
    showToast(`ℹ️ No custom questions found in Google Drive for ${theme} theme.`);
    return false;
  }, [isLoggedIn, driveConnected, reconnectDrive, user, loadQuestionsCloud, theme, handleActiveBankChange, onReplaceBlocks, persistWorkingDeck, showToast]);

  return {
    lessonGoal,
    activeBankId,
    activeBankName,
    deckLength,
    workingQuestionsRef,
    getStartBlocks,
    handleActiveBankChange,
    handleUpdateBlockQuestion,
    handleReorderBlocks,
    handleResizeBlocks,
    handleCreateBlankDeck,
    handleResetAllQuestions,
    handleApplyQuestionBank,
    handleLessonGoalChange,
    commitLessonGoal,
    handleManualSync,
    handleManualLoad,
  };
}
