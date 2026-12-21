import { BlockState, GameQuestion, GameTheme, Question, QuestionType } from '@/shared/types';
import { legacySlashesToMarks } from '@/shared/markedPrompt';
import { DEFAULT_QUESTIONS } from './data/questions';
import { SUMMER_QUESTIONS } from './data/summerQuestions';
import { HALLOWEEN_QUESTIONS } from './data/halloweenQuestions';
import { CLASSIC_QUESTIONS } from '@/games/mario-blast-classic/data/classicQuestions';
import { INVASION_DEFAULT_GAME_QUESTIONS } from '@/games/alien-invasion/data/invasionQuestions';

export const TOTAL_BLOCKS = 60;

/** Empty question used when a deck grows (Studio resize / insert). Never default curriculum. */
export function makeBlankQuestion(index: number, type: QuestionType = 'open_trivia'): GameQuestion {
  const base = { id: index + 1, blockNumber: index + 1, title: '', category: 'grammar', rewardCoins: 1 };
  if (type === 'multiple_choice') return { ...base, type, options: ['', '', '', ''], correctIndex: 0 };
  if (type === 'true_false') return { ...base, type, isTrue: true, explanation: '' };
  if (type === 'unscramble') return { ...base, type, targetWord: '', scrambledLetters: [] };
  if (type === 'mystery_card') return { ...base, type, description: '', rewardCoins: 0 };
  return { ...base, type: 'open_trivia', answer: '' };
}

const ALL_DEFAULT_QUESTIONS: Question[] = [
  ...DEFAULT_QUESTIONS,
  ...SUMMER_QUESTIONS,
  ...HALLOWEEN_QUESTIONS,
  ...CLASSIC_QUESTIONS,
  ...INVASION_DEFAULT_GAME_QUESTIONS,
];

function questionFingerprint(q: Question): string {
  const title = legacySlashesToMarks(q.title || '').trim().toLowerCase();
  let key = '';
  if (q.type === 'multiple_choice') {
    key = `${[...q.options].map(o => o.trim().toLowerCase()).sort().join('|')}=${(q.options[q.correctIndex] || '').trim().toLowerCase()}`;
  } else if (q.type === 'true_false') {
    key = String(q.isTrue);
  } else if (q.type === 'open_trivia') {
    key = (q.answer || '').trim().toLowerCase();
  } else if (q.type === 'unscramble') {
    key = (q.targetWord || '').trim().toLowerCase();
  } else {
    key = (q.description || '').trim().toLowerCase();
  }
  return `${q.type}::${title}::${key}`;
}

let defaultFingerprints: Set<string> | null = null;

/**
 * Older builds padded short decks with built-in curriculum questions, and saving
 * wrote that padding into the user's library deck. Returns how many questions at
 * the end of the deck exactly match built-in questions (0 if the whole deck does,
 * since then it is a deliberately loaded starter deck).
 */
export function countTrailingDefaultFiller(questions: Question[]): number {
  if (!defaultFingerprints) {
    defaultFingerprints = new Set(ALL_DEFAULT_QUESTIONS.map(questionFingerprint));
  }
  let count = 0;
  for (let i = questions.length - 1; i >= 0; i--) {
    if (!defaultFingerprints.has(questionFingerprint(questions[i]))) break;
    count += 1;
  }
  return count === questions.length ? 0 : count;
}

/** Full length of the deck a game would play: the saved working deck, else the built-in curriculum. */
export function getDeckLength(theme: GameTheme): number {
  try {
    const cached = localStorage.getItem(`mp_custom_blocks_v5_${theme}`);
    if (cached) {
      const parsed = JSON.parse(cached);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed.length;
    }
  } catch {}
  return defaultSourceFor(theme).length;
}

function defaultSourceFor(theme: GameTheme): Question[] {
  return theme === 'alien_invasion'
    ? INVASION_DEFAULT_GAME_QUESTIONS
    : theme === 'halloween'
    ? HALLOWEEN_QUESTIONS
    : theme === 'summer'
    ? SUMMER_QUESTIONS
    : theme === 'classic'
    ? CLASSIC_QUESTIONS
    : DEFAULT_QUESTIONS;
}

const PREPARED_SHUFFLES_PREFIX = 'mp_prepared_shuffles_v1_';
const MAX_PREPARED_SHUFFLES = 10;

export interface PreparedShufflePlan {
  signature: string;
  order: number[]; // permutation of 0..N-1: newPos -> oldIdx
  optionOrders: Record<number, number[]>; // keyed by oldIdx for multiple_choice questions
}

/** Whether Auto-Shuffle is enabled for a theme (Invade the USA defaults to pinned-to-states; others default to true). */
export function isAutoShuffleEnabled(theme: GameTheme): boolean {
  try {
    const savedPref = localStorage.getItem(`mp_shuffle_blocks_${theme}`);
    if (savedPref !== null) return savedPref === 'true';
  } catch {}
  return theme !== 'alien_invasion';
}

