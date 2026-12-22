import React, { useEffect } from 'react';
import { motion } from 'motion/react';
import confetti from 'canvas-confetti';
import { Trophy, Crown, RotateCcw, X, Medal, Library } from 'lucide-react';
import { Team } from '@/shared/types';
import { getCharacterIdentity, getCharacterTheme } from '@/shared/characterThemes';
import { useCharacterTheme } from '@/shared/context/CharacterThemeContext';
import { CHARACTERS } from '@/games/mario-party-quiz/data/characters';
import { sounds } from '@/shared/utils/sound';
import { MarioCoin } from '@/shared/components/MarioCoin';
import { TeamAvatar } from './TeamAvatar';
import { useBodyScrollLock } from '@/shared/hooks/useBodyScrollLock';

interface SuperstarModalProps {
  teams: Team[];
  onRestart: () => void;
  onClose: () => void;
  onExitToLauncher?: () => void;
}

/**
 * Bolt Performance Optimization:
 * 1) Wrapped in React.memo to prevent unnecessary re-renders.
 * 2) Memoized sortedTeams calculation via useMemo to avoid re-sorting teams on every render pass.
 */
export const SuperstarModal = React.memo(function SuperstarModal({
  teams,
  onRestart,
  onClose,
  onExitToLauncher,
}: SuperstarModalProps) {
  useBodyScrollLock();
  // Determine winner (highest coins)
  const sortedTeams = React.useMemo(
    () => [...teams].sort((a, b) => b.coins - a.coins),
    [teams]
  );
  const winner = sortedTeams[0] || teams[0];
  const charInfo = CHARACTERS[winner.characterId];
  const themeId = useCharacterTheme();
  const theme = getCharacterTheme(themeId);
  const identity = getCharacterIdentity(winner.characterId, themeId);
  const victoryArt = identity.victoryImageUrl;
  // Pictures for a swapped cast are composed with the character on the left
  const textBesideArt = Boolean(theme.crew);
  const tieArt = theme.tieImageUrl;
  // Every team sharing the top score is a Superstar
  const coWinners = sortedTeams.filter(team => team.coins === winner.coins);
  const isTie = coWinners.length > 1;
  // Shared ranks: tied teams get the same place (1, 1, 3, ...)
  const rankOf = (team: Team) => 1 + sortedTeams.filter(other => other.coins > team.coins).length;

  useEffect(() => {
    sounds.playSuperstar();

    // Trigger colorful confetti shower
    const duration = 3.5 * 1000;
    const end = Date.now() + duration;

    const frame = () => {
      confetti({
        particleCount: 4,
        angle: 60,
        spread: 55,
        origin: { x: 0, y: 0.6 },
        colors: ['#ef4444', '#10b981', '#f59e0b', '#3b82f6', '#ec4899'],
      });
      confetti({
        particleCount: 4,
        angle: 120,
        spread: 55,
        origin: { x: 1, y: 0.6 },
        colors: ['#ef4444', '#10b981', '#f59e0b', '#3b82f6', '#ec4899'],
      });

      if (Date.now() < end) {
        requestAnimationFrame(frame);
      }
    };
    frame();
  }, [winner]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-slate-950/85 overflow-hidden">
      <motion.div
        initial={{ scale: 0.8, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        exit={{ scale: 0.8, opacity: 0 }}
        className="relative w-full max-w-4xl max-h-[94vh] bg-slate-900 rounded-3xl border border-white/20 shadow-2xl overflow-y-auto my-auto text-center"
      >
        {/* Ambient Top Glow Line */}
        <div className="absolute top-0 inset-x-0 h-1.5 bg-gradient-to-r from-yellow-400 via-amber-300 to-yellow-500 opacity-90 shadow-[0_0_20px_rgba(250,204,21,0.6)] z-20" />

        {/* Victory hero + Superstar banner */}
        <div className={`relative overflow-hidden border-b border-white/20 shadow-2xl ${charInfo.bgColor}`}>
          <button
            onClick={() => { sounds.playClick(); onClose(); }}
            className="absolute top-4 right-4 z-30 p-2 rounded-xl bg-slate-800/80 hover:bg-slate-700 text-white transition-colors border border-white/20 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>

          {isTie ? (
            <div className={`relative overflow-hidden ${
              tieArt
                ? 'flex items-center justify-center py-4 min-h-[min(31.5rem,56vh,52vw)]'
                : 'p-6 sm:p-8 bg-gradient-to-b from-amber-900/80 to-slate-900'
            }`}>
              {tieArt && (
                <img
                  src={tieArt}
                  alt=""
                  className="absolute inset-0 w-full h-full object-cover object-center select-none pointer-events-none"
                  decoding="async"
                />
              )}
              <div className={tieArt ? 'relative w-[60%] rounded-3xl bg-slate-950/55 px-3 py-3' : 'relative'}>
              <h2 className="font-mario text-3xl sm:text-5xl text-yellow-300 text-shadow-gold tracking-wide">
                IT&rsquo;S A TIE!
              </h2>
              <p className="text-indigo-100 text-sm sm:text-base font-bold mt-1">
                {coWinners.length} teams are Superstars!
              </p>
              <div className={`flex flex-wrap items-start justify-center mt-4 ${tieArt ? 'gap-2 sm:gap-3' : 'gap-4 sm:gap-6'}`}>
                {coWinners.map(team => (
                  <div key={team.id} className={`flex flex-col items-center gap-2 ${tieArt ? 'w-20 sm:w-28' : 'w-32 sm:w-40'}`}>
                    <TeamAvatar
                      characterId={team.characterId}
                      size="2xl"
                      customUrl={team.customImageUrl}
                      className={`shadow-2xl ring-4 ring-yellow-400 rounded-3xl ${
                        !tieArt ? 'w-24 h-24 sm:w-32 sm:h-32' : coWinners.length > 4 ? 'w-14 h-14 sm:w-16 sm:h-16' : 'w-16 h-16 sm:w-24 sm:h-24'
                      }`}
                    />
                    <span className={`w-full break-words font-mario text-white text-shadow-mario uppercase leading-tight ${tieArt ? 'text-sm sm:text-lg' : 'text-lg sm:text-2xl'}`}>
                      {team.name}
                    </span>
                  </div>
                ))}
              </div>
              <div className={`inline-flex items-center gap-2.5 px-5 py-2.5 rounded-2xl border mt-5 shadow-inner ${
                winner.coins < 0
                  ? 'bg-red-950/90 border-red-500/80'
                  : 'bg-slate-800/90 border-yellow-300/60 glass-glow-gold'
              }`}>
                <MarioCoin size="xl" animated />
                <span className={`font-mario text-3xl sm:text-4xl ${winner.coins < 0 ? 'text-red-500' : 'text-yellow-300 text-shadow-gold'}`}>
                  {winner.coins} COINS EACH
                </span>
              </div>
              </div>
            </div>
          ) : victoryArt && textBesideArt ? (
            <div className="@container relative w-full aspect-video max-h-[56vh] bg-black/30">
              <img
                src={victoryArt}
                alt={`${identity.name} Superstar celebration`}
                className="absolute inset-0 w-full h-full object-cover object-center select-none pointer-events-none"
                decoding="async"
              />
              <div className="absolute inset-y-0 right-0 w-[60%] flex flex-col items-center justify-center gap-[1cqw] px-[2cqw] bg-gradient-to-l from-slate-950/75 via-slate-950/55 to-transparent">
                <h1 className="font-mario text-[7cqw] leading-tight max-w-full break-words text-white text-shadow-mario tracking-wider uppercase drop-shadow-2xl">
                  {winner.name}
                </h1>
                <h2 className="font-mario text-[3.6cqw] leading-tight text-yellow-300 text-shadow-gold tracking-wide">
                  YOU ARE THE SUPERSTAR!
                </h2>
                <p className="text-indigo-100 text-[2cqw] font-bold italic">
                  &ldquo;{identity.catchphrase}&rdquo;
                </p>
                <div className={`inline-flex items-center gap-2.5 px-5 py-2.5 rounded-2xl border mt-[1cqw] shadow-inner ${
                  winner.coins < 0
                    ? 'bg-red-950/90 border-red-500/80 shadow-[0_0_20px_rgba(239,68,68,0.4)]'
                    : 'bg-slate-800/90 border-yellow-300/60 glass-glow-gold'
                }`}>
                  <MarioCoin size="xl" animated />
                  <span className={`font-mario text-[4.5cqw] ${winner.coins < 0 ? 'text-red-500' : 'text-yellow-300 text-shadow-gold'}`}>
                    {winner.coins} COINS
                  </span>
                </div>
              </div>
            </div>
          ) : victoryArt ? (
            <div className="relative w-full aspect-[4/3] sm:aspect-[1024/764] max-h-[42vh] sm:max-h-[48vh] bg-black/30">
              <img
                src={victoryArt}
                alt={`${identity.name} Superstar celebration`}
                className="absolute inset-0 w-full h-full object-cover object-center select-none pointer-events-none"
                decoding="async"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/40 to-transparent" />
              <div className="absolute inset-x-0 bottom-0 p-4 sm:p-6 space-y-2">
                <h1 className="font-mario text-3xl sm:text-5xl text-white text-shadow-mario tracking-wider uppercase drop-shadow-2xl">
                  {winner.name}
                </h1>
                <h2 className="font-mario text-xl sm:text-3xl text-yellow-300 text-shadow-gold tracking-wide">
                  YOU ARE THE SUPERSTAR!
                </h2>
                <p className="text-indigo-100 text-sm sm:text-base font-bold italic">
                  &ldquo;{identity.catchphrase}&rdquo;
                </p>
                <div className={`inline-flex items-center gap-2.5 px-5 py-2.5 rounded-2xl border mt-1 shadow-inner ${
                  winner.coins < 0
                    ? 'bg-red-950/90 border-red-500/80 shadow-[0_0_20px_rgba(239,68,68,0.4)]'
                    : 'bg-slate-800/90 border-yellow-300/60 glass-glow-gold'
                }`}>
                  <MarioCoin size="xl" animated />
                  <span className={`font-mario text-3xl sm:text-4xl ${
                    winner.coins < 0 ? 'text-red-500 font-bold drop-shadow-[0_0_8px_rgba(239,68,68,0.8)]' : 'text-yellow-300 text-shadow-gold'
                  }`}>
                    {winner.coins} COINS
                  </span>
                </div>
              </div>
            </div>
          ) : (
            <div className="p-6 sm:p-8 bg-opacity-70 relative overflow-hidden">
              <div className="absolute top-2 left-6 text-3xl animate-bounce">⭐</div>
              <div className="absolute top-4 right-16 text-3xl animate-bounce delay-150">⭐</div>
              <div className="absolute bottom-2 left-1/4 text-2xl animate-spin">✨</div>

              <div className="w-28 h-28 sm:w-36 sm:h-36 mx-auto mb-4 flex items-center justify-center">
                <TeamAvatar
                  characterId={winner.characterId}
                  size="2xl"
                  customUrl={winner.customImageUrl}
                  className="w-28 h-28 sm:w-36 sm:h-36 shadow-2xl ring-4 ring-yellow-400 rounded-3xl"
                />
              </div>

              <h1 className="font-mario text-4xl sm:text-6xl text-white text-shadow-mario tracking-wider uppercase drop-shadow-2xl">
                {winner.name}
              </h1>
              <h2 className="font-mario text-2xl sm:text-4xl text-yellow-300 text-shadow-gold mt-1 tracking-wide">
                YOU ARE THE SUPERSTAR!
              </h2>

              <p className="text-indigo-100 text-sm sm:text-base font-bold italic mt-2">
                &ldquo;{identity.catchphrase}&rdquo;
              </p>

              <div className={`inline-flex items-center gap-2.5 px-5 py-2.5 rounded-2xl border mt-4 shadow-inner ${
                winner.coins < 0
                  ? 'bg-red-950/90 border-red-500/80 shadow-[0_0_20px_rgba(239,68,68,0.4)]'
                  : 'bg-slate-800/90 border-yellow-300/60 glass-glow-gold'
              }`}>
                <MarioCoin size="xl" animated />
                <span className={`font-mario text-3xl sm:text-4xl ${
                  winner.coins < 0 ? 'text-red-500 font-bold drop-shadow-[0_0_8px_rgba(239,68,68,0.8)]' : 'text-yellow-300 text-shadow-gold'
                }`}>
                  {winner.coins} COINS
                </span>
              </div>
            </div>
          )}
        </div>

        {/* Final Standings Table */}
        <div className="p-6 sm:p-8 space-y-6">
          <div className="text-center space-y-1">
            <h3 className="font-mario text-2xl sm:text-3xl text-yellow-400 flex items-center justify-center gap-2">
              <Trophy className="w-6 h-6 text-yellow-400" /> FINAL LEADERBOARD & STANDINGS
            </h3>
            <p className="text-xs text-indigo-200 font-semibold uppercase tracking-wider">
              Official Results & Medals
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {sortedTeams.map(team => {
              const rank = rankOf(team);
              const isWinner = rank === 1;

              return (
                <div
                  key={team.id}
                  className={`p-4 rounded-2xl border flex items-center justify-between shadow-lg ${
                    isWinner
                      ? 'bg-amber-950/70 border-yellow-400/80 ring-2 ring-yellow-400/50 shadow-[0_0_20px_rgba(250,204,21,0.25)]'
                      : 'bg-slate-800/80 border-white/15'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <div className="flex items-center justify-center w-8 h-8 rounded-xl bg-black/40 font-black text-sm border border-white/10">
                      {rank === 1 && <Crown className="w-4 h-4 text-yellow-400" />}
                      {rank === 2 && <Medal className="w-4 h-4 text-slate-300" />}
                      {rank === 3 && <Medal className="w-4 h-4 text-amber-600" />}
                      {rank > 3 && `#${rank}`}
                    </div>
                    <div className="text-left">
                      <div className="flex items-center gap-2">
                        <TeamAvatar characterId={team.characterId} size="sm" customUrl={team.customImageUrl} />
                        <span className="font-bold text-sm text-white">{team.name}</span>
                      </div>
                      <span className="text-[0.6875rem] text-indigo-200">
                        {team.blocksOpened} blocks opened
                      </span>
                    </div>
                  </div>

                  <div className="text-right flex items-center justify-end gap-1.5 shrink-0">
                    <MarioCoin size="sm" animated={isWinner} />
                    <span className={`font-mario text-xl ${
                      team.coins < 0 ? 'text-red-400 font-bold drop-shadow-[0_0_6px_rgba(239,68,68,0.7)]' : 'text-yellow-400 text-shadow-gold'
                    }`}>
                      {team.coins}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Bottom Actions */}
          <div className="flex flex-wrap items-center justify-center gap-3 pt-4 border-t border-white/15">
            {onExitToLauncher && (
              <button
                onClick={() => { sounds.playClick(); onExitToLauncher(); }}
                className="px-5 py-3 bg-indigo-900/80 hover:bg-indigo-800 text-indigo-200 hover:text-white rounded-2xl font-bold text-sm transition-all border border-indigo-400/40 flex items-center gap-1.5 cursor-pointer shadow-md"
              >
                <Library className="w-4 h-4 text-indigo-300" />
                Exit to Library
              </button>
            )}

            <button
              onClick={() => { sounds.playClick(); onClose(); }}
              className="px-5 py-3 bg-slate-800/80 hover:bg-slate-700 text-slate-200 rounded-2xl font-bold text-sm transition-all border border-white/20 cursor-pointer"
            >
              Review Board
            </button>

            <button
              onClick={() => { sounds.playClick(); onRestart(); }}
              className="px-7 py-3.5 bg-gradient-to-r from-emerald-600 to-green-500 hover:from-emerald-500 hover:to-green-400 hover:scale-105 text-white font-mario text-lg sm:text-xl rounded-2xl shadow-xl border border-emerald-300/80 flex items-center gap-2 transition-all cursor-pointer"
            >
              <RotateCcw className="w-5 h-5" />
              START AGAIN
            </button>
          </div>
        </div>
      </motion.div>
    </div>
  );
});
