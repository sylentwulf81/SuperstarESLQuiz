import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Calendar,
  Cloud,
  Download,
  ExternalLink,
  Flame,
  Gamepad2,
  Layers,
  SlidersHorizontal,
  Trash2,
  Trophy,
  User,
  Users,
} from 'lucide-react';
import { toast } from 'sonner';
import { CharacterThemeId } from '@/shared/types';
import { CHARACTER_THEME_LIST } from '@/shared/characterThemes';
import { Avatar, AvatarFallback, AvatarImage } from '@/shared/components/ui/avatar';
import { AccountMenu } from '@/shared/components/AccountMenu';
import { useAuth } from '@/shared/context/AuthContext';
import { loadAllLocalDecks } from '@/shared/decks/deckLibrary';
import {
  clearGameHistory,
  computeProfileStats,
  deleteGameSession,
  exportSessionsToCsv,
  GAME_LABELS,
  loadProfileData,
  LoggedGameId,
  ProfilePreferences,
  TeacherProfileData,
  toLocalDateKey,
  updateProfileMeta,
  updateProfilePreferences,
} from '@/shared/profile/profileStore';
import { sounds } from '@/shared/utils/sound';

interface TeacherProfileProps {
  onExitToLauncher: () => void;
}

type HistoryFilter = 'all' | LoggedGameId;

