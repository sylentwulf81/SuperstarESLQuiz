import { CharacterThemeId } from '@/shared/types';

export type LoggedGameId =
  | 'super_quiz_blast'
  | 'super_quiz_classic'
  | 'alien_invasion'
  | 'pt_episode_1';

export interface GameSessionLog {
  id: string;
  gameId: LoggedGameId;
  deckName?: string;
  teamCount: number;
  winningTeam?: string;
  playedAt: string; // ISO 8601 timestamp
}

export interface ProfilePreferences {
  defaultStartingCoins: number;
  preferredCharacterTheme: CharacterThemeId;
  defaultSoundEnabled: boolean;
}

export interface TeacherProfileData {
  schoolOrLabel: string;
  gradeLevel: string;
  preferences: ProfilePreferences;
  sessions: GameSessionLog[];
}

export const GAME_LABELS: Record<LoggedGameId, { title: string; shortTitle: string; badgeClass: string }> = {
  super_quiz_blast: {
    title: 'Super Quiz Adventure (Blast)',
    shortTitle: 'Blast',
    badgeClass: 'bg-amber-500/20 text-amber-200 border-amber-400/40',
  },
  super_quiz_classic: {
    title: 'Super Quiz Adventure (Classic)',
    shortTitle: 'Classic',
    badgeClass: 'bg-rose-500/20 text-rose-200 border-rose-400/40',
  },
  alien_invasion: {
    title: 'Invade the USA',
    shortTitle: 'Invade USA',
    badgeClass: 'bg-fuchsia-500/20 text-fuchsia-200 border-fuchsia-400/40',
  },
  pt_episode_1: {
    title: 'P.T. — Episode 1',
    shortTitle: 'P.T. Ep 1',
    badgeClass: 'bg-red-500/20 text-red-200 border-red-400/40',
  },
};

const STORAGE_KEY = 'superstar_esl_teacher_profile_v1';
const MAX_SESSIONS = 250;

export function defaultProfileData(): TeacherProfileData {
  return {
    schoolOrLabel: '',
    gradeLevel: '',
    preferences: {
      defaultStartingCoins: 5,
      preferredCharacterTheme: 'default',
      defaultSoundEnabled: true,
    },
    sessions: [],
  };
}

export function loadProfileData(): TeacherProfileData {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaultProfileData();
    const parsed = JSON.parse(raw) as Partial<TeacherProfileData>;
    const defaults = defaultProfileData();
    return {
      schoolOrLabel: typeof parsed.schoolOrLabel === 'string' ? parsed.schoolOrLabel : '',
      gradeLevel: typeof parsed.gradeLevel === 'string' ? parsed.gradeLevel : '',
      preferences: {
        defaultStartingCoins:
          typeof parsed.preferences?.defaultStartingCoins === 'number'
            ? parsed.preferences.defaultStartingCoins
            : defaults.preferences.defaultStartingCoins,
        preferredCharacterTheme:
          typeof parsed.preferences?.preferredCharacterTheme === 'string'
            ? (parsed.preferences.preferredCharacterTheme as CharacterThemeId)
            : defaults.preferences.preferredCharacterTheme,
        defaultSoundEnabled:
          typeof parsed.preferences?.defaultSoundEnabled === 'boolean'
            ? parsed.preferences.defaultSoundEnabled
            : defaults.preferences.defaultSoundEnabled,
      },
      sessions: Array.isArray(parsed.sessions) ? parsed.sessions : [],
    };
  } catch {
    return defaultProfileData();
  }
}

export function saveProfileData(data: TeacherProfileData): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {
    // Storage unavailable or full
  }
}

export function logGameSession(
  input: Omit<GameSessionLog, 'id' | 'playedAt'> & { playedAt?: string }
): GameSessionLog {
  const data = loadProfileData();
  const entry: GameSessionLog = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    gameId: input.gameId,
    deckName: input.deckName?.trim() || undefined,
    teamCount: Math.max(0, Math.round(input.teamCount)),
    winningTeam: input.winningTeam?.trim() || undefined,
    playedAt: input.playedAt ?? new Date().toISOString(),
  };
  const next: TeacherProfileData = {
    ...data,
    sessions: [entry, ...data.sessions].slice(0, MAX_SESSIONS),
  };
  saveProfileData(next);
  return entry;
}

