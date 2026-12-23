import React, { useEffect, useMemo, useState } from 'react';
import { motion } from 'motion/react';
import { Gift, RefreshCw, Sparkles, Star, Users, X } from 'lucide-react';
import { Team } from '@/shared/types';
import { MysteryBlockOutcome } from '@/games/mario-blast-classic/data/classicRewards';
import { CHARACTERS } from '@/games/mario-party-quiz/data/characters';
import {
  getMysteryTheme,
  getRevealArt,
  MysteryTheme,
  pickMysteryBlockBacks,
  themeCardText,
} from '@/games/mario-party-quiz/data/revealArt';
import { useCharacterTheme } from '@/shared/context/CharacterThemeContext';
import { sounds } from '@/shared/utils/sound';
import { MarioCoin } from '@/shared/components/MarioCoin';
import { InkedPayoutReveal } from '@/shared/components/InkedPayoutReveal';
import { TeamAvatar } from '@/games/mario-party-quiz/components/TeamAvatar';
import { GameModalShell } from '@/shared/components/GameModalShell';

interface MysteryBlocksMiniGameProps {
  currentTeam: Team;
  teams?: Team[];
  outcomes: MysteryBlockOutcome[];
  onResolved: (outcome: MysteryBlockOutcome, recipientTeamId?: string) => void;
  testMode?: boolean;
}

function outcomeLabel(
  outcome: MysteryBlockOutcome,
  mushroomBoost: boolean,
  bloopered: boolean,
  theme: MysteryTheme
) {
  switch (outcome.kind) {
    case 'treasure': {
      const coins = mushroomBoost ? outcome.coins * 2 : outcome.coins;
      return bloopered ? `Treasure +${coins}` : `Treasure Block! +${coins}`;
    }
    case 'gift_one':
      return `Gift! Another random team gets +${outcome.coins}!`;
    case 'gift_all':
      return `Party Gift! Every other team gets +${outcome.coins}!`;
    case 'super_star': {
      const coins = mushroomBoost ? outcome.coins * 2 : outcome.coins;
      return bloopered ? `Super Star! Round Over!` : `Super Star! +${coins} & Round Over!`;
    }
    case 'draw_again': {
      const coins = mushroomBoost ? outcome.coins * 2 : outcome.coins;
      return `Special Chance! +${coins} & Draw Again!`;
    }
    case 'bust':
      return `${theme.bust.name}! 0 coins`;
    case 'piranha':
      return `${theme.piranha.name}! Round Over!`;
  }
}

/**
 * Bolt Performance Optimization:
 * Wrapped MysteryBlocksMiniGame in React.memo to prevent modal re-renders when parent timer ticks
 * or unrelated background state changes during active mini-game selection.
 */
