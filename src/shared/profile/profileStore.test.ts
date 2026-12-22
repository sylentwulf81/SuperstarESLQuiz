import { beforeEach, describe, expect, it } from 'vitest';
import {
  clearGameHistory,
  computeProfileStats,
  deleteGameSession,
  exportSessionsToCsv,
  loadProfileData,
  logGameSession,
  updateProfileMeta,
  updateProfilePreferences,
} from './profileStore';

describe('profileStore', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('logs, deletes, and clears game sessions', () => {
    const first = logGameSession({
      gameId: 'super_quiz_blast',
      deckName: 'Unit 4',
      teamCount: 4,
      winningTeam: 'Mario',
      playedAt: '2026-12-20T10:00:00.000Z',
    });
    const second = logGameSession({
      gameId: 'alien_invasion',
      deckName: 'US States',
      teamCount: 3,
      winningTeam: 'Aliens',
      playedAt: '2026-12-21T10:00:00.000Z',
    });

    expect(loadProfileData().sessions).toHaveLength(2);
    expect(loadProfileData().sessions[0].id).toBe(second.id);

    deleteGameSession(first.id);
    expect(loadProfileData().sessions).toHaveLength(1);

    clearGameHistory();
    expect(loadProfileData().sessions).toHaveLength(0);
  });

  it('persists profile meta and preferences', () => {
    updateProfileMeta({ schoolOrLabel: 'Nagano JHS', gradeLevel: '2nd Grade' });
    updateProfilePreferences({ defaultStartingCoins: 10, preferredCharacterTheme: 'winter' });
    const data = loadProfileData();
    expect(data.schoolOrLabel).toBe('Nagano JHS');
    expect(data.gradeLevel).toBe('2nd Grade');
    expect(data.preferences.defaultStartingCoins).toBe(10);
    expect(data.preferences.preferredCharacterTheme).toBe('winter');
  });

  it('computes accurate stats and weekly streak', () => {
    const now = new Date('2026-12-22T12:00:00');
    const stats = computeProfileStats(
      [
        { id: '1', gameId: 'super_quiz_classic', teamCount: 4, playedAt: '2026-12-22T09:00:00' },
        { id: '2', gameId: 'super_quiz_classic', teamCount: 4, playedAt: '2026-12-22T11:00:00' },
        { id: '3', gameId: 'alien_invasion', teamCount: 3, playedAt: '2026-12-15T10:00:00' },
      ],
      now
    );
    expect(stats.totalGames).toBe(3);
    expect(stats.mostPlayedGameId).toBe('super_quiz_classic');
    expect(stats.mostPlayedCount).toBe(2);
    expect(stats.uniqueDays).toBe(2);
    expect(stats.activeWeekStreak).toBe(2);
    expect(stats.gamesThisMonth).toBe(3);
  });

  it('exports CSV with proper escaping', () => {
    const csv = exportSessionsToCsv([
      {
        id: '1',
        gameId: 'super_quiz_blast',
        deckName: 'Unit 1, "Intro"',
        teamCount: 4,
        winningTeam: 'Peach',
        playedAt: '2026-12-22T09:00:00',
      },
    ]);
    expect(csv).toContain('Date,Activity,Deck,Teams,Winner');
    expect(csv).toContain('"Unit 1, ""Intro"""');
  });
});
