import type { DeckFormat, GameTheme, Question } from '@/shared/types';
import type { CloudQuestionBank } from '@/shared/utils/firebase';
import { legacySlashesToMarks } from '@/shared/markedPrompt';
import { optimizeDataUrl } from '@/shared/utils/imageUtils';
import {
  deleteIdbDeck,
  deleteIdbWorkingDeck,
  getAllIdbDecks,
  getIdbWorkingDeck,
  putIdbDeck,
  putIdbWorkingDeck,
  type WorkingDeckRecord,
} from './deckStorageIdb';

/**
 * Universal deck and working-deck storage ("My Decks" + per-edition active board decks).
 * Synchronizes across an in-memory cache, localStorage (fast synchronous reads),
 * IndexedDB (durable multi-megabyte local storage), and personal Google Drive.
 */

const LOCAL_DECKS_KEY = 'superstar_local_custom_banks_v1';
const LOCAL_FOLDERS_KEY = 'superstar_deck_folders_v1';
const WORKING_META_PREFIX = 'mp_working_meta_v1_';
const CLASSIC_GOAL_KEY = 'mp_classic_lesson_goal_v1';
const PARTY_GOAL_PREFIX = 'mp_party_lesson_goal_v1_';

export type Deck = CloudQuestionBank;
export type { WorkingDeckRecord };

export interface WorkingDeckMeta {
  updatedAt?: string;
  activeBankId?: string;
  activeBankName?: string;
  lessonGoal?: string;
}

type CloudSave = (bank: {
  id?: string;
  name: string;
  lessonGoal: string;
  questions: Question[];
  folder?: string;
  description?: string;
  format?: DeckFormat;
  updatedAt?: string;
}) => Promise<{ success: boolean; bank?: CloudQuestionBank; error?: string }>;

const memoryDecks = new Map<string, Deck>();
const latestRevisionByDeck = new Map<string, number>();
const inFlightByDeck = new Map<string, Promise<unknown>>();
let revisionSeq = 0;

export function resetDeckLibraryMemoryForTests(): void {
  memoryDecks.clear();
  latestRevisionByDeck.clear();
  inFlightByDeck.clear();
  revisionSeq = 0;
}

export function parseUpdatedAt(iso?: string): number {
  if (!iso) return 0;
  const ts = Date.parse(iso);
  return Number.isFinite(ts) ? ts : 0;
}

export function normalizeQuestionSync<T extends Question>(question: T): T {
  const canonicalImage = question.imageUrl || question.image || undefined;
  const copy = {
    ...question,
    title: legacySlashesToMarks(question.title || ''),
  } as T & { image?: string; imageUrl?: string };
  if (canonicalImage) {
    copy.imageUrl = canonicalImage;
  } else {
    delete copy.imageUrl;
  }
  delete copy.image;
  return copy;
}

/** Shrink large embedded images so a deck stays fast in browser storage and Google Drive. */
export async function prepareQuestionsForStorage(questions: Question[]): Promise<Question[]> {
  const pass1 = await Promise.all(
    questions.map(async (rawQuestion) => {
      const question = normalizeQuestionSync(rawQuestion);
      let imageUrl = question.imageUrl;
      if (imageUrl && imageUrl.startsWith('data:image/') && imageUrl.length > 50_000) {
        try {
          imageUrl = await optimizeDataUrl(imageUrl, 640, 0.72);
        } catch {
          // keep normalized imageUrl if optimization fails
        }
      }
      return imageUrl ? { ...question, imageUrl } : question;
    })
  );

  const bytes = new Blob([JSON.stringify(pass1)]).size;
  if (bytes <= 3_500_000) {
    return pass1;
  }

  return Promise.all(
    pass1.map(async (question) => {
      let imageUrl = question.imageUrl;
      if (imageUrl && imageUrl.startsWith('data:image/') && imageUrl.length > 25_000) {
        try {
          imageUrl = await optimizeDataUrl(imageUrl, 440, 0.58);
        } catch {
          // keep pass1 imageUrl if optimization fails
        }
      }
      return imageUrl ? { ...question, imageUrl } : question;
    })
  );
}

/**
 * Merge local and cloud deck lists by ID, keeping whichever copy has the newer `updatedAt`.
 * On equal timestamps, prefers the cloud copy. Results are sorted newest-first.
 */
