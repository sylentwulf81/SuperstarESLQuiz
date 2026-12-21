import { beforeEach, describe, expect, it } from 'vitest';
import type { Question } from '@/shared/types';
import { US_STATES } from '@/shared/usStates';
import { US_STATE_PATHS } from '@/games/alien-invasion/data/usStatePaths';
import { INVASION_QUESTIONS } from '@/games/alien-invasion/data/invasionQuestions';
import { isAutoShuffleEnabled } from '@/games/mario-party-quiz/createBlocks';
import {
  adaptQuestionsToBlocks,
  adaptQuestionsToUsStates,
  makeBlankStateQuestions,
} from './deckFormat';

beforeEach(() => {
  localStorage.clear();
});

describe('US_STATES catalog & deckFormat helpers', () => {
  it('matches US_STATE_PATHS and INVASION_QUESTIONS in exact AK–WY order (50 states)', () => {
    expect(US_STATES).toHaveLength(50);
    expect(US_STATES.map(s => s.id)).toEqual(US_STATE_PATHS.map(s => s.id));
    expect(US_STATES.map(s => s.name)).toEqual(US_STATE_PATHS.map(s => s.name));
    expect(US_STATES.map(s => s.id)).toEqual(INVASION_QUESTIONS.map(q => q.stateId));
  });

  it('makeBlankStateQuestions creates 50 blank non-mystery questions tagged with stateId', () => {
    const qs = makeBlankStateQuestions('multiple_choice');
    expect(qs).toHaveLength(50);
    expect(qs.every(q => q.type === 'multiple_choice')).toBe(true);
    expect(qs.map(q => q.stateId)).toEqual(US_STATES.map(s => s.id));
  });

  it('adaptQuestionsToUsStates strips mystery_card, tags AK–WY, pads short decks, and truncates long decks', () => {
    const shortDeck: Question[] = [
      {
        id: 1,
        blockNumber: 1,
        type: 'mystery_card',
        title: 'Surprise!',
        description: 'Wheel',
        category: 'mystery',
        rewardCoins: 0,
      },
      {
        id: 2,
        blockNumber: 2,
        type: 'open_trivia',
        title: 'First playable',
        answer: 'One',
        category: 'grammar',
        rewardCoins: 1,
      },
    ];

    const adaptedShort = adaptQuestionsToUsStates(shortDeck);
    expect(adaptedShort).toHaveLength(50);
    expect(adaptedShort.some(q => q.type === 'mystery_card')).toBe(false);
    expect(adaptedShort[0].stateId).toBe('AK');
    expect(adaptedShort[0].title).toBe('First playable');
    expect(adaptedShort[1].stateId).toBe('AL');
    expect(adaptedShort[1].title).toBe('');
    expect(adaptedShort[49].stateId).toBe('WY');

    const longDeck: Question[] = Array.from({ length: 60 }, (_, i) => ({
      id: i + 1,
      blockNumber: i + 1,
      type: 'open_trivia',
      title: `Prompt ${i + 1}`,
      answer: `Ans ${i + 1}`,
      category: 'grammar',
      rewardCoins: 1,
    }));
    const adaptedLong = adaptQuestionsToUsStates(longDeck);
    expect(adaptedLong).toHaveLength(50);
    expect(adaptedLong[49].stateId).toBe('WY');
    expect(adaptedLong[49].title).toBe('Prompt 50');
  });

  it('adaptQuestionsToBlocks strips stateId and trims trailing blanks to at least 10 blocks', () => {
    const stateDeck = makeBlankStateQuestions('open_trivia');
    stateDeck[0] = { ...stateDeck[0], title: 'Q1' };
    stateDeck[11] = { ...stateDeck[11], title: 'Q12' };

    const adapted = adaptQuestionsToBlocks(stateDeck);
    expect(adapted).toHaveLength(12);
    expect(adapted.every(q => q.stateId === undefined)).toBe(true);
    expect(adapted[0].title).toBe('Q1');
    expect(adapted[11].title).toBe('Q12');

    // Minimum 10 blocks when last populated index < 9
    const tiny = makeBlankStateQuestions('open_trivia');
    tiny[0] = { ...tiny[0], title: 'Only one' };
    expect(adaptQuestionsToBlocks(tiny)).toHaveLength(10);
  });

  it('defaults isAutoShuffleEnabled to false for alien_invasion and true for classic', () => {
    expect(isAutoShuffleEnabled('alien_invasion')).toBe(false);
    expect(isAutoShuffleEnabled('classic')).toBe(true);
    localStorage.setItem('mp_shuffle_blocks_alien_invasion', 'true');
    expect(isAutoShuffleEnabled('alien_invasion')).toBe(true);
  });
});
