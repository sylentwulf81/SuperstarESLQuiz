import {
  DeckFormat,
  GameQuestion,
  GameTheme,
  Question,
  QuestionType,
  UNIFIED_MARIO_DECK_THEME,
} from '@/shared/types';
import { US_STATES } from '@/shared/usStates';
import { makeBlankQuestion } from '@/games/mario-party-quiz/createBlocks';

export function getDeckFormat(deck?: { format?: DeckFormat } | null): DeckFormat {
  return deck?.format === 'us_states' ? 'us_states' : 'blocks';
}

export function getFormatForTheme(theme: GameTheme): DeckFormat {
  return theme === 'alien_invasion' ? 'us_states' : 'blocks';
}

export function getThemeForFormat(format: DeckFormat): GameTheme {
  return format === 'us_states' ? 'alien_invasion' : UNIFIED_MARIO_DECK_THEME;
}

export function makeBlankStateQuestions(
  defaultType: Exclude<QuestionType, 'mystery_card'> = 'open_trivia'
): GameQuestion[] {
  return US_STATES.map((state, i) => ({
    ...makeBlankQuestion(i, defaultType),
    stateId: state.id,
  }));
}

export function adaptQuestionsToUsStates(questions: Question[]): GameQuestion[] {
  const playable = questions.filter(q => q.type !== 'mystery_card');
  return US_STATES.map((state, i) => {
    const source = playable[i];
    if (source) {
      return {
        ...source,
        id: i + 1,
        blockNumber: i + 1,
        stateId: state.id,
      };
    }
    return {
      ...makeBlankQuestion(i, 'open_trivia'),
      stateId: state.id,
    };
  });
}

export function adaptQuestionsToBlocks(questions: Question[]): GameQuestion[] {
  const stripped = questions.map(q => {
    const copy = { ...q };
    delete copy.stateId;
    return copy;
  });

  let lastPopulated = -1;
  for (let i = stripped.length - 1; i >= 0; i--) {
    const q = stripped[i];
    const isPopulated =
      q.type === 'mystery_card' ||
      Boolean(q.title && q.title.trim().length > 0 && q.title !== 'Blank Question');
    if (isPopulated) {
      lastPopulated = i;
      break;
    }
  }

  const targetLength =
    lastPopulated >= 0
      ? Math.min(60, Math.max(10, lastPopulated + 1))
      : Math.min(60, Math.max(10, stripped.length || 20));

  return Array.from({ length: targetLength }, (_, i) => {
    const source = stripped[i];
    if (source) {
      return {
        ...source,
        id: i + 1,
        blockNumber: i + 1,
      };
    }
    return makeBlankQuestion(i, 'open_trivia');
  });
}

export type ParsedImportedDeck =
  | {
      ok: true;
      name: string;
      lessonGoal: string;
      description?: string;
      folder?: string;
      format: DeckFormat;
      questions: GameQuestion[];
    }
  | {
      ok: false;
      error: string;
    };

const VALID_STATE_IDS = new Set<string>(US_STATES.map(s => s.id));

/**
 * Parses a Superstar ESL JSON backup file (from a Google Drive `SuperstarESL/*.json`
 * library backup, an exported Studio `.json` backup, or an `Active Boards/active_*.json` file).
 */
export function parseImportedDeckJson(
  rawContent: string,
  fallbackFileName: string,
  fallbackFormat: DeckFormat
): ParsedImportedDeck {
  let parsed: Record<string, unknown>;
  try {
    const value = JSON.parse(rawContent);
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      return { ok: false, error: 'That file is not a valid question set JSON backup.' };
    }
    parsed = value as Record<string, unknown>;
  } catch {
    return { ok: false, error: 'Could not parse that JSON file.' };
  }

  if (!Array.isArray(parsed.questions) || parsed.questions.length === 0) {
    return { ok: false, error: 'That JSON file does not contain any questions.' };
  }

  const rawQuestions = parsed.questions.filter(
    (q): q is Question => Boolean(q && typeof q === 'object' && typeof (q as { type?: unknown }).type === 'string')
  );
  if (rawQuestions.length === 0) {
    return { ok: false, error: 'That JSON file does not contain valid Superstar ESL questions.' };
  }

  const hasStateIds =
    rawQuestions.length === 50 &&
    rawQuestions.some(q => typeof q.stateId === 'string' && VALID_STATE_IDS.has(q.stateId));

  let format: DeckFormat;
  if (parsed.format === 'us_states' || parsed.theme === 'alien_invasion' || hasStateIds) {
    format = 'us_states';
  } else if (parsed.format === 'blocks' || (typeof parsed.theme === 'string' && parsed.theme.length > 0)) {
    format = 'blocks';
  } else {
    format = fallbackFormat;
  }

  const questions: GameQuestion[] =
    format === 'us_states'
      ? adaptQuestionsToUsStates(rawQuestions)
      : (rawQuestions.map((q, idx) => ({
          ...q,
          id: idx + 1,
          blockNumber: idx + 1,
        })) as GameQuestion[]);

  const cleanFallbackName = fallbackFileName
    .replace(/\.json$/i, '')
    .replace(/^active_/i, '')
    .trim();
  const rawName =
    (typeof parsed.name === 'string' && parsed.name.trim()) ||
    (typeof parsed.activeBankName === 'string' && parsed.activeBankName.trim()) ||
    cleanFallbackName ||
    'Imported Question Set';
  const name = rawName.slice(0, 40);

  const lessonGoal = typeof parsed.lessonGoal === 'string' ? parsed.lessonGoal.trim() : '';
  const description =
    typeof parsed.description === 'string' && parsed.description.trim()
      ? parsed.description.trim().slice(0, 120)
      : undefined;
  const folder =
    typeof parsed.folder === 'string' && parsed.folder.trim()
      ? parsed.folder.trim().slice(0, 40)
      : undefined;

  return {
    ok: true,
    name,
    lessonGoal,
    ...(description ? { description } : {}),
    ...(folder ? { folder } : {}),
    format,
    questions,
  };
}
