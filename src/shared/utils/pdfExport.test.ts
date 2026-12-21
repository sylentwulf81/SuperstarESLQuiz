import { describe, expect, it } from 'vitest';
import { Question } from '@/shared/types';
import { applyShufflePlanToQuestions, deckExactSignature } from '@/games/mario-party-quiz/createBlocks';
import { generateCardPagesPdf, generateCheatSheetPdf, prepareQuestionsForExport } from './pdfExport';

const makeQuestions = (): Question[] => [
  {
    id: 1,
    blockNumber: 1,
    type: 'open_trivia',
    title: 'First prompt',
    answer: 'Alpha answer',
    category: 'grammar',
    rewardCoins: 1,
  },
  {
    id: 2,
    blockNumber: 2,
    type: 'multiple_choice',
    title: 'Second prompt',
    options: ['Wrong 1', 'Right choice', 'Wrong 2', 'Wrong 3'],
    correctIndex: 1,
    category: 'vocabulary',
    rewardCoins: 1,
  },
  {
    id: 3,
    blockNumber: 3,
    type: 'open_trivia',
    title: '',
    answer: '',
    category: 'grammar',
    rewardCoins: 1,
  },
  {
    id: 4,
    blockNumber: 4,
    type: 'true_false',
    title: 'Fourth prompt',
    isTrue: true,
    category: 'true_false',
    rewardCoins: 1,
  },
];

function decodePdfPageStream(lines: string[] | undefined): string {
  return (lines ?? []).join('\n').replace(/\\([()\\])/g, '$1');
}

describe('prepareQuestionsForExport', () => {
  it('assigns ascending 1..N block numbers even when input questions carry stale blockNumber/id', () => {
    const staleShuffled: Question[] = [
      { ...makeQuestions()[3], id: 40, blockNumber: 4 },
      { ...makeQuestions()[0], id: 10, blockNumber: 1 },
      { ...makeQuestions()[1], id: 20, blockNumber: 2 },
    ];

    const prepared = prepareQuestionsForExport(staleShuffled, 'all');
    expect(prepared.map(item => item.blockNumber)).toEqual([1, 2, 3]);
    expect(prepared.map(item => item.question.title)).toEqual([
      'Fourth prompt',
      'First prompt',
      'Second prompt',
    ]);
  });

  it('preserves actual 1-based board block numbers when filtering populated_only', () => {
    const prepared = prepareQuestionsForExport(makeQuestions(), 'populated_only');
    expect(prepared.map(item => item.blockNumber)).toEqual([1, 2, 4]);
    expect(prepared.map(item => item.question.title)).toEqual([
      'First prompt',
      'Second prompt',
      'Fourth prompt',
    ]);
  });

  it('falls back to all questions when populated_only finds zero populated prompts', () => {
    const blanks: Question[] = [
      { id: 9, blockNumber: 9, type: 'open_trivia', title: '', answer: '', category: 'grammar', rewardCoins: 1 },
      { id: 10, blockNumber: 10, type: 'open_trivia', title: 'Blank Question', answer: '', category: 'grammar', rewardCoins: 1 },
    ];
    const prepared = prepareQuestionsForExport(blanks, 'populated_only');
    expect(prepared.map(item => item.blockNumber)).toEqual([1, 2]);
  });
});