export function updateProfileMeta(patch: {
  schoolOrLabel?: string;
  gradeLevel?: string;
}): TeacherProfileData {
  const data = loadProfileData();
  const next: TeacherProfileData = {
    ...data,
    schoolOrLabel: patch.schoolOrLabel ?? data.schoolOrLabel,
    gradeLevel: patch.gradeLevel ?? data.gradeLevel,
  };
  saveProfileData(next);
  return next;
}

export function updateProfilePreferences(
  patch: Partial<ProfilePreferences>
): TeacherProfileData {
  const data = loadProfileData();
  const next: TeacherProfileData = {
    ...data,
    preferences: {
      ...data.preferences,
      ...patch,
    },
  };
  saveProfileData(next);
  return next;
}

export function deleteGameSession(sessionId: string): TeacherProfileData {
  const data = loadProfileData();
  const next: TeacherProfileData = {
    ...data,
    sessions: data.sessions.filter(s => s.id !== sessionId),
  };
  saveProfileData(next);
  return next;
}

export function clearGameHistory(): TeacherProfileData {
  const data = loadProfileData();
  const next: TeacherProfileData = {
    ...data,
    sessions: [],
  };
  saveProfileData(next);
  return next;
}

export interface ProfileStats {
  totalGames: number;
  mostPlayedGameId: LoggedGameId | null;
  mostPlayedCount: number;
  uniqueDays: number;
  activeWeekStreak: number;
  gamesThisMonth: number;
  countsByDate: Record<string, number>; // YYYY-MM-DD (local) -> count
}

export function toLocalDateKey(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function getIsoWeekKey(d: Date): string {
  const date = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const dayNum = (date.getDay() + 6) % 7; // Mon=0..Sun=6
  date.setDate(date.getDate() - dayNum);
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function computeProfileStats(
  sessions: GameSessionLog[],
  now: Date = new Date()
): ProfileStats {
  const countsByGame = new Map<LoggedGameId, number>();
  const countsByDate: Record<string, number> = {};
  const activeWeeks = new Set<string>();
  const currentMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  let gamesThisMonth = 0;

  for (const s of sessions) {
    countsByGame.set(s.gameId, (countsByGame.get(s.gameId) ?? 0) + 1);
    const key = toLocalDateKey(s.playedAt);
    if (key) {
      countsByDate[key] = (countsByDate[key] ?? 0) + 1;
      if (key.startsWith(currentMonth)) gamesThisMonth++;
    }
    const d = new Date(s.playedAt);
    if (!Number.isNaN(d.getTime())) {
      activeWeeks.add(getIsoWeekKey(d));
    }
  }

  let mostPlayedGameId: LoggedGameId | null = null;
  let mostPlayedCount = 0;
  for (const [gameId, count] of countsByGame.entries()) {
    if (count > mostPlayedCount) {
      mostPlayedGameId = gameId;
      mostPlayedCount = count;
    }
  }

  // Count consecutive weeks ending this week (or last week if none played yet this week)
  let activeWeekStreak = 0;
  const cursor = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (!activeWeeks.has(getIsoWeekKey(cursor))) {
    cursor.setDate(cursor.getDate() - 7);
  }
  while (activeWeeks.has(getIsoWeekKey(cursor))) {
    activeWeekStreak++;
    cursor.setDate(cursor.getDate() - 7);
  }

  return {
    totalGames: sessions.length,
    mostPlayedGameId,
    mostPlayedCount,
    uniqueDays: Object.keys(countsByDate).length,
    activeWeekStreak,
    gamesThisMonth,
    countsByDate,
  };
}

function escapeCsv(value: string | number | undefined): string {
  const str = String(value ?? '');
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function exportSessionsToCsv(sessions: GameSessionLog[]): string {
  const header = ['Date', 'Activity', 'Deck', 'Teams', 'Winner'].join(',');
  const rows = sessions.map(s =>
    [
      escapeCsv(toLocalDateKey(s.playedAt)),
      escapeCsv(GAME_LABELS[s.gameId]?.title ?? s.gameId),
      escapeCsv(s.deckName ?? ''),
      escapeCsv(s.teamCount),
      escapeCsv(s.winningTeam ?? ''),
    ].join(',')
  );
  return [header, ...rows].join('\n');
}