export const MysteryBlocksMiniGame: React.FC<MysteryBlocksMiniGameProps> = React.memo(function MysteryBlocksMiniGame({
  currentTeam,
  teams = [],
  outcomes,
  onResolved,
  testMode = false,
}) {
  const [pickedIndex, setPickedIndex] = useState<number | null>(null);
  const [claimReady, setClaimReady] = useState(false);
  const [rouletteIdx, setRouletteIdx] = useState<number | null>(null);
  const [giftWinnerId, setGiftWinnerId] = useState<string | null>(null);
  const themeId = useCharacterTheme();
  const theme = getMysteryTheme(themeId);
  const char = CHARACTERS[currentTeam.characterId];
  const rivalTeams = useMemo(
    () => teams.filter(t => t.id !== currentTeam.id),
    [teams, currentTeam.id]
  );

  const picked = pickedIndex !== null ? outcomes[pickedIndex] : null;
  const bloopered = Boolean(currentTeam.blooperNextCoin);
  const mushroomBoost = Boolean(currentTeam.doubleNextCoinReward) && !bloopered;

  // Reset card flip state whenever a fresh reshuffled set of outcomes arrives (e.g. Draw Again)
  useEffect(() => {
    setPickedIndex(null);
    setClaimReady(false);
    setRouletteIdx(null);
    setGiftWinnerId(null);
  }, [outcomes]);

  useEffect(() => {
    if (pickedIndex === null) {
      setClaimReady(false);
      return;
    }
    const isGiftRoulette = picked?.kind === 'gift_one' && rivalTeams.length > 0;
    if (isGiftRoulette) {
      setClaimReady(false);
      setGiftWinnerId(null);
      let cancelled = false;
      let timerId: number | undefined;
      let current = Math.floor(Math.random() * rivalTeams.length);
      let step = 0;
      const totalSteps = 14 + Math.floor(Math.random() * Math.max(2, rivalTeams.length));
      const startDelay = 520;

      const tick = () => {
        if (cancelled) return;
        current = (current + 1) % rivalTeams.length;
        setRouletteIdx(current);
        sounds.playDiceTick();
        step++;
        if (step >= totalSteps) {
          const winner = rivalTeams[current];
          setGiftWinnerId(winner.id);
          sounds.playStarCoin();
          setClaimReady(true);
          return;
        }
        const progress = step / totalSteps;
        const delay = 55 + Math.pow(progress, 2.2) * 260;
        timerId = window.setTimeout(tick, delay);
      };

      timerId = window.setTimeout(tick, startDelay);
      return () => {
        cancelled = true;
        if (timerId !== undefined) window.clearTimeout(timerId);
      };
    }
    const waitForInk =
      bloopered &&
      (picked?.kind === 'treasure' || picked?.kind === 'super_star');
    if (!waitForInk) {
      setClaimReady(true);
      return;
    }
    const t = window.setTimeout(() => setClaimReady(true), 1450);
    return () => window.clearTimeout(t);
  }, [pickedIndex, bloopered, picked?.kind, rivalTeams]);

  const handlePick = (idx: number) => {
    if (pickedIndex !== null) return;
    sounds.playBlockHit();
    setPickedIndex(idx);
    const outcome = outcomes[idx];
    window.setTimeout(() => {
      if (outcome.kind === 'treasure') {
        if (bloopered) return;
        if (mushroomBoost) sounds.playPowerUp();
        else sounds.playStarCoin();
      } else if (outcome.kind === 'super_star') {
        if (bloopered) return;
        sounds.playSuperstar();
      } else if (outcome.kind === 'draw_again') {
        sounds.playPowerUp();
      } else if (outcome.kind === 'gift_one') {
        // Roulette handles its own tick & winner sounds
      } else if (outcome.kind === 'gift_all') {
        sounds.playStarCoin();
      } else if (outcome.kind === 'piranha') {
        sounds.playWrong();
      } else {
        sounds.playNabbit();
      }
    }, 420);
  };

  const blockBacks = useMemo(() => pickMysteryBlockBacks(outcomes.length, themeId), [outcomes, themeId]);

  const faces = useMemo(() => {
    const faceFor = (outcome: MysteryBlockOutcome) => {
      switch (outcome.kind) {
          case 'treasure': {
            const coins = mushroomBoost ? outcome.coins * 2 : outcome.coins;
            return {
              shell: 'from-amber-300 via-yellow-500 to-orange-700',
              title: mushroomBoost ? 'TREASURE ×2!' : 'TREASURE!',
              coins,
              mushroom: mushroomBoost,
              inkOriginal: coins,
              tag: 'For you' as string | undefined,
              icon: undefined as React.ReactNode,
            };
          }
          case 'gift_one':
            return {
              shell: 'from-purple-400 via-purple-700 to-indigo-950',
              title: 'GIFT!',
              coins: outcome.coins,
              coinTextClass: 'text-purple-200',
              mushroom: false,
              inkOriginal: undefined,
              tag: 'Random team',
              icon: <Gift className="w-16 h-16 sm:w-20 sm:h-20 text-purple-100 drop-shadow-lg" />,
            };
          case 'gift_all':
            return {
              shell: 'from-violet-400 via-fuchsia-700 to-purple-950',
              title: 'PARTY GIFT!',
              coins: outcome.coins,
              coinTextClass: 'text-purple-200',
              mushroom: false,
              inkOriginal: undefined,
              tag: 'Everyone else',
              icon: <Users className="w-16 h-16 sm:w-20 sm:h-20 text-violet-100 drop-shadow-lg" />,
            };
          case 'super_star': {
            const coins = mushroomBoost ? outcome.coins * 2 : outcome.coins;
            return {
              shell: 'from-yellow-200 via-amber-400 to-rose-600',
              title: 'SUPER STAR!',
              coins,
              mushroom: mushroomBoost,
              inkOriginal: coins,
              tag: 'Round over',
              icon: <Star className="w-16 h-16 sm:w-20 sm:h-20 text-yellow-100 fill-yellow-200 drop-shadow-lg" />,
            };
          }
          case 'draw_again': {
            const coins = mushroomBoost ? outcome.coins * 2 : outcome.coins;
            return {
              shell: 'from-fuchsia-400 via-pink-600 to-purple-950',
              title: 'SPECIAL!',
              coins,
              mushroom: mushroomBoost,
              inkOriginal: undefined,
              tag: 'Draw again',
              icon: <RefreshCw className="w-16 h-16 sm:w-20 sm:h-20 text-pink-100 drop-shadow-lg" />,
            };
          }
          case 'bust':
            return {
              shell: 'from-violet-600 via-purple-800 to-slate-950',
              title: theme.bust.title,
              coins: 0,
              mushroom: false,
              inkOriginal: undefined,
              tag: undefined,
              icon: undefined,
            };
          case 'piranha':
            return {
              shell: 'from-lime-500 via-green-800 to-red-950',
              title: theme.piranha.title,
              coins: undefined,
              mushroom: false,
              inkOriginal: undefined,
              tag: 'Round over',
              icon: undefined,
            };
      }
    };
    return outcomes.map(outcome => ({ ...faceFor(outcome), art: theme.art[outcome.kind] }));
  }, [outcomes, mushroomBoost, theme]);

  const isRoundEnder = picked?.kind === 'piranha' || picked?.kind === 'super_star';
  const gridColsClass =
    outcomes.length <= 3
      ? 'grid-cols-3'
      : outcomes.length === 4
      ? 'grid-cols-2 sm:grid-cols-4'
      : 'grid-cols-2 sm:grid-cols-5';

  return (
    <GameModalShell zIndexClass="z-[70]" className="border-amber-300/50">
      <div className="px-4 sm:px-6 py-3 border-b border-white/15 flex items-center justify-between gap-3 shrink-0">
        <div className={`flex items-center gap-2 px-2.5 py-1.5 rounded-2xl ${char.bgColor} bg-opacity-50 border border-white/20`}>
          <TeamAvatar characterId={currentTeam.characterId} size="sm" customUrl={currentTeam.customImageUrl} />
          <span className="text-sm font-bold text-white">{currentTeam.name}</span>
          {mushroomBoost && (
            <span className="flex items-center gap-0.5 rounded-full bg-red-700 border border-yellow-300 pl-0.5 pr-1.5 py-0.5">
              <img
                src={getRevealArt('mushroom_x2')}
                alt=""
                className="w-5 h-5 rounded-full object-cover"
              />
              <span className="font-mario text-[0.6875rem] text-yellow-200 leading-none">×2</span>
            </span>
          )}
          {bloopered && (
            <span className="rounded-full bg-indigo-900 border border-indigo-200 px-1.5 py-0.5 font-mario text-[0.6875rem] text-indigo-100 leading-none">
              🦑1
            </span>
          )}
        </div>
        <div className="text-center">
          <h2 className="font-mario text-xl sm:text-3xl text-yellow-300 text-shadow-mario">{themeCardText('MYSTERY BLOCKS', themeId)}</h2>
          <p className="text-xs sm:text-sm text-amber-100 font-bold">{themeCardText(`Pick 1 of ${outcomes.length} ? Blocks`, themeId)}</p>
        </div>
        <div className="w-[7.5rem] hidden sm:block" />
      </div>

      <div className="flex-1 min-h-0 p-3 sm:p-5 flex flex-col gap-3">
        <div className={`flex-1 min-h-0 grid ${gridColsClass} gap-2.5 sm:gap-4 ${theme.wholeArt ? 'items-center' : 'items-stretch'}`}>
          {outcomes.map((_, idx) => {
            const isChosen = pickedIndex === idx;
            const revealing = pickedIndex !== null;
            const face = faces[idx];
            const showInked = Boolean(isChosen && bloopered && face.inkOriginal != null);
            return (
              <button
                key={idx}
                type="button"
                disabled={revealing}
                onClick={() => handlePick(idx)}
                className={`group relative w-full min-h-0 [perspective:900px] cursor-pointer disabled:cursor-default ${
                  theme.wholeArt ? 'aspect-[2/3] max-h-full' : 'h-full'
                } ${
                  isChosen ? 'z-[1]' : ''
                }`}
              >
                <motion.div
                  animate={{ rotateY: revealing ? 180 : 0 }}
                  transition={{
                    duration: 0.55,
                    delay: revealing && !isChosen ? 0.5 : 0,
                    ease: [0.34, 1.2, 0.64, 1],
                  }}
                  style={{ transformStyle: 'preserve-3d' }}
                  className="relative w-full h-full"
                >
                  {/* Card Back (? Block) */}
                  <div
                    style={{ backfaceVisibility: 'hidden' }}
                    className={`absolute inset-0 rounded-2xl border-2 overflow-hidden shadow-xl ${
                      testMode ? 'border-red-300' : 'border-amber-300'
                    }`}
                  >
                    {blockBacks[idx].video ? (
                      // The still picture shows until the loop has loaded
                      <video
                        src={blockBacks[idx].video}
                        poster={blockBacks[idx].src}
                        autoPlay
                        loop
                        muted
                        playsInline
                        aria-hidden
                        className="absolute inset-0 w-full h-full object-cover"
                      />
                    ) : (
                      <img
                        src={blockBacks[idx].src}
                        alt=""
                        className="absolute inset-0 w-full h-full object-cover"
                      />
                    )}
                    <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/15 to-transparent" />
                    {testMode ? (
                      <div className="absolute inset-0 bg-black/50 flex flex-col items-center justify-center gap-1 p-2 text-center">
                        <span className="font-mario text-[0.625rem] text-yellow-200 bg-black/60 px-2 py-0.5 rounded-full">
                          TEST
                        </span>
                        <span className="font-mario text-sm sm:text-base text-white text-shadow-mario leading-tight">
                          {face.title}
                        </span>
                        {face.coins != null && (
                          <span className="font-mario text-xl sm:text-2xl text-yellow-200 leading-none">
                            +{face.coins}
                          </span>
                        )}
                      </div>
                    ) : blockBacks[idx].name ? (
                      <span className="absolute inset-x-1 bottom-3 font-mario text-[clamp(1.5rem,2.6vw,3rem)] leading-tight text-center text-white text-shadow-mario group-enabled:group-hover:text-yellow-300 group-enabled:group-focus-visible:text-yellow-300">
                        {blockBacks[idx].name}
                      </span>
                    ) : (
                      <span className="absolute bottom-2.5 left-1/2 -translate-x-1/2 text-[0.6875rem] sm:text-xs font-black uppercase tracking-widest text-amber-950 bg-yellow-200/95 px-2.5 py-0.5 rounded-full shadow">
                        {themeCardText(`Block ${idx + 1}`, themeId)}
                      </span>
                    )}
                  </div>

                  {/* Card Front (Revealed Outcome) */}
                  <div
                    style={{ backfaceVisibility: 'hidden', transform: 'rotateY(180deg)' }}
                    className={`absolute inset-0 rounded-2xl border-2 overflow-hidden flex flex-col text-center ${
                      isChosen
                        ? `border-yellow-200 ring-4 ring-yellow-300/70 bg-gradient-to-b ${face.shell}`
                        : `border-white/25 bg-gradient-to-b ${face.shell}`
                    }`}
                  >
                    {showInked ? (
                      <div className="flex-1 min-h-0 flex items-center justify-center p-3">
                        <InkedPayoutReveal original={face.inkOriginal!} compact />
                      </div>
                    ) : (
                      <>
                        {face.art && (
                          <img
                            src={face.art}
                            alt=""
                            className={`absolute inset-0 w-full h-full object-cover ${
                              isChosen ? 'opacity-100' : 'opacity-65 grayscale-[25%]'
                            }`}
                          />
                        )}
                        <div className="relative flex-1 min-h-0 flex items-center justify-center">
                          {!face.art && face.icon}
                        </div>
                        {/* Fixed-height rows: coins and titles line up across every block */}
                        <div
                          className={`relative shrink-0 w-full px-2 pt-6 pb-3 flex flex-col items-center gap-1.5 bg-gradient-to-t ${
                            face.art ? 'from-black/90 via-black/60 to-transparent' : 'from-black/60 to-transparent'
                          }`}
                        >
                          {face.tag && (
                            <span
                              className={`px-2.5 py-0.5 rounded-full border text-[0.625rem] sm:text-xs font-black uppercase tracking-wider ${
                                face.tag === 'Round over'
                                  ? 'bg-red-600 border-red-200 text-white'
                                  : 'bg-black/60 border-white/30 text-yellow-100'
                              }`}
                            >
                              {face.tag}
                            </span>
                          )}
                          <div className="h-9 sm:h-11 flex items-center justify-center gap-1.5">
                            {face.coins != null && (
                              <>
                                <span
                                  className={`font-mario text-3xl sm:text-4xl leading-none text-shadow-mario ${
                                    'coinTextClass' in face && face.coinTextClass ? face.coinTextClass : 'text-yellow-300'
                                  }`}
                                >
                                  {face.coins > 0 ? `+${face.coins}` : 0}
                                </span>
                                {face.coins > 0 && <MarioCoin size="lg" />}
                              </>
                            )}
                          </div>
                          <span className="h-7 flex items-center justify-center font-mario text-lg lg:text-2xl leading-none text-white text-shadow-mario whitespace-nowrap">
                            {face.title}
                          </span>
                        </div>
                      </>
                    )}

                    {face.mushroom && (
                      <img
                        src={getRevealArt('mushroom_x2')}
                        alt=""
                        className="absolute top-2.5 left-2.5 w-10 h-10 sm:w-12 sm:h-12 rounded-xl object-cover border-2 border-yellow-300 shadow-lg"
                      />
                    )}

                    {revealing && !isChosen && (
                      <span
                        className="absolute top-2.5 right-2.5 z-20 w-9 h-9 sm:w-11 sm:h-11 rounded-full bg-rose-600/90 border-2 border-white/80 flex items-center justify-center shadow-xl pointer-events-none"
                        aria-hidden
                      >
                        <X className="w-5 h-5 sm:w-6 sm:h-6 text-white" strokeWidth={4} />
                      </span>
                    )}
                  </div>
                </motion.div>
              </button>
            );
          })}
        </div>

        {/* Rival Roulette Strip for "Gift to Someone Else" (space is held so blocks never move) */}
        {rivalTeams.length > 0 && (
          <div className={`${picked?.kind === 'gift_one' ? '' : 'invisible'} shrink-0 rounded-2xl border-2 border-purple-400/60 bg-purple-950/70 px-3 py-2.5 flex items-center justify-center gap-2 sm:gap-3 overflow-x-auto`}>
            {rivalTeams.map((team, idx) => {
              const tChar = CHARACTERS[team.characterId];
              const isActive = rouletteIdx === idx;
              const isWinner = giftWinnerId === team.id;
              return (
                <div
                  key={team.id}
                  className={`flex items-center gap-2 px-2.5 py-1.5 rounded-xl border-2 shrink-0 transition-all ${
                    isWinner
                      ? `${tChar.bgColor} border-yellow-300 ring-4 ring-purple-400 shadow-[0_0_20px_rgba(250,204,21,0.55)] scale-105`
                      : isActive
                      ? `${tChar.bgColor} border-purple-200 ring-2 ring-purple-300 scale-105`
                      : giftWinnerId
                      ? 'bg-slate-900/60 border-white/10 opacity-40'
                      : 'bg-slate-900/75 border-white/20 opacity-75'
                  }`}
                >
                  <TeamAvatar
                    characterId={team.characterId}
                    size="sm"
                    customUrl={team.customImageUrl}
                  />
                  <span className="font-mario text-sm sm:text-base text-white whitespace-nowrap">
                    {team.name}
                  </span>
                  {isWinner && (
                    <span className="font-mario text-sm sm:text-base text-purple-100 bg-black/60 border border-yellow-300/70 px-2 py-0.5 rounded-full leading-none">
                      +{picked?.kind === 'gift_one' ? picked.coins : 0}
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        )}

        <div className="h-[5.75rem] shrink-0 flex flex-col items-center justify-center gap-1.5">
          {picked && claimReady && (
            <>
              <p
                className={`font-mario text-base sm:text-xl text-center leading-tight ${
                  isRoundEnder ? 'text-red-400' : 'text-yellow-300'
                }`}
              >
                {picked.kind === 'treasure' && bloopered
                  ? ''
                  : picked.kind === 'gift_one' && giftWinnerId
                  ? `Gift! ${rivalTeams.find(t => t.id === giftWinnerId)?.name ?? 'A rival'} gets +${picked.coins} coins!`
                  : themeCardText(outcomeLabel(picked, mushroomBoost, bloopered, theme), themeId)}
              </p>
              <button
                type="button"
                onClick={() => onResolved(picked, picked.kind === 'gift_one' ? giftWinnerId ?? undefined : undefined)}
                className={`px-8 py-2.5 bg-gradient-to-r text-white font-mario text-lg sm:text-xl rounded-2xl border-2 cursor-pointer hover:scale-105 active:scale-95 transition-transform flex items-center gap-2 shadow-xl ${
                  isRoundEnder ? 'from-red-700 to-red-500 border-red-300' : 'from-emerald-600 to-green-500 border-emerald-300'
                }`}
              >
                <Sparkles className="w-5 h-5" />
                {isRoundEnder
                  ? 'ROUND OVER'
                  : picked.kind === 'draw_again'
                  ? 'DRAW AGAIN!'
                  : 'CONTINUE'}
                {(picked.kind === 'treasure' || picked.kind === 'super_star') && <MarioCoin size="lg" />}
              </button>
            </>
          )}
          {picked?.kind === 'gift_one' && !claimReady && (
            <p className="font-mario text-lg sm:text-2xl text-purple-200 animate-pulse">
              Picking a lucky team...
            </p>
          )}
        </div>
      </div>
    </GameModalShell>
  );
});