function exactQuestionSignature(q: Question): string {
  const title = legacySlashesToMarks(q.title || '');
  if (q.type === 'multiple_choice') {
    return JSON.stringify([
      q.type,
      title,
      (q.options ?? []).map(opt => String(opt ?? '')),
      typeof q.correctIndex === 'number' ? q.correctIndex : 0,
      q.explanation ?? '',
    ]);
  }
  if (q.type === 'true_false') {
    return JSON.stringify([q.type, title, Boolean(q.isTrue), q.explanation ?? '']);
  }
  if (q.type === 'open_trivia') {
    return JSON.stringify([q.type, title, q.answer ?? '', q.hint ?? '']);
  }
  if (q.type === 'unscramble') {
    return JSON.stringify([q.type, title, q.targetWord ?? '', q.hint ?? '']);
  }
  return JSON.stringify([q.type, title, q.description ?? '']);
}

/** Order-sensitive 64-bit FNV-1a signature + length (~20 bytes). */
export function deckExactSignature(questions: Question[]): string {
  let hash = 0xcbf29ce484222325n;
  const prime = 0x100000001b3n;
  const mask = 0xffffffffffffffffn;
  const feed = (str: string) => {
    for (let i = 0; i < str.length; i++) {
      hash ^= BigInt(str.charCodeAt(i));
      hash = (hash * prime) & mask;
    }
    hash ^= 0xffn;
    hash = (hash * prime) & mask;
  };
  for (const q of questions) {
    feed(exactQuestionSignature(q));
  }
  return `${questions.length}:${hash.toString(16).padStart(16, '0')}`;
}

function shuffleIndices(length: number): number[] {
  const indices = Array.from({ length }, (_, i) => i);
  for (let i = indices.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [indices[i], indices[j]] = [indices[j], indices[i]];
  }
  return indices;
}

function isValidPermutation(arr: unknown, expectedLength: number): arr is number[] {
  if (!Array.isArray(arr) || arr.length !== expectedLength) return false;
  const seen = new Set<number>();
  for (const val of arr) {
    if (typeof val !== 'number' || !Number.isInteger(val) || val < 0 || val >= expectedLength) {
      return false;
    }
    if (seen.has(val)) return false;
    seen.add(val);
  }
  return true;
}

function isValidShufflePlan(questions: Question[], plan: unknown): plan is PreparedShufflePlan {
  if (!plan || typeof plan !== 'object') return false;
  const candidate = plan as Partial<PreparedShufflePlan>;
  if (candidate.signature !== deckExactSignature(questions)) return false;
  if (!isValidPermutation(candidate.order, questions.length)) return false;
  if (!candidate.optionOrders || typeof candidate.optionOrders !== 'object') return false;
  for (let i = 0; i < questions.length; i++) {
    const q = questions[i];
    if (q.type === 'multiple_choice') {
      const optCount = Array.isArray(q.options) ? q.options.length : 0;
      if (optCount > 0 && !isValidPermutation(candidate.optionOrders[i], optCount)) {
        return false;
      }
    }
  }
  return true;
}

/** Generate a deterministic permutation plan for questions and MC options. */
export function createShufflePlan(questions: Question[]): PreparedShufflePlan {
  const order = shuffleIndices(questions.length);
  const optionOrders: Record<number, number[]> = {};
  for (let i = 0; i < questions.length; i++) {
    const q = questions[i];
    if (q.type === 'multiple_choice' && Array.isArray(q.options) && q.options.length > 0) {
      optionOrders[i] = shuffleIndices(q.options.length);
    }
  }
  return {
    signature: deckExactSignature(questions),
    order,
    optionOrders,
  };
}

/** Apply a PreparedShufflePlan to a question array and re-index id/blockNumber to 1..N. */
export function applyShufflePlanToQuestions(
  questions: Question[],
  plan: PreparedShufflePlan
): GameQuestion[] {
  const effectivePlan = isValidShufflePlan(questions, plan) ? plan : createShufflePlan(questions);
  return effectivePlan.order.map((oldIdx, newIdx) => {
    const rawQ = questions[oldIdx];
    let question: GameQuestion;

    if (rawQ.type === 'multiple_choice') {
      const opts = Array.isArray(rawQ.options) ? rawQ.options : [];
      const optOrder = effectivePlan.optionOrders[oldIdx];
      const hasValidOptOrder = isValidPermutation(optOrder, opts.length);
      const shuffledOptions = hasValidOptOrder ? optOrder.map(k => opts[k]) : [...opts];
      const rawCorrectIdx = typeof rawQ.correctIndex === 'number' ? rawQ.correctIndex : 0;
      const mappedCorrectIdx = hasValidOptOrder ? optOrder.indexOf(rawCorrectIdx) : rawCorrectIdx;
      question = {
        ...rawQ,
        id: newIdx + 1,
        blockNumber: newIdx + 1,
        options: shuffledOptions,
        correctIndex: mappedCorrectIdx >= 0 ? mappedCorrectIdx : 0,
      };
    } else {
      question = {
        ...rawQ,
        id: newIdx + 1,
        blockNumber: newIdx + 1,
      };
    }

    if (question.type !== 'mystery_card') {
      question.rewardCoins = Math.max(1, Number(question.rewardCoins) || 1);
    }

    return question;
  });
}

