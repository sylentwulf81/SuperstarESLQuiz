import { beforeEach, describe, expect, it } from 'vitest';
import { MultipleChoiceQuestion, Question } from '@/shared/types';
import { CLASSIC_QUESTIONS } from '@/games/mario-blast-classic/data/classicQuestions';
import {
  applyShufflePlanToQuestions,
  clearPreparedShufflePlan,
  countTrailingDefaultFiller,
  createGameBlocks,
  createShufflePlan,
  deckExactSignature,
  getDeckLength,
  loadPreparedShufflePlan,
  makeBlankQuestion,
  savePreparedShufflePlan,
} from './createBlocks';

const custom = (count: number, prefix = 'Q'): Question[] =>
  Array.from({ length: count }, (_, i) => ({
    id: i + 1,
    blockNumber: i + 1,
    type: 'open_trivia',
    title: `${prefix} ${i + 1}`,
    answer: `A ${i + 1}`,
    category: 'grammar',
    rewardCoins: 1,
  }));

beforeEach(() => {
  localStorage.clear();
});

describe('createGameBlocks', () => {
  it('keeps a custom deck at its own length, ignoring the saved block count', () => {
    localStorage.setItem('mp_block_count_classic', '40');
    expect(createGameBlocks('classic', custom(20))).toHaveLength(20);
    localStorage.setItem('mp_block_count_classic', '10');
    expect(createGameBlocks('classic', custom(20))).toHaveLength(20);
  });

  it('never pads a short deck with built-in questions', () => {
    const blocks = createGameBlocks('classic', custom(15));
    const builtInTitles = new Set(CLASSIC_QUESTIONS.map(q => q.title));
    expect(blocks.some(b => builtInTitles.has(b.question.title))).toBe(false);
  });

  it('grows with blank questions only when a target size is given', () => {
    const blocks = createGameBlocks('classic', custom(10), false, 12);
    expect(blocks).toHaveLength(12);
    expect(blocks[10].question.title).toBe('');
    expect(blocks[11].question.title).toBe('');
  });

  it('plays the whole deck at game start, even with a deck size saved by an older build', () => {
    localStorage.setItem('mp_custom_blocks_v5_classic', JSON.stringify(custom(30)));
    localStorage.setItem('mp_block_count_classic', '20');
    localStorage.setItem('mp_shuffle_blocks_classic', 'false');
    expect(createGameBlocks('classic', undefined, true)).toHaveLength(30);
  });

  it('uses the full built-in curriculum when there is no custom deck', () => {
    localStorage.setItem('mp_block_count_classic', '25');
    expect(createGameBlocks('classic')).toHaveLength(CLASSIC_QUESTIONS.length);
  });

  it('keeps question order when shuffle is off', () => {
    localStorage.setItem('mp_custom_blocks_v5_classic', JSON.stringify(custom(12)));
    localStorage.setItem('mp_shuffle_blocks_classic', 'false');
    const titles = createGameBlocks('classic', undefined, true).map(b => b.question.title);
    expect(titles).toEqual(custom(12).map(q => q.title));
  });

  it('keeps multiple choice option order when shuffle is off', () => {
    const mcDeck: MultipleChoiceQuestion[] = Array.from({ length: 10 }, (_, i) => ({
      id: i + 1,
      blockNumber: i + 1,
      type: 'multiple_choice',
      title: `MC ${i + 1}`,
      options: ['Alpha', 'Beta', 'Gamma', 'Delta'],
      correctIndex: 2,
      category: 'grammar',
      rewardCoins: 1,
    }));
    localStorage.setItem('mp_shuffle_blocks_summer', 'false');
    const blocks = createGameBlocks('summer', mcDeck, true);
    blocks.forEach(b => {
      const q = b.question as MultipleChoiceQuestion;
      expect(q.options).toEqual(['Alpha', 'Beta', 'Gamma', 'Delta']);
      expect(q.correctIndex).toBe(2);
    });
  });

  it('reuses a saved prepared shuffle plan for matching decks and reproduces exact question & option order', () => {
    const deck: Question[] = [
      ...custom(8, 'Open'),
      {
        id: 9,
        blockNumber: 9,
        type: 'multiple_choice',
        title: 'MC Duplicate Options',
        options: ['Same', 'Unique', 'Same', 'Other'],
        correctIndex: 2,
        category: 'grammar',
        rewardCoins: 1,
      },
      {
        id: 10,
        blockNumber: 10,
        type: 'true_false',
        title: 'TF 10',
        isTrue: false,
        category: 'true_false',
        rewardCoins: 1,
      },
    ];
    localStorage.setItem('mp_custom_blocks_v5_summer', JSON.stringify(deck));
    localStorage.setItem('mp_shuffle_blocks_summer', 'true');

    const plan = {
      signature: deckExactSignature(deck),
      order: [9, 8, 7, 6, 5, 4, 3, 2, 1, 0],
      optionOrders: { 8: [3, 2, 1, 0] },
    };
    savePreparedShufflePlan('summer', plan);

    const blocks = createGameBlocks('summer', undefined, true);
    expect(blocks.map(b => b.question.title)).toEqual([
      'TF 10',
      'MC Duplicate Options',
      'Open 8',
      'Open 7',
      'Open 6',
      'Open 5',
      'Open 4',
      'Open 3',
      'Open 2',
      'Open 1',
    ]);
    expect(blocks.map(b => b.id)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(blocks.map(b => b.question.blockNumber)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);

    const mc = blocks[1].question as MultipleChoiceQuestion;
    expect(mc.options).toEqual(['Other', 'Same', 'Unique', 'Same']);
    // Original correctIndex 2 is now at index 1 in [3, 2, 1, 0], distinct from index 3 even with duplicate 'Same'
    expect(mc.correctIndex).toBe(1);
  });

  it('ignores saved prepared shuffle plans when shuffle is off (sequential mode)', () => {
    const deck = custom(10, 'Seq');
    localStorage.setItem('mp_custom_blocks_v5_classic', JSON.stringify(deck));
    localStorage.setItem('mp_shuffle_blocks_classic', 'false');

    const plan = createShufflePlan(deck);
    plan.order = [9, 8, 7, 6, 5, 4, 3, 2, 1, 0];
    savePreparedShufflePlan('classic', plan);

    const titles = createGameBlocks('classic', undefined, true).map(b => b.question.title);
    expect(titles).toEqual(deck.map(q => q.title));
  });

  it('shuffles freshly when force is passed even in sequential mode and ignores prepared plans', () => {
    const deck = custom(12, 'Force');
    localStorage.setItem('mp_shuffle_blocks_classic', 'false');

    const plan = {
      signature: deckExactSignature(deck),
      order: [11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1, 0],
      optionOrders: {},
    };
    savePreparedShufflePlan('classic', plan);

    // Run multiple times to ensure force-shuffle produces a permutation and is not stuck on sequential
    let sawNonSequential = false;
    for (let attempt = 0; attempt < 10; attempt++) {
      const titles = createGameBlocks('classic', deck, 'force').map(b => b.question.title);
      expect(new Set(titles)).toEqual(new Set(deck.map(q => q.title)));
      if (titles.some((t, i) => t !== deck[i].title)) {
        sawNonSequential = true;
      }
    }
    expect(sawNonSequential).toBe(true);
  });
});

describe('prepared shuffle plans', () => {
  it('re-indexes id and blockNumber and preserves MC correctIndex with duplicate options', () => {
    const deck: Question[] = [
      {
        id: 101,
        blockNumber: 101,
        type: 'multiple_choice',
        title: 'Dupes',
        options: ['', 'Answer', '', 'Other'],
        correctIndex: 1,
        category: 'grammar',
        rewardCoins: 1,
      },
      {
        id: 102,
        blockNumber: 102,
        type: 'multiple_choice',
        title: 'Dupes 2',
        options: ['Same', 'Same', 'Target', 'Fourth'],
        correctIndex: 0,
        category: 'grammar',
        rewardCoins: 1,
      },
    ];
    const plan = {
      signature: deckExactSignature(deck),
      order: [1, 0],
      optionOrders: {
        0: [3, 2, 1, 0],
        1: [2, 3, 0, 1],
      },
    };
    const applied = applyShufflePlanToQuestions(deck, plan);
    expect(applied.map(q => [q.id, q.blockNumber, q.title])).toEqual([
      [1, 1, 'Dupes 2'],
      [2, 2, 'Dupes'],
    ]);
    const mc0 = applied[0] as MultipleChoiceQuestion;
    expect(mc0.options).toEqual(['Target', 'Fourth', 'Same', 'Same']);
    expect(mc0.correctIndex).toBe(2);

    const mc1 = applied[1] as MultipleChoiceQuestion;
    expect(mc1.options).toEqual(['Other', '', 'Answer', '']);
    expect(mc1.correctIndex).toBe(2);
  });

  it('invalidates saved plans when a question is edited or reordered', () => {
    const deck = custom(5, 'Orig');
    const plan = createShufflePlan(deck);
    savePreparedShufflePlan('winter' as never, plan);

    expect(loadPreparedShufflePlan('winter' as never, deck)).toEqual(plan);

    const edited = deck.map((q, i) => (i === 2 ? { ...q, title: 'Edited Question' } : q));
    expect(loadPreparedShufflePlan('winter' as never, edited)).toBeNull();

    const reordered = [...deck].reverse();
    expect(loadPreparedShufflePlan('winter' as never, reordered)).toBeNull();
  });

  it('stores multiple prepared plans for different decks without overwriting each other', () => {
    const deckA = custom(5, 'DeckA');
    const deckB = custom(5, 'DeckB');
    const planA = createShufflePlan(deckA);
    const planB = createShufflePlan(deckB);

    savePreparedShufflePlan('christmas', planA);
    savePreparedShufflePlan('christmas', planB);

    expect(loadPreparedShufflePlan('christmas', deckA)).toEqual(planA);
    expect(loadPreparedShufflePlan('christmas', deckB)).toEqual(planB);

    clearPreparedShufflePlan('christmas', deckA);
    expect(loadPreparedShufflePlan('christmas', deckA)).toBeNull();
    expect(loadPreparedShufflePlan('christmas', deckB)).toEqual(planB);
  });
});

describe('getDeckLength', () => {
  it('reports the saved working deck, else the built-in curriculum', () => {
    expect(getDeckLength('classic')).toBe(CLASSIC_QUESTIONS.length);
    localStorage.setItem('mp_custom_blocks_v5_classic', JSON.stringify(custom(17)));
    expect(getDeckLength('classic')).toBe(17);
  });
});

describe('countTrailingDefaultFiller', () => {
  it('finds built-in questions padded onto the end of a deck', () => {
    const padded = [...custom(20), ...CLASSIC_QUESTIONS.slice(20, 40)];
    expect(countTrailingDefaultFiller(padded)).toBe(20);
  });

  it('ignores decks with no filler', () => {
    expect(countTrailingDefaultFiller(custom(15))).toBe(0);
  });

  it('does not flag a deck that is entirely a starter deck', () => {
    expect(countTrailingDefaultFiller(CLASSIC_QUESTIONS.slice(0, 30))).toBe(0);
  });

  it('only counts the trailing run, not built-in questions in the middle', () => {
    const mixed = [...custom(5), ...CLASSIC_QUESTIONS.slice(0, 3), ...custom(5, 'Late')];
    expect(countTrailingDefaultFiller(mixed)).toBe(0);
  });
});

describe('makeBlankQuestion', () => {
  it('creates an empty question of the requested type', () => {
    const mc = makeBlankQuestion(4, 'multiple_choice');
    expect(mc).toMatchObject({ id: 5, blockNumber: 5, type: 'multiple_choice', title: '' });
    expect(makeBlankQuestion(0).type).toBe('open_trivia');
  });
});
