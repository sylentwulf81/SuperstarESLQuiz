import React, { useState, useMemo, useEffect, useCallback } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  GraduationCap,
  Sparkles, 
  Play, 
  Pause,
  BookOpen, 
  Search, 
  CheckCircle2, 
  Clock, 
  Users, 
  Flame, 
  Sun, 
  Snowflake, 
  Trophy, 
  Tv, 
  Swords, 
  Gift, 
  Compass, 
  Building2, 
  Rocket, 
  Shield, 
  Zap, 
  Gavel, 
  HelpCircle, 
  Volume2, 
  VolumeX, 
  Library, 
  Star,
  Info,
  ChevronRight,
  Filter,
  X,
  ChevronLeft,
  Settings2
} from 'lucide-react';
import { LAUNCHER_GAMES, LauncherGame, LibraryFilter, LIBRARY_FILTERS, LIBRARY_FILTER_LABELS, ACTIVITY_STYLE_LABELS } from '@/launcher/catalog';
import { sounds } from '@/shared/utils/sound';
import { bgm } from '@/shared/utils/bgm';
import { MarioCoin } from '@/shared/components/MarioCoin';
import { AccountMenu } from '@/shared/components/AccountMenu';
import { SnesBoxArt } from '@/launcher/SnesBoxArt';
import { useBodyScrollLock } from '@/shared/hooks/useBodyScrollLock';

const SPOTLIGHT_ROTATE_MS = 7000;
const SPOTLIGHT_TICK_MS = 50;

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function getCategoryIcon(cat: LibraryFilter) {
  switch (cat) {
    case 'super_blast': return <Star className="w-3.5 h-3.5" />;
    case 'map_takeover': return <Rocket className="w-3.5 h-3.5" />;
    case 'quiz_show': return <Tv className="w-3.5 h-3.5" />;
    case 'action': return <Flame className="w-3.5 h-3.5" />;
    case 'seasonal': return <Snowflake className="w-3.5 h-3.5" />;
    case 'strategy': return <Building2 className="w-3.5 h-3.5" />;
    default: return <GraduationCap className="w-3.5 h-3.5" />;
  }
}

interface SpotlightHeroProps {
  spotlightGames: LauncherGame[];
  onLaunchGame: (game: LauncherGame) => void;
  onOpenRulebook: () => void;
  onPreviewGame: (game: LauncherGame) => void;
}

/**
 * Bolt Performance Optimization:
 * Isolated the 50ms progress tick state into SpotlightHero.
 * Prevents 20 re-renders/sec across the top-level LauncherScreen, category filter buttons,
 * search input, and all 12+ activity cards in the library grid during carousel idle state.
 */