function readStoredShufflePlans(theme: GameTheme): PreparedShufflePlan[] {
  try {
    const raw = localStorage.getItem(`${PREPARED_SHUFFLES_PREFIX}${theme}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function savePreparedShufflePlan(theme: GameTheme, plan: PreparedShufflePlan): void {
  try {
    const existing = readStoredShufflePlans(theme);
    const next = [plan, ...existing.filter(p => p?.signature !== plan.signature)].slice(0, MAX_PREPARED_SHUFFLES);
    localStorage.setItem(`${PREPARED_SHUFFLES_PREFIX}${theme}`, JSON.stringify(next));
  } catch {}
}

export function loadPreparedShufflePlan(theme: GameTheme, questions: Question[]): PreparedShufflePlan | null {
  try {
    const sig = deckExactSignature(questions);
    const existing = readStoredShufflePlans(theme);
    const found = existing.find(p => p?.signature === sig);
    if (found && isValidShufflePlan(questions, found)) {
      return found;
    }
  } catch {}
  return null;
}

export function clearPreparedShufflePlan(theme: GameTheme, questions?: Question[]): void {
  try {
    const key = `${PREPARED_SHUFFLES_PREFIX}${theme}`;
    if (!questions) {
      localStorage.removeItem(key);
      return;
    }
    const sig = deckExactSignature(questions);
    const remaining = readStoredShufflePlans(theme).filter(p => p?.signature !== sig);
    if (remaining.length === 0) {
      localStorage.removeItem(key);
    } else {
      localStorage.setItem(key, JSON.stringify(remaining));
    }
  } catch {}
}

/** Reads the saved working deck for a theme from localStorage, falling back to built-in curriculum. */
export function getSavedWorkingDeck(theme: GameTheme): Question[] {
  try {
    const cached =
      localStorage.getItem(`mp_custom_blocks_v5_${theme}`) ||
      localStorage.getItem(`mp_custom_blocks_v4_${theme}`) ||
      localStorage.getItem(`mp_custom_blocks_v3_${theme}`);
    if (cached) {
      const parsed = JSON.parse(cached);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed.map((q: Question) => ({ ...q }));
      }
    }
  } catch (e) {
    console.warn('Could not read cached questions from localStorage', e);
  }
  return defaultSourceFor(theme).map(q => ({ ...q }));
}

/**
 * Builds board blocks for a theme.
 * A deck (passed in, the saved working deck, or else the built-in curriculum) plays in
 * full; it is only resized when targetCount is given, and grows with blank questions.
 * If shouldShuffle is true (game start), question locations and multiple choice answers
 * are shuffled when the Studio's order setting is Auto-Shuffle (reusing any matching
 * prepared shuffle plan from PDF export). Passing 'force' always shuffles freshly.
 */
export function createGameBlocks(
  theme: GameTheme,
  customQuestions?: Question[],
  shouldShuffle: boolean | 'force' = false,
  targetCount?: number
): BlockState[] {
  let rawDeck: Question[] = [];

  const forceShuffle = shouldShuffle === 'force';
  const isShuffleEnabled = forceShuffle
    ? true
    : shouldShuffle
    ? isAutoShuffleEnabled(theme)
    : false;

  if (customQuestions && Array.isArray(customQuestions) && customQuestions.length > 0) {
    rawDeck = customQuestions.map(q => ({ ...q }));
  } else {
    rawDeck = getSavedWorkingDeck(theme);
  }

  const effectiveCount = targetCount ?? rawDeck.length;

  if (rawDeck.length > effectiveCount) {
    rawDeck = rawDeck.slice(0, effectiveCount);
  } else if (targetCount !== undefined && rawDeck.length < targetCount) {
    const startLength = rawDeck.length;
    rawDeck = [
      ...rawDeck,
      ...Array.from({ length: targetCount - startLength }, (_, i) => makeBlankQuestion(startLength + i)),
    ];
  }

  let finalQuestions: GameQuestion[];
  if (isShuffleEnabled) {
    const plan = (!forceShuffle && loadPreparedShufflePlan(theme, rawDeck)) || createShufflePlan(rawDeck);
    finalQuestions = applyShufflePlanToQuestions(rawDeck, plan);
  } else {
    finalQuestions = rawDeck.map((rawQ, i) => {
      const question: GameQuestion = {
        ...rawQ,
        id: i + 1,
        blockNumber: i + 1,
      };
      if (question.type !== 'mystery_card') {
        question.rewardCoins = Math.max(1, Number(question.rewardCoins) || 1);
      }
      return question;
    });
  }

  return finalQuestions.map((question, i) => ({
    id: i + 1,
    isOpened: false,
    isIncorrectCleared: false,
    question,
  }));
}
