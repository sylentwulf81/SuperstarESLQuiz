import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { OpenTriviaQuestion, Question } from '@/shared/types';
import {
  type Deck,
  findDecksNeedingCloudSync,
  loadLocalDecks,
  mergeDecksByUpdatedAt,
  normalizeQuestionSync,
  persistDeck,
  prepareQuestionsForStorage,
  resetDeckLibraryMemoryForTests,
  shouldApplyCloudWorkingDeck,
} from './deckLibrary';

const makeQuestion = (idx: number, overrides: Partial<OpenTriviaQuestion> = {}): OpenTriviaQuestion => ({
  id: idx + 1,
  blockNumber: idx + 1,
  type: 'open_trivia',
  title: `Question ${idx + 1}`,
  answer: `Answer ${idx + 1}`,
  category: 'holiday_trivia',
  rewardCoins: 1,
  ...overrides,
});

const makeDeck = (overrides: Partial<Deck> = {}): Deck => ({
  id: 'deck_1',
  name: 'Winter Test Deck',
  lessonGoal: 'Practice Christmas words',
  questions: [makeQuestion(0)],
  updatedAt: '2026-12-01T10:00:00.000Z',
  ...overrides,
});

beforeEach(() => {
  localStorage.clear();
  resetDeckLibraryMemoryForTests();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('normalizeQuestionSync & prepareQuestionsForStorage', () => {
  it('migrates legacy image field to imageUrl and strips duplicate image property', async () => {
    const legacy = makeQuestion(0, { image: 'data:image/png;base64,abc', imageUrl: undefined });
    const normalized = normalizeQuestionSync(legacy);
    expect(normalized.imageUrl).toBe('data:image/png;base64,abc');
    expect('image' in normalized).toBe(false);

    const prepared = await prepareQuestionsForStorage([legacy]);
    expect(prepared[0].imageUrl).toBe('data:image/png;base64,abc');
    expect('image' in prepared[0]).toBe(false);
  });

  it('prefers imageUrl over legacy image when both exist and removes duplicate image', () => {
    const both = makeQuestion(0, {
      imageUrl: 'https://example.com/new.png',
      image: 'https://example.com/old.png',
    });
    const normalized = normalizeQuestionSync(both);
    expect(normalized.imageUrl).toBe('https://example.com/new.png');
    expect('image' in normalized).toBe(false);
  });
});

describe('persistDeck', () => {
  it('writes synchronously to localStorage and memory before awaiting async cloud/IDB completion', async () => {
    let resolveCloud!: (val: { success: boolean }) => void;
    const cloudPromise = new Promise<{ success: boolean }>((resolve) => {
      resolveCloud = resolve;
    });

    const pending = persistDeck(
      makeDeck({ id: 'deck_sync_race', questions: [makeQuestion(0, { title: 'Santa Claus' })] }),
      () => cloudPromise
    );

    // Immediately after calling persistDeck (before awaiting), localStorage already has the edit
    const immediateDecks = loadLocalDecks();
    expect(immediateDecks).toHaveLength(1);
    expect(immediateDecks[0].id).toBe('deck_sync_race');
    expect((immediateDecks[0].questions[0] as OpenTriviaQuestion).title).toBe('Santa Claus');

    resolveCloud({ success: true });
    const result = await pending;
    expect(result.savedLocally).toBe(true);
    expect(result.savedToCloud).toBe(true);
  });

  it('passes the exact same updatedAt timestamp to cloudSave', async () => {
    const cloudSave = vi.fn().mockResolvedValue({ success: true });
    const result = await persistDeck(makeDeck({ id: 'deck_ts' }), cloudSave);

    expect(cloudSave).toHaveBeenCalledTimes(1);
    const passed = cloudSave.mock.calls[0][0];
    expect(passed.updatedAt).toBe(result.deck.updatedAt);
  });

  it('serializes concurrent saves for the same deck so an earlier slow save cannot overwrite a newer save', async () => {
    const cloudOrder: string[] = [];
    let releaseFirst!: () => void;
    const firstGate = new Promise<void>((r) => {
      releaseFirst = r;
    });

    let callIndex = 0;
    const cloudSave = vi.fn().mockImplementation(async (bank) => {
      callIndex += 1;
      const title = (bank.questions[0] as OpenTriviaQuestion).title;
      if (callIndex === 1) {
        await firstGate;
      }
      cloudOrder.push(title);
      return { success: true };
    });

    const p1 = persistDeck(
      makeDeck({ id: 'deck_concurrent', questions: [makeQuestion(0, { title: 'First Edit' })] }),
      cloudSave
    );
    const p2 = persistDeck(
      makeDeck({ id: 'deck_concurrent', questions: [makeQuestion(0, { title: 'Second Edit' })] }),
      cloudSave
    );

    releaseFirst();
    await Promise.all([p1, p2]);

    // First revision was superseded before cloud write, so only Second Edit reaches cloud (or Second Edit runs last)
    expect(cloudOrder[cloudOrder.length - 1]).toBe('Second Edit');
    const stored = loadLocalDecks().find(d => d.id === 'deck_concurrent');
    expect((stored?.questions[0] as OpenTriviaQuestion).title).toBe('Second Edit');
  });

  it('handles localStorage QuotaExceededError gracefully without throwing and retains in-memory deck', async () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('Quota exceeded', 'QuotaExceededError');
    });

    const cloudSave = vi.fn().mockResolvedValue({ success: true });
    const result = await persistDeck(
      makeDeck({ id: 'deck_quota', questions: [makeQuestion(0, { title: 'Survived Quota' })] }),
      cloudSave
    );

    expect(result.savedLocally).toBe(false);
    expect(result.savedToCloud).toBe(true);
    const inMemory = loadLocalDecks().find(d => d.id === 'deck_quota');
    expect((inMemory?.questions[0] as OpenTriviaQuestion).title).toBe('Survived Quota');
  });

  it('resolves cleanly when cloudSave rejects and does not block subsequent saves for the same deck', async () => {
    const failingCloud = vi.fn().mockRejectedValueOnce(new Error('Saving timed out after 8s.'));
    const failedResult = await persistDeck(
      makeDeck({ id: 'deck_timeout', questions: [makeQuestion(0, { title: 'Offline Edit 1' })] }),
      failingCloud
    );

    expect(failedResult.savedLocally).toBe(true);
    expect(failedResult.savedToCloud).toBe(false);
    expect(failedResult.cloudError).toBe('Could not reach the cloud library.');

    const recoveringCloud = vi.fn().mockResolvedValueOnce({ success: true });
    const nextResult = await persistDeck(
      makeDeck({ id: 'deck_timeout', questions: [makeQuestion(0, { title: 'Recovered Edit 2' })] }),
      recoveringCloud
    );

    expect(nextResult.savedLocally).toBe(true);
    expect(nextResult.savedToCloud).toBe(true);
    const stored = loadLocalDecks().find(d => d.id === 'deck_timeout');
    expect((stored?.questions[0] as OpenTriviaQuestion).title).toBe('Recovered Edit 2');
  });
});