export function TeacherProfile({ onExitToLauncher }: TeacherProfileProps) {
  const { user, isLoggedIn, driveConnected, driveFolderUrl, lastSyncedAt, reconnectDrive } = useAuth();
  const [profile, setProfile] = useState<TeacherProfileData>(() => loadProfileData());
  const [deckCount, setDeckCount] = useState(0);
  const [filter, setFilter] = useState<HistoryFilter>('all');

  useEffect(() => {
    let active = true;
    void loadAllLocalDecks().then(all => {
      if (active) setDeckCount(all.length);
    });
    return () => {
      active = false;
    };
  }, []);

  const stats = useMemo(() => computeProfileStats(profile.sessions), [profile.sessions]);

  const filteredSessions = useMemo(() => {
    if (filter === 'all') return profile.sessions;
    return profile.sessions.filter(s => s.gameId === filter);
  }, [profile.sessions, filter]);

  const initials = useMemo(() => {
    const name = user?.displayName || user?.email || 'T';
    const parts = name.trim().split(/\s+/);
    if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
    return name.slice(0, 2).toUpperCase();
  }, [user]);

  const handleMetaChange = (field: 'schoolOrLabel' | 'gradeLevel', value: string) => {
    const next = updateProfileMeta({ [field]: value });
    setProfile(next);
  };

  const handleDeleteSession = (id: string) => {
    sounds.playClick();
    setProfile(deleteGameSession(id));
    toast('Removed session from history');
  };

  const handleClearHistory = () => {
    if (profile.sessions.length === 0) return;
    sounds.playClick();
    setProfile(clearGameHistory());
    toast('Cleared game history');
  };

  const handleExportCsv = () => {
    if (profile.sessions.length === 0) {
      toast('No game history to export yet');
      return;
    }
    sounds.playClick();
    const csv = exportSessionsToCsv(filteredSessions);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `superstaresl-game-history-${toLocalDateKey(new Date().toISOString())}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    toast.success('Exported game history CSV');
  };

  const handlePrefChange = (patch: Partial<ProfilePreferences>) => {
    sounds.playClick();
    setProfile(updateProfilePreferences(patch));
  };

  // Build 12-week (84-day) calendar heatmap aligned by week columns (Sun..Sat)
  const heatmapWeeks = useMemo(() => {
    const today = new Date();
    const end = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    const start = new Date(end);
    start.setDate(end.getDate() - 83);
    // Pad back to Sunday so columns align cleanly
    start.setDate(start.getDate() - start.getDay());

    const weeks: { key: string; label: string; count: number; future: boolean }[][] = [];
    const cursor = new Date(start);
    while (cursor <= end) {
      const col: { key: string; label: string; count: number; future: boolean }[] = [];
      for (let d = 0; d < 7; d++) {
        const key = toLocalDateKey(cursor.toISOString());
        const future = cursor > end;
        col.push({
          key,
          label: cursor.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }),
          count: future ? 0 : stats.countsByDate[key] ?? 0,
          future,
        });
        cursor.setDate(cursor.getDate() + 1);
      }
      weeks.push(col);
    }
    return weeks;
  }, [stats.countsByDate]);

  const heatCellClass = (count: number, future: boolean) => {
    if (future) return 'bg-transparent';
    if (count === 0) return 'bg-slate-800/80 border-white/5';
    if (count === 1) return 'bg-amber-500/40 border-amber-400/40';
    if (count === 2) return 'bg-amber-500/70 border-amber-300/60';
    return 'bg-amber-400 border-yellow-200 shadow-[0_0_8px_rgba(251,191,36,0.45)]';
  };

  const formatPlayedAt = (iso: string) => {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    return d.toLocaleDateString(undefined, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col">
      {/* Header */}
      <header className="sticky top-0 z-20 bg-slate-950/90 backdrop-blur-md border-b border-white/10 px-4 sm:px-6 h-14 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={() => {
              sounds.playClick();
              onExitToLauncher();
            }}
            className="flex items-center gap-1.5 pl-2 pr-3 py-1.5 rounded-xl text-slate-300 hover:text-white hover:bg-white/10 text-sm font-semibold transition-colors cursor-pointer shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
            <span className="hidden sm:inline">Activity Library</span>
          </button>
          <h1 className="text-lg font-bold text-white truncate flex items-center gap-2">
            <User className="w-4 h-4 text-amber-300 shrink-0" />
            Teacher Profile
          </h1>
        </div>
        <AccountMenu />
      </header>

      <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6">
        {/* Identity Card */}
        <section className="rounded-3xl bg-slate-900/90 border border-white/15 p-5 sm:p-6 shadow-xl flex flex-col md:flex-row gap-5 md:items-center justify-between">
          <div className="flex items-center gap-4 min-w-0">
            <Avatar className="w-16 h-16 sm:w-20 sm:h-20 border-2 border-amber-400/70 shadow-lg shrink-0">
              {user?.photoURL && (
                <AvatarImage
                  src={user.photoURL}
                  alt={user.displayName || 'Teacher avatar'}
                  referrerPolicy="no-referrer"
                />
              )}
              <AvatarFallback className="bg-gradient-to-br from-indigo-700 to-slate-900 text-amber-300 font-mario text-xl">
                {initials}
              </AvatarFallback>
            </Avatar>
            <div className="min-w-0">
              <h2 className="text-xl sm:text-2xl font-bold text-white truncate">
                {isLoggedIn && user ? user.displayName || user.email || 'Teacher' : 'Guest Teacher'}
              </h2>
              <p className="text-sm text-slate-400 truncate">
                {isLoggedIn && user?.email
                  ? user.email
                  : 'Playing locally in this browser — sign in anytime to sync decks'}
              </p>
              <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
                <span
                  className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border font-semibold ${
                    driveConnected
                      ? 'bg-emerald-500/15 text-emerald-300 border-emerald-400/30'
                      : 'bg-slate-800 text-slate-300 border-white/15'
                  }`}
                >
                  <Cloud className="w-3.5 h-3.5" />
                  {driveConnected ? 'Drive Connected' : 'Local Only'}
                </span>
                {lastSyncedAt && (
                  <span className="text-slate-400">Synced {lastSyncedAt}</span>
                )}
                {!driveConnected && isLoggedIn && (
                  <button
                    type="button"
                    onClick={() => void reconnectDrive()}
                    className="text-amber-300 hover:underline font-semibold cursor-pointer"
                  >
                    Connect Drive
                  </button>
                )}
                {driveFolderUrl && (
                  <a
                    href={driveFolderUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-sky-300 hover:underline"
                  >
                    Open Folder <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 md:w-[22rem] shrink-0">
            <label className="flex flex-col gap-1 text-xs font-semibold text-slate-400">
              School / Label
              <input
                type="text"
                value={profile.schoolOrLabel}
                onChange={e => handleMetaChange('schoolOrLabel', e.target.value)}
                placeholder="e.g. Nagano JHS"
                className="bg-slate-950/70 border border-white/15 rounded-xl px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-amber-400/60"
              />
            </label>
            <label className="flex flex-col gap-1 text-xs font-semibold text-slate-400">
              Grade Level
              <input
                type="text"
                value={profile.gradeLevel}
                onChange={e => handleMetaChange('gradeLevel', e.target.value)}
                placeholder="e.g. 5th–6th / JHS 1"
                className="bg-slate-950/70 border border-white/15 rounded-xl px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-amber-400/60"
              />
            </label>
          </div>
        </section>

        {/* Stats Cards */}
        <section className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          <div className="rounded-2xl bg-slate-900/80 border border-white/10 p-4 space-y-1">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-400">
              <Gamepad2 className="w-4 h-4 text-amber-300" />
              Games Played
            </div>
            <p className="font-mario text-3xl text-white">{stats.totalGames}</p>
            <p className="text-[0.6875rem] text-slate-400">{stats.gamesThisMonth} this month</p>
          </div>

          <div className="rounded-2xl bg-slate-900/80 border border-white/10 p-4 space-y-1">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-400">
              <Flame className="w-4 h-4 text-orange-400" />
              Weekly Streak
            </div>
            <p className="font-mario text-3xl text-white">
              {stats.activeWeekStreak} <span className="text-base font-sans font-semibold text-slate-400">wk</span>
            </p>
            <p className="text-[0.6875rem] text-slate-400">{stats.uniqueDays} active days</p>
          </div>

          <div className="rounded-2xl bg-slate-900/80 border border-white/10 p-4 space-y-1">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-400">
              <Trophy className="w-4 h-4 text-yellow-300" />
              Most Played
            </div>
            <p className="font-bold text-lg text-white truncate pt-1">
              {stats.mostPlayedGameId ? GAME_LABELS[stats.mostPlayedGameId].shortTitle : '—'}
            </p>
            <p className="text-[0.6875rem] text-slate-400">
              {stats.mostPlayedCount > 0 ? `${stats.mostPlayedCount} sessions` : 'No games yet'}
            </p>
          </div>

          <div className="rounded-2xl bg-slate-900/80 border border-white/10 p-4 space-y-1">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-400">
              <Layers className="w-4 h-4 text-indigo-300" />
              Saved Decks
            </div>
            <p className="font-mario text-3xl text-white">{deckCount}</p>
            <p className="text-[0.6875rem] text-slate-400">Stored in this browser</p>
          </div>
        </section>

        {/* Activity Calendar Heatmap (Last 12 Weeks) */}
        <section className="rounded-3xl bg-slate-900/80 border border-white/10 p-5 sm:p-6 shadow-xl space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Calendar className="w-4 h-4 text-amber-300" />
              <h3 className="font-bold text-white">Activity Calendar</h3>
              <span className="text-xs text-slate-400">Last 12 weeks</span>
            </div>
            <div className="flex items-center gap-1.5 text-[0.6875rem] text-slate-400">
              <span>Less</span>
              <span className="w-3 h-3 rounded-sm bg-slate-800/80 border border-white/5" />
              <span className="w-3 h-3 rounded-sm bg-amber-500/40 border border-amber-400/40" />
              <span className="w-3 h-3 rounded-sm bg-amber-500/70 border border-amber-300/60" />
              <span className="w-3 h-3 rounded-sm bg-amber-400 border border-yellow-200" />
              <span>More</span>
            </div>
          </div>

          <div className="overflow-x-auto pb-1">
            <div className="inline-flex gap-1.5">
              {heatmapWeeks.map((week, wIdx) => (
                <div key={wIdx} className="flex flex-col gap-1.5">
                  {week.map(day => (
                    <div
                      key={day.key}
                      title={day.future ? undefined : `${day.label}: ${day.count} ${day.count === 1 ? 'game' : 'games'}`}
                      className={`w-4 h-4 sm:w-5 sm:h-5 rounded border transition-transform ${
                        day.future ? 'border-transparent' : 'hover:scale-125'
                      } ${heatCellClass(day.count, day.future)}`}
                    />
                  ))}
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Classroom Preferences */}
        <section className="rounded-3xl bg-slate-900/80 border border-white/10 p-5 sm:p-6 shadow-xl space-y-4">
          <div className="flex items-center gap-2">
            <SlidersHorizontal className="w-4 h-4 text-indigo-300" />
            <h3 className="font-bold text-white">Default Preferences</h3>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <label className="flex flex-col gap-1.5 text-xs font-semibold text-slate-400">
              Preferred Character Theme
              <select
                value={profile.preferences.preferredCharacterTheme}
                onChange={e =>
                  handlePrefChange({ preferredCharacterTheme: e.target.value as CharacterThemeId })
                }
                className="bg-slate-950/70 border border-white/15 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:ring-2 focus:ring-amber-400/60"
              >
                {CHARACTER_THEME_LIST.map(t => (
                  <option key={t.id} value={t.id} className="bg-slate-900">
                    {t.emoji} {t.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="flex flex-col gap-1.5 text-xs font-semibold text-slate-400">
              Default Starting Coins
              <select
                value={profile.preferences.defaultStartingCoins}
                onChange={e =>
                  handlePrefChange({ defaultStartingCoins: Number(e.target.value) })
                }
                className="bg-slate-950/70 border border-white/15 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:ring-2 focus:ring-amber-400/60"
              >
                {[0, 5, 10, 15, 20].map(coins => (
                  <option key={coins} value={coins} className="bg-slate-900">
                    {coins} Coins
                  </option>
                ))}
              </select>
            </label>

            <div className="flex flex-col gap-1.5 text-xs font-semibold text-slate-400">
              <span>Default Sound</span>
              <button
                type="button"
                onClick={() =>
                  handlePrefChange({ defaultSoundEnabled: !profile.preferences.defaultSoundEnabled })
                }
                className={`px-3 py-2 rounded-xl border text-sm font-semibold text-left cursor-pointer transition-colors ${
                  profile.preferences.defaultSoundEnabled
                    ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-200'
                    : 'bg-slate-950/70 border-white/15 text-slate-400'
                }`}
              >
                {profile.preferences.defaultSoundEnabled ? 'Sound On' : 'Muted by Default'}
              </button>
            </div>
          </div>
        </section>

        {/* Recent Games History */}
        <section className="rounded-3xl bg-slate-900/80 border border-white/10 overflow-hidden shadow-xl">
          <div className="px-5 py-4 border-b border-white/10 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Calendar className="w-4 h-4 text-amber-300" />
              <h3 className="font-bold text-white">Recent Games</h3>
              <span className="text-xs px-2 py-0.5 rounded-full bg-black/40 border border-white/10 text-slate-300">
                {filteredSessions.length}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {(['all', 'super_quiz_blast', 'super_quiz_classic', 'alien_invasion'] as HistoryFilter[]).map(opt => (
                <button
                  key={opt}
                  type="button"
                  onClick={() => setFilter(opt)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                    filter === opt
                      ? 'bg-amber-500/20 text-amber-200 border-amber-400/60'
                      : 'bg-slate-950/60 text-slate-400 border-white/10 hover:text-white'
                  }`}
                >
                  {opt === 'all' ? 'All' : GAME_LABELS[opt].shortTitle}
                </button>
              ))}
              {filteredSessions.length > 0 && (
                <button
                  type="button"
                  onClick={handleExportCsv}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold text-sky-200 hover:bg-sky-950/50 border border-sky-400/35 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  CSV
                </button>
              )}
              {profile.sessions.length > 0 && (
                <button
                  type="button"
                  onClick={handleClearHistory}
                  className="px-2.5 py-1 rounded-lg text-xs font-semibold text-rose-300 hover:bg-rose-950/50 border border-rose-500/30 cursor-pointer"
                >
                  Clear All
                </button>
              )}
            </div>
          </div>

          {filteredSessions.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-400 space-y-1">
              <p className="font-semibold text-slate-300">No completed games logged yet.</p>
              <p>Finish a game of Super Quiz Adventure or Invade the USA and it will automatically appear here.</p>
            </div>
          ) : (
            <div className="divide-y divide-white/5">
              {filteredSessions.map(session => {
                const meta = GAME_LABELS[session.gameId];
                return (
                  <div
                    key={session.id}
                    className="px-5 py-3.5 flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 hover:bg-white/[0.02] transition-colors"
                  >
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <span
                        className={`px-2.5 py-1 rounded-lg border text-[0.6875rem] font-bold shrink-0 ${meta.badgeClass}`}
                      >
                        {meta.shortTitle}
                      </span>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-white truncate">
                          {session.deckName || 'Built-in deck'}
                        </p>
                        <p className="text-xs text-slate-400 flex flex-wrap items-center gap-2">
                          <span>{formatPlayedAt(session.playedAt)}</span>
                          <span className="inline-flex items-center gap-1">
                            <Users className="w-3 h-3" /> {session.teamCount} teams
                          </span>
                          {session.winningTeam && (
                            <span className="inline-flex items-center gap-1 text-amber-200">
                              <Trophy className="w-3 h-3" /> {session.winningTeam}
                            </span>
                          )}
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleDeleteSession(session.id)}
                      className="p-1.5 rounded-lg text-slate-500 hover:text-rose-300 hover:bg-rose-950/40 cursor-pointer shrink-0"
                      title="Delete session"
                      aria-label="Delete session"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