export function mergeDecksByUpdatedAt(localDecks: Deck[], cloudDecks: Deck[]): Deck[] {
  const byId = new Map<string, Deck>();
  for (const deck of cloudDecks) {
    byId.set(deck.id, deck);
  }
  for (const local of localDecks) {
    const existing = byId.get(local.id);
    if (!existing || parseUpdatedAt(local.updatedAt) > parseUpdatedAt(existing.updatedAt)) {
      byId.set(local.id, local);
    }
  }
  return Array.from(byId.values()).sort((a, b) => parseUpdatedAt(b.updatedAt) - parseUpdatedAt(a.updatedAt));
}

/**
 * Returns local decks that do not exist in `cloudDecks` yet or have a strictly newer `updatedAt`.
 */
export function findDecksNeedingCloudSync(localDecks: Deck[], cloudDecks: Deck[]): Deck[] {
  const cloudById = new Map(cloudDecks.map(d => [d.id, d]));
  return localDecks.filter((local) => {
    const cloud = cloudById.get(local.id);
    if (!cloud) return true;
    return parseUpdatedAt(local.updatedAt) > parseUpdatedAt(cloud.updatedAt);
  });
}

/**
 * Returns true when a cloud working deck should replace the local working deck.
 */
export function shouldApplyCloudWorkingDeck(
  localUpdatedAt: string | undefined,
  hasLocalCustomDeck: boolean,
  cloudUpdatedAt: string | undefined
): boolean {
  if (!hasLocalCustomDeck) return true;
  return parseUpdatedAt(cloudUpdatedAt) > parseUpdatedAt(localUpdatedAt);
}

function readLocalStorageDecks(): Deck[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(LOCAL_DECKS_KEY) || '[]');
    if (Array.isArray(parsed)) return parsed;
  } catch {
    // ignore corrupt or unavailable localStorage
  }
  return [];
}

function syncMemoryFromDecks(decks: Deck[]): void {
  for (const deck of decks) {
    const current = memoryDecks.get(deck.id);
    if (!current || parseUpdatedAt(deck.updatedAt) >= parseUpdatedAt(current.updatedAt)) {
      memoryDecks.set(deck.id, deck);
    }
  }
}

export function loadLocalDecks(): Deck[] {
  const lsDecks = readLocalStorageDecks();
  const byId = new Map<string, Deck>();
  for (const deck of lsDecks) {
    byId.set(deck.id, deck);
  }
  for (const mem of memoryDecks.values()) {
    const existing = byId.get(mem.id);
    if (!existing || parseUpdatedAt(mem.updatedAt) >= parseUpdatedAt(existing.updatedAt)) {
      byId.set(mem.id, mem);
    }
  }
  const merged = Array.from(byId.values()).sort(
    (a, b) => parseUpdatedAt(b.updatedAt) - parseUpdatedAt(a.updatedAt)
  );
  syncMemoryFromDecks(merged);
  return merged;
}

/** Returns false when the browser refused the write (usually storage quota). */
export function saveLocalDecks(decks: Deck[]): boolean {
  memoryDecks.clear();
  for (const deck of decks) {
    memoryDecks.set(deck.id, deck);
  }
  try {
    localStorage.setItem(LOCAL_DECKS_KEY, JSON.stringify(decks));
    return true;
  } catch {
    return false;
  }
}

export async function loadAllLocalDecks(): Promise<Deck[]> {
  const syncDecks = loadLocalDecks();
  const idbDecks = await getAllIdbDecks();
  if (idbDecks.length === 0) return syncDecks;

  const byId = new Map<string, Deck>();
  for (const deck of syncDecks) {
    byId.set(deck.id, deck);
  }
  for (const idbDeck of idbDecks) {
    const existing = byId.get(idbDeck.id);
    if (!existing || parseUpdatedAt(idbDeck.updatedAt) > parseUpdatedAt(existing.updatedAt)) {
      byId.set(idbDeck.id, idbDeck);
    }
  }
  const merged = Array.from(byId.values()).sort(
    (a, b) => parseUpdatedAt(b.updatedAt) - parseUpdatedAt(a.updatedAt)
  );
  syncMemoryFromDecks(merged);
  try {
    localStorage.setItem(LOCAL_DECKS_KEY, JSON.stringify(merged));
  } catch {
    // localStorage quota exceeded; memory + IndexedDB still hold the full list
  }
  return merged;
}

export async function deleteLocalDeck(deckId: string): Promise<void> {
  memoryDecks.delete(deckId);
  const remaining = readLocalStorageDecks().filter(d => d.id !== deckId);
  try {
    localStorage.setItem(LOCAL_DECKS_KEY, JSON.stringify(remaining));
  } catch {
    // ignore
  }
  await deleteIdbDeck(deckId);
}