const SpotlightHero = React.memo(function SpotlightHero({
  spotlightGames,
  onLaunchGame,
  onOpenRulebook,
  onPreviewGame,
}: SpotlightHeroProps) {
  const [spotlightIndex, setSpotlightIndex] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const [isHovered, setIsHovered] = useState(false);
  const [progress, setProgress] = useState(0);

  const spotlightGame = spotlightGames[spotlightIndex] || spotlightGames[0];

  // Featured game auto-rotation & progress bar tick
  useEffect(() => {
    if (isPaused || isHovered || spotlightGames.length <= 1) return;

    const interval = window.setInterval(() => {
      setProgress(prev => {
        const nextProgress = prev + (SPOTLIGHT_TICK_MS / SPOTLIGHT_ROTATE_MS) * 100;
        if (nextProgress >= 100) {
          setSpotlightIndex(current => (current + 1) % spotlightGames.length);
          return 0;
        }
        return nextProgress;
      });
    }, SPOTLIGHT_TICK_MS);

    return () => window.clearInterval(interval);
  }, [isPaused, isHovered, spotlightGames.length]);

  const goToSpotlight = useCallback((index: number) => {
    sounds.playPop();
    setProgress(0);
    setSpotlightIndex(((index % spotlightGames.length) + spotlightGames.length) % spotlightGames.length);
  }, [spotlightGames.length]);

  const goToPrevSpotlight = useCallback(() => goToSpotlight(spotlightIndex - 1), [goToSpotlight, spotlightIndex]);
  const goToNextSpotlight = useCallback(() => goToSpotlight(spotlightIndex + 1), [goToSpotlight, spotlightIndex]);

  const togglePause = useCallback(() => {
    sounds.playClick();
    setIsPaused(prev => !prev);
  }, []);

  const countdownSeconds = Math.max(1, Math.ceil(((100 - progress) / 100) * (SPOTLIGHT_ROTATE_MS / 1000)));

  return (
    <section
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      className="relative rounded-3xl overflow-hidden border-2 border-white/15 shadow-2xl bg-gradient-to-br from-slate-900 via-slate-950 to-black group/hero"
    >
      {/* Top Edge Glowing Auto-Rotation Progress Bar */}
      <div className="absolute top-0 left-0 right-0 h-1 bg-white/10 overflow-hidden z-30 pointer-events-none">
        <div
          className="h-full transition-[width] duration-100 ease-linear"
          style={{
            width: `${progress}%`,
            backgroundColor: spotlightGame.cover.accentColor,
            boxShadow: `0 0 10px ${spotlightGame.cover.accentColor}`
          }}
        />
      </div>

      {/* Ambient Spotlight Background Graphic */}
      <div
        key={spotlightGame.id}
        className="absolute inset-0 opacity-40 mix-blend-screen bg-cover bg-center pointer-events-none transition-[background-image] duration-500"
        style={{
          backgroundImage: `radial-gradient(circle at 70% 30%, ${hexToRgba(spotlightGame.cover.accentColor, 0.45)} 0%, transparent 60%)`
        }}
      />

      {/* Slide Indicator Counter Badge (Top Right) */}
      <div className="absolute top-4 right-4 z-20 hidden sm:flex items-center gap-1.5 px-3 py-1 rounded-full bg-slate-950/70 border border-white/15 text-xs text-white/75 backdrop-blur-md shadow-md">
        <span className="font-bold text-yellow-300">{spotlightIndex + 1}</span>
        <span className="text-white/40">/</span>
        <span>{spotlightGames.length}</span>
      </div>

      <div className="relative z-10 p-6 sm:p-8 lg:p-10 flex flex-col lg:flex-row items-center justify-between gap-8 min-h-[27.5rem] lg:h-[28.75rem]">
        {/* Left Info Column */}
        <div className="flex-1 max-w-3xl flex flex-col justify-between h-full w-full">
          <AnimatePresence mode="wait">
            <motion.div
              key={spotlightGame.id}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.2, ease: 'easeOut' }}
              className="space-y-3 sm:space-y-4 flex flex-col justify-between h-full"
            >
              <div>
                <div className="flex flex-wrap items-center gap-2.5">
                  <span className={`text-[0.6875rem] font-black uppercase px-3 py-1 rounded-full ${spotlightGame.badgeColor} tracking-wider shadow-lg flex items-center gap-1`}>
                    <Sparkles className="w-3.5 h-3.5" />
                    {spotlightGame.badge}
                  </span>
                  <span className="text-xs uppercase font-bold px-3 py-1 rounded-full bg-slate-800/90 border border-white/15 text-slate-300">
                    {spotlightGame.activityStyle
                      ? ACTIVITY_STYLE_LABELS[spotlightGame.activityStyle]
                      : spotlightGame.category.replace('_', ' ')}
                  </span>
                  <span className="text-xs font-semibold text-white/50 flex items-center gap-1">
                    <Clock className="w-3.5 h-3.5" />
                    {spotlightGame.stats.duration}
                  </span>
                </div>

                <div className="min-h-[3.25rem] sm:min-h-[4rem] flex items-center mt-2">
                  <h2 className="font-mario text-3xl sm:text-4xl lg:text-5xl text-yellow-300 leading-tight drop-shadow-[0_4px_20px_rgba(0,0,0,0.8)]">
                    {spotlightGame.title}
                  </h2>
                </div>

                <div className="min-h-[2.5rem] flex items-center">
                  <p className="text-base sm:text-lg text-indigo-100 font-medium leading-relaxed">
                    {spotlightGame.tagline}
                  </p>
                </div>

                <div className="min-h-[3rem] mt-1">
                  <p className="text-sm text-slate-300/80 leading-relaxed max-w-2xl line-clamp-2">
                    {spotlightGame.description}
                  </p>
                </div>

                {/* Stat Badges */}
                <div className="flex flex-wrap items-center gap-3 pt-2">
                  <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-900/90 border border-white/15 text-xs text-slate-200">
                    <Users className="w-3.5 h-3.5 text-amber-300" />
                    <span>{spotlightGame.stats.players}</span>
                  </div>
                  <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-900/90 border border-white/15 text-xs text-slate-200">
                    <Star className="w-3.5 h-3.5 text-yellow-300" />
                    <span>{spotlightGame.stats.questions}</span>
                  </div>
                  <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-900/90 border border-white/15 text-xs text-slate-200">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                    <span>{spotlightGame.stats.grades}</span>
                  </div>
                </div>
              </div>

              {/* Action Buttons */}
              <div className="flex flex-wrap items-center gap-3 pt-4">
                <button
                  onClick={() => {
                    sounds.playGameStart();
                    onLaunchGame(spotlightGame);
                  }}
                  className="px-7 py-3.5 rounded-2xl bg-gradient-to-r from-amber-500 via-yellow-400 to-amber-500 hover:from-amber-400 hover:to-yellow-300 text-slate-950 font-mario text-lg shadow-[0_10px_25px_rgba(245,158,11,0.4)] border-2 border-yellow-200 flex items-center gap-2.5 cursor-pointer transition-all hover:scale-105 active:scale-95"
                >
                  <Play className="w-5 h-5 fill-current" />
                  START ACTIVITY
                </button>

                {spotlightGame.hasTeacherGuide && (
                  <button
                    onClick={() => {
                      sounds.playClick();
                      onOpenRulebook();
                    }}
                    className="px-5 py-3.5 rounded-2xl bg-slate-800/80 hover:bg-slate-700 text-indigo-200 hover:text-white border border-indigo-400/40 text-sm font-semibold flex items-center gap-2 cursor-pointer transition-all hover:scale-105 shadow-md"
                  >
                    <BookOpen className="w-4 h-4 text-indigo-300" />
                    Super Quiz Adventure Rules & Guide
                  </button>
                )}

                <button
                  onClick={() => {
                    sounds.playCardFlip();
                    onPreviewGame(spotlightGame);
                  }}
                  className="px-4 py-3.5 rounded-2xl bg-slate-900/80 hover:bg-slate-800 text-slate-300 hover:text-white border border-white/15 text-sm font-semibold flex items-center gap-1.5 cursor-pointer transition-all"
                >
                  <Info className="w-4 h-4" />
                  Activity Details
                </button>
              </div>
            </motion.div>
          </AnimatePresence>
        </div>

        {/* Right Interactive Box Art Showcase Card */}
        <div className="w-full sm:w-80 lg:w-96 shrink-0 flex flex-col gap-3">
          <SnesBoxArt game={spotlightGame} size="hero" />

          {/* Redesigned Carousel Navigation & Timer HUD */}
          <div className="w-full flex items-center justify-between gap-2 p-2 sm:p-2.5 rounded-2xl bg-slate-950/80 border border-white/15 backdrop-blur-md px-3 shadow-xl">
            {/* Back / Prev Button */}
            <button
              onClick={goToPrevSpotlight}
              title="Previous featured activity"
              aria-label="Previous featured activity"
              className="p-1.5 rounded-xl bg-white/5 hover:bg-white/15 text-white/80 hover:text-white border border-white/10 flex items-center justify-center cursor-pointer transition-all active:scale-95 hover:scale-105"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>

            {/* Progress Indicators for all slides */}
            <div className="flex items-center gap-2">
              {spotlightGames.map((game, idx) => {
                const isActive = idx === spotlightIndex;
                return (
                  <button
                    key={game.id}
                    onClick={() => goToSpotlight(idx)}
                    title={game.shortTitle}
                    aria-label={`Show ${game.shortTitle}`}
                    aria-current={isActive}
                    className="p-1 cursor-pointer group flex items-center"
                  >
                    <span
                      className={`block rounded-full transition-all duration-300 overflow-hidden ${
                        isActive
                          ? 'w-7 sm:w-9 h-2 bg-white/20 ring-1 ring-white/20'
                          : 'w-2 sm:w-2.5 h-2 bg-white/30 group-hover:bg-white/60'
                      }`}
                    >
                      {isActive ? (
                        <span
                          className="block h-full rounded-full transition-[width] duration-100 ease-linear"
                          style={{
                            width: `${progress}%`,
                            backgroundColor: game.cover.accentColor,
                            boxShadow: `0 0 6px ${game.cover.accentColor}`
                          }}
                        />
                      ) : null}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Next Button */}
            <button
              onClick={goToNextSpotlight}
              title="Next featured activity"
              aria-label="Next featured activity"
              className="p-1.5 rounded-xl bg-white/5 hover:bg-white/15 text-white/80 hover:text-white border border-white/10 flex items-center justify-center cursor-pointer transition-all active:scale-95 hover:scale-105"
            >
              <ChevronRight className="w-4 h-4" />
            </button>

            {/* Countdown & Pause/Play Control Badge */}
            <button
              onClick={togglePause}
              aria-label={isPaused ? 'Resume auto-rotation' : 'Pause auto-rotation'}
              title={isPaused ? 'Resume auto-rotation' : 'Pause auto-rotation'}
              className="flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-white/5 hover:bg-white/15 text-slate-300 hover:text-white border border-white/10 transition-all cursor-pointer text-xs"
            >
              {isPaused ? (
                <>
                  <Play className="w-3 h-3 text-amber-300 fill-current" />
                  <span className="text-[0.625rem] font-bold text-amber-300 uppercase tracking-wider">Play</span>
                </>
              ) : isHovered ? (
                <>
                  <Pause className="w-3 h-3 text-amber-300" />
                  <span className="text-[0.625rem] font-bold text-amber-300 uppercase tracking-wider">Hover</span>
                </>
              ) : (
                <>
                  <Clock className="w-3 h-3 text-amber-400" />
                  <span className="text-[0.6875rem] font-mono font-bold text-slate-200">{countdownSeconds}s</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </section>
  );
});

interface LauncherScreenProps {
  onLaunchGame: (game: LauncherGame) => void;
  onOpenRulebook: () => void;
  onOpenStudio?: () => void;
  soundEnabled: boolean;
  onToggleSound: () => void;
}

export const LauncherScreen: React.FC<LauncherScreenProps> = React.memo(function LauncherScreen({
  onLaunchGame,
  onOpenRulebook,
  onOpenStudio,
  soundEnabled,
  onToggleSound,
}) {
  const [selectedCategory, setSelectedCategory] = useState<LibraryFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [previewGame, setPreviewGame] = useState<LauncherGame | null>(null);
  const [legalDoc, setLegalDoc] = useState<'privacy' | 'terms' | null>(null);
  useBodyScrollLock(Boolean(previewGame || legalDoc));

  useEffect(() => {
    if (!legalDoc) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLegalDoc(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [legalDoc]);

  const spotlightGames = useMemo(() => LAUNCHER_GAMES.filter(g => g.isPlayable), []);

  // Stop any lingering background music when entering launcher
  useEffect(() => {
    bgm.pause();
  }, []);

  const filteredGames = useMemo(() => {
    return LAUNCHER_GAMES.filter(game => {
      const matchesCategory =
        selectedCategory === 'all'
          ? true
          : selectedCategory === 'super_blast' ||
              selectedCategory === 'map_takeover'
            ? game.activityStyle === selectedCategory
            : game.category === selectedCategory;
      const matchesSearch =
        searchQuery.trim() === '' ||
        game.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
        game.tagline.toLowerCase().includes(searchQuery.toLowerCase()) ||
        game.description.toLowerCase().includes(searchQuery.toLowerCase()) ||
        game.stats.grades.toLowerCase().includes(searchQuery.toLowerCase());
      return matchesCategory && matchesSearch;
    });
  }, [selectedCategory, searchQuery]);

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col selection:bg-amber-400 selection:text-slate-950">
      {/* Top Steam/Epic Games Style Launcher Navigation Bar */}
      <header className="sticky top-0 z-40 bg-slate-900/95 backdrop-blur-md border-b border-white/10 px-4 sm:px-6 py-2.5 shadow-2xl">
        <div className="max-w-[109.375rem] mx-auto flex flex-wrap items-center justify-between gap-3">
          {/* Brand & Suite Logo */}
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-amber-500 via-orange-500 to-yellow-400 p-0.5 shadow-[0_0_20px_rgba(245,158,11,0.4)] flex items-center justify-center">
              <div className="w-full h-full bg-slate-950 rounded-[0.875rem] flex items-center justify-center">
                <GraduationCap className="w-5 h-5 text-yellow-300" />
              </div>
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="font-mario text-lg sm:text-xl text-yellow-300 tracking-wider flex items-center gap-1.5">
                  SUPERSTAR ESL
                </h1>
                <span className="text-[0.625rem] uppercase font-black px-2 py-0.5 rounded-full bg-indigo-500/20 text-indigo-300 border border-indigo-400/40 tracking-widest hidden sm:inline-block">
                  CLASSROOM ACTIVITIES
                </span>
              </div>
              <p className="text-[0.6875rem] text-white/50 -mt-0.5">
                Upgraded Interactive PowerPoint Alternatives for ESL & Language Teachers
              </p>
            </div>
          </div>

          {/* Right Action Tools: Studio, Sound & Account */}
          <div className="flex items-center gap-2 sm:gap-3">
            {onOpenStudio && (
              <button
                id="launcher-open-studio-btn"
                type="button"
                onClick={onOpenStudio}
                className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-gradient-to-r from-amber-500/20 via-yellow-400/20 to-amber-500/20 hover:from-amber-500/30 hover:to-yellow-400/30 text-yellow-300 font-bold text-xs border border-yellow-400/40 shadow cursor-pointer transition-all active:scale-95"
                title="Create, customize, and manage question decks in Question Studio"
              >
                <Settings2 className="w-4 h-4 text-yellow-300" />
                <span className="hidden sm:inline font-mario">QUESTION STUDIO</span>
              </button>
            )}

            <button
              onClick={() => {
                sounds.playClick();
                bgm.pause();
                onToggleSound();
              }}
              className="p-2 rounded-xl bg-slate-800/90 hover:bg-slate-700 text-slate-300 border border-white/15 cursor-pointer transition-all"
              title={soundEnabled ? 'Mute Sounds' : 'Unmute Sounds'}
            >
              {soundEnabled ? (
                <Volume2 className="w-4 h-4 text-emerald-400" />
              ) : (
                <VolumeX className="w-4 h-4 text-slate-500" />
              )}
            </button>

            {/* Google Profile & Cloud Sync */}
            <AccountMenu />
          </div>
        </div>
      </header>

      {/* Main Launcher Body */}
      <main className="flex-1 max-w-[109.375rem] w-full mx-auto px-4 sm:px-6 py-6 flex flex-col gap-8">
        {/* Spotlight Hero Banner (Epic Games / Steam Featured Carousel) */}
        <SpotlightHero
          spotlightGames={spotlightGames}
          onLaunchGame={onLaunchGame}
          onOpenRulebook={onOpenRulebook}
          onPreviewGame={setPreviewGame}
        />

        {/* Filter & Search Bar */}
        <section className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-4">
          {/* Category Filter Pills */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 [scrollbar-width:none]">
            {LIBRARY_FILTERS.map(cat => (
              <button
                key={cat}
                onClick={() => {
                  sounds.playPop();
                  setSelectedCategory(cat);
                }}
                className={`px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition-all flex items-center gap-1.5 cursor-pointer border ${
                  selectedCategory === cat
                    ? 'bg-amber-500 text-slate-950 border-yellow-300 shadow-md glass-glow-gold'
                    : 'bg-slate-900/80 text-slate-300 border-white/10 hover:bg-slate-800 hover:text-white'
                }`}
              >
                {getCategoryIcon(cat)}
                {cat === 'all'
                  ? `All Activities (${LAUNCHER_GAMES.length})`
                  : LIBRARY_FILTER_LABELS[cat].toUpperCase()}
              </button>
            ))}
          </div>

          {/* Search Box */}
          <div className="relative min-w-[16.25rem] md:w-72">
            <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              placeholder="Search activities, grades, mechanics..."
              className="w-full bg-slate-900/90 border border-white/15 rounded-2xl pl-10 pr-9 py-2 text-xs sm:text-sm text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-amber-400"
            />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery('')}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </section>

        {/* Box Art Library Grid (Steam / Epic Games Store vertical poster style) */}
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-mario text-xl text-yellow-300 flex items-center gap-2">
              <span>ACTIVITY LIBRARY</span>
              <span className="text-xs font-sans font-bold px-2 py-0.5 rounded-md bg-white/10 text-slate-300">
                {filteredGames.length} Available
              </span>
            </h3>
            <span className="text-xs text-white/50 hidden sm:inline-block">
              Click any activity for start, details, or rule previews
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-5 sm:gap-6">
            {filteredGames.map(game => (
              <div
                key={game.id}
                className={`group relative flex flex-col rounded-3xl overflow-hidden border-2 bg-slate-900/90 shadow-xl transition-[border-color,box-shadow,opacity] duration-200 ${
                  game.isPlayable 
                    ? 'border-white/15 hover:border-amber-300/90 hover:shadow-[0_0_28px_rgba(251,191,36,0.35)]' 
                    : 'border-white/10 opacity-85 hover:opacity-100 hover:border-indigo-300/70 hover:shadow-[0_0_24px_rgba(129,140,248,0.28)]'
                }`}
              >
                {/* Upper SNES Box Art Area */}
                <SnesBoxArt game={game} size="card" />

                {/* Lower Information & Actions Body */}
                <div className="p-4 flex-1 flex flex-col justify-between gap-4 bg-slate-950/80">
                  <div className="space-y-3">
                    <p className="text-xs text-slate-300/80 line-clamp-2 leading-relaxed min-h-[2.5rem]">
                      {game.description}
                    </p>

                    {/* Stats Pill Row */}
                    <div className="flex flex-wrap items-center gap-2 text-[0.6875rem] text-white/60">
                      {game.activityStyle && (
                        <span className="bg-indigo-950/80 px-2 py-0.5 rounded-md border border-indigo-400/30 text-indigo-200 font-bold uppercase tracking-wide">
                          {ACTIVITY_STYLE_LABELS[game.activityStyle]}
                        </span>
                      )}
                      <span className="bg-slate-800/80 px-2 py-0.5 rounded-md border border-white/10 flex items-center gap-1">
                        <Users className="w-3 h-3 text-amber-300" />
                        {game.stats.players}
                      </span>
                      <span className="bg-slate-800/80 px-2 py-0.5 rounded-md border border-white/10">
                        {game.stats.questions}
                      </span>
                      <span className="bg-slate-800/80 px-2 py-0.5 rounded-md border border-white/10">
                        {game.stats.grades}
                      </span>
                    </div>
                  </div>

                  {/* Action Buttons on Card */}
                  <div className="pt-2 border-t border-white/10 flex flex-col gap-2">
                    {game.isPlayable ? (
                      <>
                        <button
                          onClick={() => {
                            sounds.playGameStart();
                            onLaunchGame(game);
                          }}
                          className="w-full py-2.5 px-3 rounded-xl font-mario text-xs sm:text-sm font-bold shadow flex items-center justify-center gap-1.5 cursor-pointer transition-all active:scale-95 bg-gradient-to-r from-amber-500 to-yellow-400 hover:from-amber-400 hover:to-yellow-300 text-slate-950"
                        >
                          <Play className="w-3.5 h-3.5 fill-current" />
                          START
                        </button>

                        <div className="flex items-center justify-between gap-2 text-[0.6875rem] pt-1">
                          {game.hasTeacherGuide ? (
                            <button
                              onClick={() => {
                                sounds.playClick();
                                onOpenRulebook();
                              }}
                              className="text-indigo-300 hover:text-indigo-100 flex items-center gap-1 cursor-pointer transition-colors"
                              title="Open Super Quiz Adventure Host Guide & Rules"
                            >
                              <BookOpen className="w-3 h-3 text-indigo-400" />
                              Host Guide & Rules
                            </button>
                          ) : (
                            <span />
                          )}

                          <button
                            onClick={() => {
                              sounds.playCardFlip();
                              setPreviewGame(game);
                            }}
                            className="text-slate-400 hover:text-white flex items-center gap-1 cursor-pointer transition-colors ml-auto"
                          >
                            <Info className="w-3 h-3" />
                            Details
                          </button>
                        </div>
                      </>
                    ) : (
                      <div className="space-y-1.5">
                        <button
                          onClick={() => {
                            sounds.playCardFlip();
                            setPreviewGame(game);
                          }}
                          className="w-full py-2.5 px-3 rounded-xl bg-slate-800/90 hover:bg-slate-700/90 text-indigo-200 border border-indigo-400/30 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-all"
                        >
                          <Sparkles className="w-3.5 h-3.5 text-indigo-300" />
                          Preview Activity
                        </button>
                        <p className="text-[0.625rem] text-center text-white/40 italic">
                          Coming in the classroom activity suite
                        </p>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>
      </main>

      {/* Compact Footer with Shinano Labs & Legal Popovers */}
      <footer className="relative z-10 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 pb-6 pt-2">
        <div className="border-t border-white/10 pt-4 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-400">
          <a
            href="http://www.shinanolabs.com"
            target="_blank"
            rel="noopener noreferrer"
            className="hover:text-amber-300 transition-colors font-medium"
          >
            © {new Date().getFullYear()} Shinano Labs
          </a>
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => {
                sounds.playClick();
                setLegalDoc('privacy');
              }}
              className="hover:text-white transition-colors cursor-pointer"
            >
              Privacy Policy
            </button>
            <span className="text-white/20" aria-hidden>•</span>
            <button
              type="button"
              onClick={() => {
                sounds.playClick();
                setLegalDoc('terms');
              }}
              className="hover:text-white transition-colors cursor-pointer"
            >
              Terms of Service
            </button>
          </div>
        </div>
      </footer>

      {/* Privacy Policy & Terms of Service Popover */}
      <AnimatePresence>
        {legalDoc && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md"
            onClick={() => setLegalDoc(null)}
          >
            <motion.div
              initial={{ scale: 0.94, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.94, opacity: 0 }}
              transition={{ duration: 0.16 }}
              onClick={e => e.stopPropagation()}
              role="dialog"
              aria-modal="true"
              aria-labelledby="legal-modal-title"
              className="relative w-full max-w-xl bg-slate-900 rounded-3xl border border-white/20 shadow-2xl overflow-hidden flex flex-col max-h-[85vh]"
            >
              <div className="px-6 py-4 bg-slate-800/80 border-b border-white/10 flex items-center justify-between gap-4 shrink-0">
                <h3 id="legal-modal-title" className="font-mario text-xl text-white">
                  {legalDoc === 'privacy' ? 'Privacy Policy' : 'Terms of Service'}
                </h3>
                <button
                  type="button"
                  onClick={() => setLegalDoc(null)}
                  className="w-8 h-8 rounded-full bg-black/40 hover:bg-black/60 text-white flex items-center justify-center cursor-pointer border border-white/20"
                  aria-label="Close"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-6 overflow-y-auto space-y-4 text-sm text-slate-300 leading-relaxed flex-1">
                {legalDoc === 'privacy' ? (
                  <>
                    <p className="text-xs text-slate-400">Last updated: December 2026</p>
                    <p>
                      SuperstarESL (ALT Game Hub), operated by{' '}
                      <a
                        href="http://www.shinanolabs.com"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-amber-300 hover:underline"
                      >
                        Shinano Labs
                      </a>
                      , respects your privacy. This policy explains what information is used when you play games or sign in.
                    </p>
                    <div className="space-y-1.5">
                      <h4 className="font-bold text-white">Authentication & Account Info</h4>
                      <p>
                        Optional Google Sign-In uses Firebase Authentication to identify your session (name, email, and profile photo). We do not sell, rent, or share your personal information with third parties.
                      </p>
                    </div>
                    <div className="space-y-1.5">
                      <h4 className="font-bold text-white">Question Decks & Google Drive</h4>
                      <p>
                        Custom question decks are stored locally in your browser (IndexedDB / localStorage). If you choose to connect Google Drive, the app requests only the limited <code className="text-amber-200 bg-black/40 px-1.5 py-0.5 rounded">drive.file</code> scope so it can save and read decks it creates in your personal Drive. We cannot view or modify any other files in your Drive.
                      </p>
                    </div>
                    <div className="space-y-1.5">
                      <h4 className="font-bold text-white">Revoking Access & Contact</h4>
                      <p>
                        You can sign out at any time or revoke Drive access in your Google Account security settings. For questions, visit{' '}
                        <a
                          href="http://www.shinanolabs.com"
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-amber-300 hover:underline"
                        >
                          shinanolabs.com
                        </a>
                        .
                      </p>
                    </div>
                  </>
                ) : (
                  <>
                    <p className="text-xs text-slate-400">Last updated: December 2026</p>
                    <p>
                      By accessing or using SuperstarESL (ALT Game Hub), provided by{' '}
                      <a
                        href="http://www.shinanolabs.com"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-amber-300 hover:underline"
                      >
                        Shinano Labs
                      </a>
                      , you agree to these Terms of Service.
                    </p>
                    <div className="space-y-1.5">
                      <h4 className="font-bold text-white">Intended Use</h4>
                      <p>
                        SuperstarESL is provided for educational and classroom entertainment purposes. You are responsible for any custom questions, images, or decks you create or share in your classroom.
                      </p>
                    </div>
                    <div className="space-y-1.5">
                      <h4 className="font-bold text-white">Your Content</h4>
                      <p>
                        You retain full ownership of any custom question decks you create and store locally or in your personal Google Drive.
                      </p>
                    </div>
                    <div className="space-y-1.5">
                      <h4 className="font-bold text-white">Availability & Disclaimer</h4>
                      <p>
                        The service is provided “as is” without warranties of any kind. Features may be updated, modified, or discontinued at any time. For more information, visit{' '}
                        <a
                          href="http://www.shinanolabs.com"
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-amber-300 hover:underline"
                        >
                          shinanolabs.com
                        </a>
                        .
                      </p>
                    </div>
                  </>
                )}
              </div>

              <div className="px-6 py-3 bg-slate-950/80 border-t border-white/10 flex items-center justify-between gap-3 shrink-0">
                <a
                  href={legalDoc === 'privacy' ? '/privacy.html' : '/terms.html'}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-xs text-amber-300 hover:underline font-medium"
                >
                  Open full page ↗
                </a>
                <button
                  type="button"
                  onClick={() => setLegalDoc(null)}
                  className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold cursor-pointer"
                >
                  Close
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Activity details modal */}
      <AnimatePresence>
        {previewGame && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/85 backdrop-blur-md">
            <motion.div
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.9, opacity: 0 }}
              className="relative w-full max-w-2xl bg-slate-900 rounded-3xl border-2 border-white/20 shadow-2xl overflow-hidden my-auto flex flex-col max-h-[90vh]"
            >
              {/* Header Box Art Banner */}
              <div className={`p-6 bg-gradient-to-r ${previewGame.cover.heroGradient} flex items-start justify-between gap-4`}>
                <div className="flex items-center gap-4">
                  <div className="w-16 h-16 rounded-2xl bg-black/40 border border-white/25 flex items-center justify-center text-3xl shadow-inner">
                    {previewGame.cover.coverArtEmoji}
                  </div>
                  <div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className={`text-[0.625rem] font-black uppercase px-2.5 py-0.5 rounded-full ${previewGame.badgeColor}`}>
                        {previewGame.badge}
                      </span>
                      {previewGame.activityStyle && (
                        <span className="text-[0.625rem] font-black uppercase px-2.5 py-0.5 rounded-full bg-slate-950/50 border border-white/20 text-white/80">
                          {ACTIVITY_STYLE_LABELS[previewGame.activityStyle]}
                        </span>
                      )}
                    </div>
                    <h3 className="font-mario text-2xl text-white drop-shadow mt-1">
                      {previewGame.title}
                    </h3>
                    <p className="text-xs text-indigo-100 font-medium">
                      {previewGame.tagline}
                    </p>
                  </div>
                </div>

                <button
                  onClick={() => setPreviewGame(null)}
                  className="w-8 h-8 rounded-full bg-black/40 hover:bg-black/60 text-white flex items-center justify-center cursor-pointer border border-white/20"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Scrollable Body */}
              <div className="p-6 overflow-y-auto space-y-5 flex-1 text-sm text-slate-300">
                {/* 16-Bit SNES Box Art Showcase */}
                <div className="w-full max-w-sm mx-auto">
                  <SnesBoxArt game={previewGame} size="modal" />
                </div>

                <div>
                  <h4 className="text-xs font-bold uppercase tracking-wider text-amber-300 mb-1">
                    Overview
                  </h4>
                  <p className="leading-relaxed">
                    {previewGame.description}
                  </p>
                </div>

                {/* Stats Grid */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-black/40 p-3 rounded-2xl border border-white/10 text-center">
                  <div>
                    <span className="text-[0.625rem] uppercase font-bold text-white/50 block">Players</span>
                    <span className="font-bold text-white text-xs">{previewGame.stats.players}</span>
                  </div>
                  <div>
                    <span className="text-[0.625rem] uppercase font-bold text-white/50 block">Duration</span>
                    <span className="font-bold text-white text-xs">{previewGame.stats.duration}</span>
                  </div>
                  <div>
                    <span className="text-[0.625rem] uppercase font-bold text-white/50 block">Bank Size</span>
                    <span className="font-bold text-white text-xs">{previewGame.stats.questions}</span>
                  </div>
                  <div>
                    <span className="text-[0.625rem] uppercase font-bold text-white/50 block">Grades</span>
                    <span className="font-bold text-white text-xs">{previewGame.stats.grades}</span>
                  </div>
                </div>

                {/* Core Features */}
                <div>
                  <h4 className="text-xs font-bold uppercase tracking-wider text-amber-300 mb-2">
                    Key Features & Mechanics
                  </h4>
                  <ul className="space-y-1.5">
                    {previewGame.features.map((feat, idx) => (
                      <li key={idx} className="flex items-start gap-2 text-xs">
                        <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                        <span>{feat}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                {/* PowerPoint Replacement Context */}
                <div className="p-3.5 rounded-2xl bg-indigo-950/50 border border-indigo-400/30">
                  <span className="text-xs font-bold text-indigo-300 block mb-1">
                    💡 Classroom PowerPoint Upgrade
                  </span>
                  <p className="text-xs text-indigo-200">
                    {previewGame.powerpointInspiration}
                  </p>
                </div>
              </div>

              {/* Footer Actions */}
              <div className="p-4 bg-slate-950/90 border-t border-white/15 flex items-center justify-between gap-3">
                <button
                  onClick={() => setPreviewGame(null)}
                  className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-bold cursor-pointer"
                >
                  Close
                </button>

                {previewGame.isPlayable ? (
                  <div className="flex flex-wrap items-center gap-2">
                    {previewGame.hasTeacherGuide && (
                      <button
                        onClick={() => {
                          sounds.playClick();
                          setPreviewGame(null);
                          onOpenRulebook();
                        }}
                        className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-indigo-200 border border-indigo-400/40 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                      >
                        <BookOpen className="w-3.5 h-3.5 text-indigo-300" />
                        Host Guide & Rules
                      </button>
                    )}
                    <button
                      onClick={() => {
                        sounds.playGameStart();
                        setPreviewGame(null);
                        onLaunchGame(previewGame);
                      }}
                      className="px-5 py-2 rounded-xl bg-gradient-to-r from-amber-500 to-yellow-400 text-slate-950 font-mario text-xs sm:text-sm font-bold shadow flex items-center gap-1.5 cursor-pointer"
                    >
                      <Play className="w-3.5 h-3.5 fill-current" />
                      START ACTIVITY
                    </button>
                  </div>
                ) : (
                  <span className="text-xs text-amber-300/80 italic">
                    Currently scheduled for upcoming release
                  </span>
                )}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
});