describe('PDF generators with shuffled questions', () => {
  it('renders cheat sheet block numbers, prompts, and MC answers in exact shuffled order', () => {
    const raw = makeQuestions().filter(q => q.title.trim().length > 0);
    const plan = {
      signature: deckExactSignature(raw),
      order: [2, 1, 0],
      optionOrders: { 1: [3, 2, 1, 0] },
    };
    const shuffled = applyShufflePlanToQuestions(raw, plan);

    const { doc } = generateCheatSheetPdf({
      questions: shuffled,
      deckName: 'Test Deck',
      includeOptionsList: true,
    });

    const pages = (doc.internal as unknown as { pages: (string[] | undefined)[] }).pages;
    const stream = pages.slice(1).map(decodePdfPageStream).join('\n');

    const idx1 = stream.indexOf('(#1)');
    const idx2 = stream.indexOf('(#2)');
    const idx3 = stream.indexOf('(#3)');
    expect(idx1).toBeGreaterThan(-1);
    expect(idx2).toBeGreaterThan(idx1);
    expect(idx3).toBeGreaterThan(idx2);

    const promptIdx1 = stream.indexOf('(Fourth prompt)');
    const promptIdx2 = stream.indexOf('(Second prompt)');
    const promptIdx3 = stream.indexOf('(First prompt)');
    expect(promptIdx1).toBeGreaterThan(idx1);
    expect(promptIdx1).toBeLessThan(idx2);
    expect(promptIdx2).toBeGreaterThan(idx2);
    expect(promptIdx2).toBeLessThan(idx3);
    expect(promptIdx3).toBeGreaterThan(idx3);

    // In optionOrders [3, 2, 1, 0], original correctIndex 1 ('Right choice') moved to index 2 => 'C) Right choice'
    const ansIdx2 = stream.indexOf('(ANSWER: C) Right choice)');
    expect(ansIdx2).toBeGreaterThan(promptIdx2);
    expect(ansIdx2).toBeLessThan(idx3);
  });

  it('renders card pages with ascending #1, #2, #3 even if blockNumbers are stale', () => {
    const raw = makeQuestions().filter(q => q.title.trim().length > 0);
    // Deliberately pass in reversed order WITH stale blockNumbers to verify positional numbering
    const reversedWithStaleNumbers = [...raw].reverse();

    const { doc } = generateCardPagesPdf({
      questions: reversedWithStaleNumbers,
      deckName: 'Card Deck',
    });

    expect(doc.getNumberOfPages()).toBe(3);
    const pages = (doc.internal as unknown as { pages: (string[] | undefined)[] }).pages;
    const page1 = decodePdfPageStream(pages[1]);
    const page2 = decodePdfPageStream(pages[2]);
    const page3 = decodePdfPageStream(pages[3]);

    expect(page1).toContain('(QUESTION #1)');
    expect(page1).toContain('(Fourth prompt)');
    expect(page2).toContain('(QUESTION #2)');
    expect(page2).toContain('(Second prompt)');
    expect(page3).toContain('(QUESTION #3)');
    expect(page3).toContain('(First prompt)');
  });

  it('labels cheat sheet and card pages with US state codes and names in us_states mode', () => {
    const sample = makeQuestions().slice(0, 3);
    const prepared = prepareQuestionsForExport(sample, 'populated_only', 'us_states');
    expect(prepared.map(item => [item.slotLabel, item.stateName])).toEqual([
      ['AK', 'Alaska'],
      ['AL', 'Alabama'],
    ]);

    const { doc: sheetDoc } = generateCheatSheetPdf({
      questions: sample,
      deckName: 'USA Deck',
      deckFormat: 'us_states',
    });
    const sheetPages = (sheetDoc.internal as unknown as { pages: (string[] | undefined)[] }).pages;
    const sheetStream = sheetPages.slice(1).map(decodePdfPageStream).join('\n');
    expect(sheetStream).toContain('(AK)');
    expect(sheetStream).toContain('(Alaska)');
    expect(sheetStream).toContain('(AL)');
    expect(sheetStream).toContain('(Alabama)');
    expect(sheetStream).toContain('(AR)');
    expect(sheetStream).toContain('(Arkansas)');
    expect(sheetStream).not.toContain('(#1)');

    const { doc: cardDoc } = generateCardPagesPdf({
      questions: sample,
      deckName: 'USA Cards',
      deckFormat: 'us_states',
    });
    const cardPages = (cardDoc.internal as unknown as { pages: (string[] | undefined)[] }).pages;
    const card1 = decodePdfPageStream(cardPages[1]);
    const card2 = decodePdfPageStream(cardPages[2]);
    expect(card1).toContain('AK');
    expect(card1).toContain('ALASKA');
    expect(card1).not.toContain('(QUESTION #1)');
    expect(card2).toContain('AL');
    expect(card2).toContain('ALABAMA');
  });
});