describe('mergeDecksByUpdatedAt, findDecksNeedingCloudSync, and shouldApplyCloudWorkingDeck', () => {
  it('keeps whichever deck copy has the strictly newer updatedAt timestamp', () => {
    const localNewer = makeDeck({
      id: 'd1',
      name: 'Local Newer',
      updatedAt: '2026-12-10T12:00:00.000Z',
    });
    const cloudOlder = makeDeck({
      id: 'd1',
      name: 'Cloud Older',
      updatedAt: '2026-12-09T12:00:00.000Z',
    });
    const localOlder = makeDeck({
      id: 'd2',
      name: 'Local Older',
      updatedAt: '2026-12-08T12:00:00.000Z',
    });
    const cloudNewer = makeDeck({
      id: 'd2',
      name: 'Cloud Newer',
      updatedAt: '2026-12-11T12:00:00.000Z',
    });
    const localOnly = makeDeck({
      id: 'd3',
      name: 'Local Only',
      updatedAt: '2026-12-07T12:00:00.000Z',
    });

    const merged = mergeDecksByUpdatedAt([localNewer, localOlder, localOnly], [cloudOlder, cloudNewer]);
    expect(merged.map(d => `${d.id}:${d.name}`)).toEqual([
      'd2:Cloud Newer',
      'd1:Local Newer',
      'd3:Local Only',
    ]);

    const needSync = findDecksNeedingCloudSync([localNewer, localOlder, localOnly], [cloudOlder, cloudNewer]);
    expect(needSync.map(d => d.id)).toEqual(['d1', 'd3']);
  });

  it('prevents stale cloud working decks from overwriting newer local working decks', () => {
    expect(
      shouldApplyCloudWorkingDeck('2026-12-10T12:00:00.000Z', true, '2026-12-09T12:00:00.000Z')
    ).toBe(false);
    expect(
      shouldApplyCloudWorkingDeck('2026-12-10T12:00:00.000Z', true, '2026-12-10T12:00:00.000Z')
    ).toBe(false);
    expect(
      shouldApplyCloudWorkingDeck('2026-12-09T12:00:00.000Z', true, '2026-12-10T12:00:00.000Z')
    ).toBe(true);
    expect(
      shouldApplyCloudWorkingDeck(undefined, false, '2026-12-01T12:00:00.000Z')
    ).toBe(true);
  });
});