export function loadStoredFolders(): string[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(LOCAL_FOLDERS_KEY) || '[]');
    if (Array.isArray(parsed)) return parsed.filter((f): f is string => typeof f === 'string' && f.trim().length > 0);
  } catch {}
  return [];
}

export function saveStoredFolders(folders: string[]) {
  try {
    localStorage.setItem(LOCAL_FOLDERS_KEY, JSON.stringify(folders));
  } catch {}
}

export function newDeckId(): string {
  return `local_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

export interface PersistResult {
  deck: Deck;
  savedLocally: boolean;
  savedToCloud: boolean;
  cloudError?: string;
}

export async function waitForPendingSaves(): Promise<void> {
  while (inFlightByDeck.size > 0) {
    const pending = Array.from(inFlightByDeck.values());
    await Promise.allSettled(pending);
  }
}

/**
 * Save a deck locally (synchronously in memory + localStorage, durably in IndexedDB)
 * and, when a cloud save is given (connected to Google Drive), to Google Drive with the same id and updatedAt.
 * Concurrent saves for the same deck ID are serialized so older writes cannot clobber newer ones.
 */
export async function persistDeck(deck: Deck, cloudSave?: CloudSave): Promise<PersistResult> {
  const revision = ++revisionSeq;
  latestRevisionByDeck.set(deck.id, revision);

  const normalizedSync: Deck = {
    ...deck,
    name: deck.name.trim().slice(0, 40),
    lessonGoal: deck.lessonGoal.trim(),
    questions: deck.questions.map(q => normalizeQuestionSync(q)),
    updatedAt: new Date().toISOString(),
  };

  // Write synchronously BEFORE any await so immediate navigation/unmount never loses edits
  const syncMerged = [normalizedSync, ...loadLocalDecks().filter(d => d.id !== normalizedSync.id)];
  const syncLsOk = saveLocalDecks(syncMerged);

  const previous = inFlightByDeck.get(deck.id) ?? Promise.resolve();
  const task = previous
    .catch(() => undefined)
    .then(async (): Promise<PersistResult> => {
      const optimizedQuestions = await prepareQuestionsForStorage(normalizedSync.questions);

      if (latestRevisionByDeck.get(deck.id) !== revision) {
        return {
          deck: normalizedSync,
          savedLocally: syncLsOk,
          savedToCloud: false,
        };
      }

      const saved: Deck = {
        ...normalizedSync,
        questions: optimizedQuestions,
      };

      const afterOptList = [saved, ...loadLocalDecks().filter(d => d.id !== saved.id)];
      const lsOk = saveLocalDecks(afterOptList);
      const idbOk = await putIdbDeck(saved);
      const savedLocally = idbOk || lsOk;

      let savedToCloud = false;
      let cloudError: string | undefined;
      if (cloudSave) {
        try {
          const result = await cloudSave({
            id: saved.id,
            name: saved.name,
            lessonGoal: saved.lessonGoal,
            questions: saved.questions,
            folder: saved.folder ?? '',
            description: saved.description ?? '',
            ...(saved.format ? { format: saved.format } : {}),
            updatedAt: saved.updatedAt,
          });
          savedToCloud = result.success;
          cloudError = result.error;
        } catch {
          cloudError = 'Could not reach the cloud library.';
        }
      }

      return { deck: saved, savedLocally, savedToCloud, cloudError };
    });

  const tracked = task.finally(() => {
    if (inFlightByDeck.get(deck.id) === tracked) {
      inFlightByDeck.delete(deck.id);
    }
  });
  inFlightByDeck.set(deck.id, tracked);

  return tracked;
}

export function loadWorkingDeckMeta(theme: GameTheme): WorkingDeckMeta {
  try {
    const raw = localStorage.getItem(`${WORKING_META_PREFIX}${theme}`);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        return {
          updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : undefined,
          activeBankId: typeof parsed.activeBankId === 'string' && parsed.activeBankId ? parsed.activeBankId : undefined,
          activeBankName:
            typeof parsed.activeBankName === 'string' && parsed.activeBankName ? parsed.activeBankName : undefined,
          lessonGoal: typeof parsed.lessonGoal === 'string' ? parsed.lessonGoal : undefined,
        };
      }
    }
  } catch {
    // ignore
  }
  return {};
}

export function saveWorkingDeckMeta(theme: GameTheme, meta: WorkingDeckMeta): boolean {
  try {
    localStorage.setItem(`${WORKING_META_PREFIX}${theme}`, JSON.stringify(meta));
    return true;
  } catch {
    return false;
  }
}

function writeWorkingDeckGoalLocal(theme: GameTheme, goal: string): void {
  try {
    if (theme === 'classic') {
      localStorage.setItem(CLASSIC_GOAL_KEY, goal.trim());
    } else {
      localStorage.setItem(`${PARTY_GOAL_PREFIX}${theme}`, goal);
    }
  } catch {
    // ignore
  }
}

function readWorkingDeckGoalLocal(theme: GameTheme): string {
  try {
    if (theme === 'classic') {
      return (localStorage.getItem(CLASSIC_GOAL_KEY) ?? '').trim();
    }
    return localStorage.getItem(`${PARTY_GOAL_PREFIX}${theme}`) || '';
  } catch {
    return '';
  }
}

/**
 * Synchronously writes the working deck for `theme` to localStorage (best-effort)
 * and durably persists the full WorkingDeckRecord to IndexedDB.
 */
export async function saveWorkingDeckLocal(record: WorkingDeckRecord): Promise<boolean> {
  const normalizedQuestions = record.questions.map(q => normalizeQuestionSync(q));
  const cleanRecord: WorkingDeckRecord = {
    ...record,
    questions: normalizedQuestions,
  };

  let lsOk = false;
  try {
    localStorage.setItem(`mp_custom_blocks_v5_${record.theme}`, JSON.stringify(normalizedQuestions));
    lsOk = true;
  } catch {
    // localStorage quota exceeded; IndexedDB below handles large payloads
  }

  try {
    if (record.activeBankId) localStorage.setItem(`mp_active_bank_id_${record.theme}`, record.activeBankId);
    else localStorage.removeItem(`mp_active_bank_id_${record.theme}`);

    if (record.activeBankName) localStorage.setItem(`mp_active_bank_name_${record.theme}`, record.activeBankName);
    else localStorage.removeItem(`mp_active_bank_name_${record.theme}`);
  } catch {
    // ignore
  }

  writeWorkingDeckGoalLocal(record.theme, record.lessonGoal);
  saveWorkingDeckMeta(record.theme, {
    updatedAt: record.updatedAt,
    activeBankId: record.activeBankId,
    activeBankName: record.activeBankName,
    lessonGoal: record.lessonGoal,
  });

  const idbOk = await putIdbWorkingDeck(cleanRecord);
  return idbOk || lsOk;
}

/**
 * Loads the newest local working deck for `theme` across localStorage and IndexedDB.
 */
export async function loadWorkingDeckLocal(theme: GameTheme): Promise<WorkingDeckRecord | null> {
  let lsRecord: WorkingDeckRecord | null = null;
  try {
    const raw =
      localStorage.getItem(`mp_custom_blocks_v5_${theme}`) ||
      localStorage.getItem(`mp_custom_blocks_v4_${theme}`) ||
      localStorage.getItem(`mp_custom_blocks_v3_${theme}`);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        const meta = loadWorkingDeckMeta(theme);
        const bankId = meta.activeBankId || localStorage.getItem(`mp_active_bank_id_${theme}`) || undefined;
        const bankName = meta.activeBankName || localStorage.getItem(`mp_active_bank_name_${theme}`) || undefined;
        const goal = meta.lessonGoal ?? readWorkingDeckGoalLocal(theme);
        lsRecord = {
          theme,
          questions: parsed.map((q: Question) => normalizeQuestionSync(q)),
          lessonGoal: goal,
          activeBankId: bankId,
          activeBankName: bankName,
          updatedAt: meta.updatedAt || '',
        };
      }
    }
  } catch {
    // ignore
  }

  const idbRecord = await getIdbWorkingDeck(theme);

  if (lsRecord && idbRecord) {
    return parseUpdatedAt(idbRecord.updatedAt) >= parseUpdatedAt(lsRecord.updatedAt)
      ? idbRecord
      : lsRecord;
  }
  return idbRecord || lsRecord;
}

export async function clearWorkingDeckLocal(theme: GameTheme): Promise<void> {
  try {
    localStorage.removeItem(`mp_custom_blocks_v5_${theme}`);
    localStorage.removeItem(`mp_custom_blocks_v4_${theme}`);
    localStorage.removeItem(`mp_custom_blocks_v3_${theme}`);
    localStorage.removeItem(`mp_custom_blocks_v2_${theme}`);
    localStorage.removeItem(`${WORKING_META_PREFIX}${theme}`);
    localStorage.removeItem(`mp_active_bank_id_${theme}`);
    localStorage.removeItem(`mp_active_bank_name_${theme}`);
  } catch {
    // ignore
  }
  await deleteIdbWorkingDeck(theme);
}
