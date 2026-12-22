import React, { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { Sparkles, X } from 'lucide-react';
import { Team } from '@/shared/types';
import { SuperMushroomOffer } from '@/games/mario-blast-classic/data/classicRewards';
import { CHARACTERS } from '@/games/mario-party-quiz/data/characters';
import { pickTreasureSpots } from '@/games/mario-party-quiz/data/revealArt';
import { useCharacterTheme } from '@/shared/context/CharacterThemeContext';
import { sounds } from '@/shared/utils/sound';
import { MarioCoin } from '@/shared/components/MarioCoin';
import { InkedPayoutReveal } from '@/shared/components/InkedPayoutReveal';
import { TeamAvatar } from '@/games/mario-party-quiz/components/TeamAvatar';
import { GameModalShell } from '@/shared/components/GameModalShell';

interface SuperMushroomMiniGameProps {
  currentTeam: Team;
  offers: SuperMushroomOffer[];
  onResolved: (coins: SuperMushroomOffer) => void;
  testMode?: boolean;
}

/**
 * Bolt Performance Optimization:
 * Wrapped SuperMushroomMiniGame in React.memo to prevent modal re-renders when parent timer ticks
 * or unrelated background state changes occur during active mini-game selection.
 */
export const SuperMushroomMiniGame: React.FC<SuperMushroomMiniGameProps> = React.memo(function SuperMushroomMiniGame({
  currentTeam,
  offers,
  onResolved,
  testMode = false,
}) {
  const [pickedIndex, setPickedIndex] = useState<number | null>(null);
  const [claimReady, setClaimReady] = useState(false);
  const char = CHARACTERS[currentTeam.characterId];
  const bloopered = Boolean(currentTeam.blooperNextCoin);
  const picked = pickedIndex !== null ? offers[pickedIndex] : null;
  const themeId = useCharacterTheme();
  // Chosen once per chance, so the pictures stay put while the cards flip
  const [spots] = useState(() => pickTreasureSpots(themeId, offers.length));

  useEffect(() => {
    if (pickedIndex === null) {
      setClaimReady(false);
      return;
    }
    if (!bloopered) {
      setClaimReady(true);
      return;
    }
    const t = window.setTimeout(() => setClaimReady(true), 1450);
    return () => window.clearTimeout(t);
  }, [pickedIndex, bloopered]);

  const handlePick = (idx: number) => {
    if (pickedIndex !== null) return;
    sounds.playBlockHit();
    setPickedIndex(idx);
    window.setTimeout(() => {
      if (!bloopered) sounds.playPowerUp();
    }, 420);
  };

  return (
    <GameModalShell zIndexClass="z-[70]" className="border-red-300/50">
      <div className="px-4 sm:px-6 py-3 border-b border-white/15 flex items-center justify-between gap-3 shrink-0">
        <div className={`flex items-center gap-2 px-2.5 py-1.5 rounded-2xl ${char.bgColor} bg-opacity-50 border border-white/20`}>
          <TeamAvatar characterId={currentTeam.characterId} size="sm" customUrl={currentTeam.customImageUrl} />
          <span className="text-sm font-bold text-white">{currentTeam.name}</span>
        </div>
        <div className="text-center">
          <h2 className="font-mario text-xl sm:text-3xl text-yellow-300 text-shadow-mario">TREASURE CHANCE!</h2>
          <p className="text-xs sm:text-sm text-amber-100 font-bold">Pick 1 of 3</p>
        </div>
        <div className="w-[7.5rem] hidden sm:block" />
      </div>

      <div className="flex-1 min-h-0 p-4 sm:p-6 flex flex-col">
        <div className="flex-1 min-h-0 grid grid-cols-3 gap-3 sm:gap-5">
          {offers.map((_, idx) => {
            const { name } = spots[idx];
            // Same spot on both faces, so the name does not move when the card flips
            const placeName = name && (
              <span className="absolute z-10 inset-x-1 bottom-3 font-mario text-[clamp(1.25rem,3.2vw,3.25rem)] leading-tight text-center text-white text-shadow-mario drop-shadow-[0_3px_10px_rgba(0,0,0,0.9)] group-enabled:group-hover:text-yellow-300 group-enabled:group-focus-visible:text-yellow-300">
                {name}
              </span>
            );
            const isChosen = pickedIndex === idx;
            const revealing = pickedIndex !== null;
            const coins = offers[idx];
            const showInked = Boolean(isChosen && bloopered);
            return (
              <button
                key={idx}
                type="button"
                disabled={revealing}
                onClick={() => handlePick(idx)}
                className={`group relative h-full min-h-0 [perspective:900px] cursor-pointer disabled:cursor-default ${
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
                  <div
                    style={{ backfaceVisibility: 'hidden' }}
                    className={`absolute inset-0 rounded-2xl border-2 overflow-hidden shadow-xl group-enabled:group-hover:ring-8 group-enabled:group-focus-visible:ring-8 ring-yellow-300 ${
                      testMode ? 'border-red-300' : 'border-yellow-300'
                    }`}
                  >
                    <img
                      src={spots[idx].src}
                      alt=""
                      style={{ objectPosition: spots[idx].focus }}
                      className="absolute inset-0 w-full h-full object-cover group-enabled:group-hover:brightness-125 group-enabled:group-focus-visible:brightness-125"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/20 to-transparent" />
                    {testMode ? (
                      <div className="absolute inset-0 bg-black/40 flex flex-col items-center justify-center gap-1 p-2">
                        <span className="font-mario text-[0.625rem] text-yellow-200 bg-black/50 px-1.5 py-0.5 rounded-full">TEST</span>
                        <span className="font-mario text-3xl sm:text-4xl text-yellow-100 text-shadow-mario leading-none">
                          +{coins}
                        </span>
                      </div>
                    ) : (
                      <span
                        className={`absolute font-black uppercase tracking-widest text-amber-950 bg-yellow-200/95 rounded-full ${
                          name
                            ? 'top-3 left-3 text-sm sm:text-lg px-3 py-0.5'
                            : 'bottom-2 left-1/2 -translate-x-1/2 text-[0.625rem] sm:text-xs px-2 py-0.5'
                        }`}
                      >
                        {idx + 1}
                      </span>
                    )}
                    {placeName}
                  </div>
                  <div
                    style={{ backfaceVisibility: 'hidden', transform: 'rotateY(180deg)' }}
                    className={`absolute inset-0 rounded-2xl border-2 overflow-hidden flex flex-col items-center justify-center gap-2 p-3 ${
                      isChosen
                        ? 'border-yellow-200 bg-gradient-to-b from-red-500 via-rose-800 to-red-950 ring-4 ring-yellow-300/70'
                        : 'border-white/25 bg-gradient-to-b from-red-700 via-rose-900 to-slate-950'
                    }`}
                  >
                    {/* The same picture carries over to the back, behind the coins */}
                    <img
                      src={spots[idx].src}
                      alt=""
                      style={{ objectPosition: spots[idx].focus }}
                      className={`absolute inset-0 w-full h-full object-cover ${
                        isChosen ? 'opacity-70' : 'opacity-40 grayscale-[35%]'
                      }`}
                    />
                    <div
                      className={`absolute inset-0 bg-gradient-to-t ${
                        isChosen
                          ? 'from-black/80 via-black/35 to-black/55'
                          : 'from-black/85 via-black/55 to-black/65'
                      }`}
                    />

                    {showInked ? (
                      <div className="relative z-10">
                        <InkedPayoutReveal original={coins} compact />
                      </div>
                    ) : (
                      <div className="relative z-10 flex flex-col items-center justify-center gap-2 sm:gap-3">
                        <div className="inline-flex items-center gap-2 sm:gap-3">
                          <span className="font-mario text-[clamp(3rem,9vw,6.25rem)] text-yellow-300 leading-none text-shadow-mario drop-shadow-[0_4px_16px_rgba(0,0,0,0.85)]">
                            +{coins}
                          </span>
                          <MarioCoin size="2xl" />
                        </div>
                      </div>
                    )}
                    {revealing && !isChosen && (
                      <span
                        className="absolute top-3 right-3 z-20 w-10 h-10 sm:w-12 sm:h-12 rounded-full bg-rose-600/90 border-2 border-white/80 flex items-center justify-center shadow-xl pointer-events-none"
                        aria-hidden
                      >
                        <X className="w-6 h-6 sm:w-7 sm:h-7 text-white" strokeWidth={4} />
                      </span>
                    )}
                    {placeName}
                  </div>
                </motion.div>
              </button>
            );
          })}
        </div>

        {picked !== null && claimReady ? (
          <div className="h-[6.5rem] shrink-0 flex flex-col items-center justify-center gap-2">
            <button
              type="button"
              onClick={() => onResolved(picked)}
              className="px-8 py-3 bg-gradient-to-r from-emerald-600 to-green-500 text-white font-mario text-lg sm:text-xl rounded-2xl border-2 border-emerald-300 cursor-pointer hover:scale-105 active:scale-95 transition-transform flex items-center gap-2"
            >
              <Sparkles className="w-5 h-5" />
              CLAIM
              <MarioCoin size="lg" />
            </button>
          </div>
        ) : (
          <div className="h-[6.5rem] shrink-0" />
        )}
      </div>
    </GameModalShell>
  );
});
