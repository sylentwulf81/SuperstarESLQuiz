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
