import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Sparkles, Zap, Ghost, Crown, Flame, Gift, Coins, ShieldAlert,
  Trophy, BoxSelect, ArrowRightLeft, ArrowDown, ArrowRight, Dices, TrendingUp, TrendingDown, Check, Star, SkipForward, Droplets, Shuffle, X
} from 'lucide-react';
import { MarioMode, RewardCard, Team, RewardCardActionOptions } from '@/shared/types';
import { CHARACTERS } from '@/games/mario-party-quiz/data/characters';
import { isCatchUpRestrictedTeam } from '@/games/mario-party-quiz/data/rewards';
import { kingBooBonus, shuffleRivalCoinTotals } from '@/games/mario-blast-classic/data/classicRewards';
import { getCardArt, getRevealArt, themeCardText } from '@/games/mario-party-quiz/data/revealArt';
import { useCharacterTheme } from '@/shared/context/CharacterThemeContext';
import { sounds } from '@/shared/utils/sound';
import { MarioCoin } from '@/shared/components/MarioCoin';
import { InkedPayoutReveal } from '@/shared/components/InkedPayoutReveal';
import { TeamAvatar } from './TeamAvatar';
import { DiceRoller } from './DiceRoller';
import { GameModalShell } from '@/shared/components/GameModalShell';
import { MysteryCardBack } from '@/shared/components/MysteryCardBack';

interface RewardRouletteModalProps {
  cards: RewardCard[];
  currentTeam: Team;
  teams: Team[];
  theme?: 'summer' | 'christmas' | 'classic' | 'halloween';
  mode?: MarioMode;
  onCardSelected: (card: RewardCard, options?: RewardCardActionOptions) => void;
  onClose: () => void;
  showCatchUpNote?: boolean;
  /** Skip the 6-card pick grid and open directly on this card's reveal / action UI. */
  startInReveal?: boolean;
  /** Host-only: close the reveal without applying the card effect. */
  onSkipAction?: () => void;
  zIndexClass?: string;
}

type CardTheme = {
  shell: string;
  glow: string;
  iconWrap: string;
  accent: string;
};

const CARD_THEMES: Record<string, CardTheme> = {
  bowser_revolution: {
    shell: 'from-orange-600 via-red-800 to-stone-950',
    glow: 'shadow-[0_0_40px_rgba(249,115,22,0.55)] border-orange-300',
    iconWrap: 'from-orange-500 to-red-700',
    accent: 'text-orange-200',
  },
  bowser_fury: {
    shell: 'from-amber-600 via-red-700 to-red-950',
    glow: 'shadow-[0_0_45px_rgba(239,68,68,0.7)] border-amber-400',
    iconWrap: 'from-amber-500 to-red-700',
    accent: 'text-amber-200',
  },
  pow_block: {
    shell: 'from-blue-600 via-indigo-900 to-slate-950',
    glow: 'shadow-[0_0_45px_rgba(59,130,246,0.65)] border-blue-300',
    iconWrap: 'from-blue-400 to-indigo-700',
    accent: 'text-blue-100',
  },
  blooper: {
    shell: 'from-indigo-500 via-blue-950 to-slate-950',
    glow: 'shadow-[0_0_40px_rgba(99,102,241,0.55)] border-indigo-300',
    iconWrap: 'from-indigo-400 to-blue-900',
    accent: 'text-indigo-100',
  },
  ghost_steal_5: {
    shell: 'from-violet-500 via-indigo-900 to-slate-950',
    glow: 'shadow-[0_0_40px_rgba(167,139,250,0.5)] border-violet-200',
    iconWrap: 'from-violet-300 to-indigo-700',
    accent: 'text-violet-100',
  },
  boo_steal_5: {
    shell: 'from-violet-500 via-indigo-900 to-slate-950',
    glow: 'shadow-[0_0_40px_rgba(167,139,250,0.5)] border-violet-200',
    iconWrap: 'from-violet-300 to-indigo-700',
    accent: 'text-violet-100',
  },
  king_boo: {
    shell: 'from-fuchsia-500 via-purple-900 to-slate-950',
    glow: 'shadow-[0_0_45px_rgba(217,70,239,0.6)] border-fuchsia-200',
    iconWrap: 'from-fuchsia-300 to-purple-800',
    accent: 'text-fuchsia-100',
  },
  boo_steal_10: {
    shell: 'from-fuchsia-500 via-purple-900 to-slate-950',
    glow: 'shadow-[0_0_45px_rgba(217,70,239,0.6)] border-fuchsia-200',
    iconWrap: 'from-fuchsia-300 to-purple-800',
    accent: 'text-fuchsia-100',
  },
  super_star_x2: {
    shell: 'from-red-500 via-rose-700 to-red-950',
    glow: 'shadow-[0_0_45px_rgba(244,63,94,0.7)] border-red-300',
    iconWrap: 'from-red-400 to-rose-600',
    accent: 'text-red-50',
  },
  mushroom_x2: {
    shell: 'from-red-400 via-rose-700 to-red-950',
    glow: 'shadow-[0_0_40px_rgba(248,113,113,0.5)] border-red-200',
    iconWrap: 'from-red-300 to-rose-700',
    accent: 'text-red-50',
  },
  blue_shell: {
    shell: 'from-sky-400 via-blue-700 to-indigo-950',
    glow: 'shadow-[0_0_40px_rgba(56,189,248,0.55)] border-sky-200',
    iconWrap: 'from-sky-300 to-blue-700',
    accent: 'text-sky-50',
  },
  super_coins_10: {
    shell: 'from-amber-300 via-yellow-600 to-orange-800',
    glow: 'shadow-[0_0_40px_rgba(251,191,36,0.55)] border-amber-100',
    iconWrap: 'from-amber-200 to-yellow-600',
    accent: 'text-amber-50',
  },
  wonderful_coins_5: {
    shell: 'from-yellow-300 via-amber-500 to-yellow-800',
    glow: 'shadow-[0_0_35px_rgba(250,204,21,0.45)] border-yellow-200',
    iconWrap: 'from-yellow-200 to-amber-600',
    accent: 'text-yellow-50',
  },
  great_coins_3: {
    shell: 'from-amber-200 via-amber-500 to-yellow-800',
    glow: 'shadow-[0_0_30px_rgba(245,158,11,0.4)] border-amber-200',
    iconWrap: 'from-amber-200 to-yellow-600',
    accent: 'text-amber-50',
  },
  hidden_block: {
    shell: 'from-blue-600 via-indigo-900 to-slate-950',
    glow: 'shadow-[0_0_45px_rgba(59,130,246,0.65)] border-blue-300',
    iconWrap: 'from-blue-400 to-indigo-700',
    accent: 'text-blue-100',
  },
  coins_1: {
    shell: 'from-amber-200 via-amber-500 to-yellow-800',
    glow: 'shadow-[0_0_30px_rgba(245,158,11,0.4)] border-amber-200',
    iconWrap: 'from-amber-200 to-yellow-600',
    accent: 'text-amber-50',
  },
  coins_3: {
    shell: 'from-amber-200 via-amber-500 to-yellow-800',
    glow: 'shadow-[0_0_30px_rgba(245,158,11,0.4)] border-amber-200',
    iconWrap: 'from-amber-200 to-yellow-600',
    accent: 'text-amber-50',
  },
  coins_5: {
    shell: 'from-yellow-300 via-amber-500 to-yellow-800',
    glow: 'shadow-[0_0_35px_rgba(250,204,21,0.45)] border-yellow-200',
    iconWrap: 'from-yellow-200 to-amber-600',
    accent: 'text-yellow-50',
  },
  coins_10: {
    shell: 'from-amber-300 via-yellow-600 to-orange-800',
    glow: 'shadow-[0_0_40px_rgba(251,191,36,0.55)] border-amber-100',
    iconWrap: 'from-amber-200 to-yellow-600',
    accent: 'text-amber-50',
  },
  gold_star: {
    shell: 'from-yellow-200 via-amber-400 to-orange-700',
    glow: 'shadow-[0_0_50px_rgba(250,204,21,0.75)] border-yellow-100',
    iconWrap: 'from-yellow-200 to-amber-500',
    accent: 'text-yellow-50',
  },
  mystery_blocks: {
    shell: 'from-amber-400 via-yellow-700 to-orange-950',
    glow: 'shadow-[0_0_45px_rgba(245,158,11,0.65)] border-amber-200',
    iconWrap: 'from-yellow-300 to-orange-700',
    accent: 'text-amber-50',
  },
};

const DEFAULT_THEME: CardTheme = {
  shell: 'from-indigo-500 via-slate-800 to-slate-950',
  glow: 'shadow-[0_0_35px_rgba(129,140,248,0.45)] border-indigo-200',
  iconWrap: 'from-indigo-300 to-indigo-700',
  accent: 'text-indigo-50',
};

function getCardTheme(type: string): CardTheme {
  return CARD_THEMES[type] || DEFAULT_THEME;
}

function CoinScore({ coins, size = 'md' }: { coins: number; size?: 'sm' | 'md' | 'lg' | 'xl' }) {
  const big = size === 'lg' || size === 'xl';
  const huge = size === 'xl';
  return (
    <div
      className={`inline-flex items-center gap-1.5 rounded-full bg-black/60 border border-yellow-300/50 ${
        huge ? 'px-3.5 py-2' : big ? 'px-3 py-1.5' : 'px-2 py-1'
      }`}
    >
      <MarioCoin size={huge ? 'lg' : big ? 'md' : 'sm'} />
      <span
        className={`font-mario leading-none ${
          huge ? 'text-4xl sm:text-5xl' : big ? 'text-3xl sm:text-4xl' : 'text-xl sm:text-2xl'
        } ${coins < 0 ? 'text-red-400' : 'text-yellow-300'}`}
      >
        {coins}
      </span>
    </div>
  );
}

/** Classic King Boo: before→after both big; sizes clamp to the team cell so the grid never clips. */
function ShuffleCoinPair({ before, after }: { before: number; after: number }) {
  const numClass =
    'font-mario text-[clamp(1.15rem,min(22cqw,28cqh),2.75rem)] leading-none tabular-nums';
  return (
    <div className="flex items-center justify-center gap-0.5 sm:gap-1 w-full min-h-0 flex-1">
      <div className="inline-flex items-center gap-0.5 rounded-xl bg-black/85 border-2 border-white/70 px-1 py-0.5 min-w-0">
        <MarioCoin size="sm" />
        <span className={`${numClass} text-white line-through decoration-rose-400 decoration-[3px]`}>
          {before}
        </span>
      </div>
      <ArrowRight
        className="w-[clamp(0.85rem,10cqh,1.35rem)] h-[clamp(0.85rem,10cqh,1.35rem)] text-fuchsia-200 shrink-0"
        strokeWidth={3}
        aria-hidden
      />
      <motion.div
        key={`after-${after}`}
        initial={{ scale: 1.2 }}
        animate={{ scale: 1 }}
        className="inline-flex items-center gap-0.5 rounded-xl bg-black/85 border-2 border-yellow-300 px-1 py-0.5 min-w-0 shadow-[0_0_14px_rgba(250,204,21,0.35)]"
      >
        <MarioCoin size="sm" />
        <span className={`${numClass} text-yellow-300 text-shadow-mario`}>{after}</span>
      </motion.div>
    </div>
  );
}

function kingBooShuffleColumns(opponentCount: number): number {
  if (opponentCount <= 3) return Math.max(1, opponentCount);
  if (opponentCount <= 6) return 3;
  return 4;
}

function booTargetColumns(opponentCount: number): number {
  if (opponentCount <= 3) return Math.max(1, opponentCount);
  if (opponentCount === 4) return 2;
  if (opponentCount <= 6) return 3;
  return 4;
}

function RoundOverStamp({ className = '' }: { className?: string }) {
  return (
    <span
      className={`inline-flex items-center justify-center px-3 py-1 rounded-full bg-red-600 border-2 border-yellow-300 font-mario text-white text-shadow-mario leading-none ${className}`}
    >
      ROUND OVER
    </span>
  );
}

const INTERACTIVE_REVEAL_TYPES = new Set([
  'ghost_steal_5',
  'boo_steal_5',
  'king_boo',
  'boo_steal_10',
  'bowser_revolution',
  'bowser_fury',
  'pow_block',
  'hidden_block',
  'blooper',
  'mystery_blocks',
]);

function isStandardRevealCard(type: string): boolean {
  return !INTERACTIVE_REVEAL_TYPES.has(type);
}

function EffectHero({
  card,
  mushroomBoost,
  bloopered,
}: {
  card: RewardCard;
  mushroomBoost?: boolean;
  bloopered?: boolean;
}) {
  const markClass =
    'font-mario text-[clamp(4.25rem,22cqh,10rem)] leading-none tracking-tight text-shadow-mario drop-shadow-[0_0_42px_rgba(250,204,21,0.6)]';

  if (card.type === 'mushroom_x2' || card.type === 'super_star_x2') {
    return <span className={`${markClass} text-yellow-300`}>×2</span>;
  }
  if (card.type === 'gold_star') {
    const payout = mushroomBoost ? card.coins * 2 : card.coins;
    return (
      <div className="flex flex-col items-center gap-2 sm:gap-3">
        {bloopered ? (
          <InkedPayoutReveal original={payout} />
        ) : (
          <div className="inline-flex items-center gap-4 sm:gap-6">
            <span className={`${markClass} text-yellow-300`}>+{payout}</span>
            <MarioCoin size="2xl" />
          </div>
        )}
        <RoundOverStamp className="text-xl sm:text-3xl px-4 py-1.5 shadow-[0_0_24px_rgba(250,204,21,0.45)]" />
      </div>
    );
  }
  if (card.coins > 0) {
    const payout = mushroomBoost ? card.coins * 2 : card.coins;
    return (
      <div className="flex flex-col items-center gap-2 sm:gap-3">
        {bloopered ? (
          <InkedPayoutReveal original={payout} />
        ) : (
          <>
            <div className="inline-flex items-center gap-4 sm:gap-6">
              <span className={`${markClass} text-yellow-300`}>+{payout}</span>
              <MarioCoin size="2xl" />
            </div>
            {mushroomBoost && (
              <div className="inline-flex items-center gap-2 rounded-2xl bg-red-800/90 border-2 border-yellow-300 px-3 py-1.5 shadow-[0_0_24px_rgba(250,204,21,0.35)]">
                <img
                  src={getRevealArt('mushroom_x2')}
                  alt=""
                  className="w-12 h-12 sm:w-14 sm:h-14 rounded-xl object-cover border border-yellow-200/80"
                />
                <span className="font-mario text-3xl sm:text-4xl text-yellow-200 text-shadow-mario leading-none">×2</span>
              </div>
            )}
          </>
        )}
      </div>
    );
  }
  if (card.type === 'blue_shell') {
    return <span className={`${markClass} text-sky-300`}>SKIP</span>;
  }
  return null;
}

/**
 * Bolt Performance Optimization:
 * 1) Wrapped in React.memo to prevent unnecessary re-renders during turn ticks or background animation state updates.
 * 2) Memoized teamsMap and eligibleOpponents via useMemo to replace linear .find() and .filter() array scans with O(1) Map lookups.
 */
export const RewardRouletteModal = React.memo(function RewardRouletteModal({
  cards,
  currentTeam,
  teams,
  theme: gameTheme,
  mode,
  onCardSelected,
  onClose,
  showCatchUpNote = false,
  startInReveal = false,
  onSkipAction,
  zIndexClass,
}: RewardRouletteModalProps) {
  const [selectedIndex, setSelectedIndex] = useState<number | null>(startInReveal ? 0 : null);
  const isClassicMode = mode ? mode === 'classic' : gameTheme === 'classic';
  const [revealedIndices, setRevealedIndices] = useState<number[]>(startInReveal ? cards.map((_, i) => i) : []);
  const [phase, setPhase] = useState<'pick' | 'reveal'>(startInReveal ? 'reveal' : 'pick');
  const [selectedCard, setSelectedCard] = useState<RewardCard | null>(startInReveal ? cards[0] ?? null : null);

  // Interactive card state
  // Boo: team chosen first, then roll die
  const [booTargetTeamId, setBooTargetTeamId] = useState<string | null>(null);
  const [booDieRoll, setBooDieRoll] = useState<number | null>(null);

  // King Boo: Party Quiz steals from each rival; Classic shuffles rival totals
  const [kingBooDieRoll, setKingBooDieRoll] = useState<number | null>(null);
  const [kingBooShuffle, setKingBooShuffle] = useState<Record<string, number> | null>(null);
  const [kingBooSpin, setKingBooSpin] = useState<Record<string, number> | null>(null);
  const kingBooSpinRef = useRef<number | null>(null);

  useEffect(() => () => {
    if (kingBooSpinRef.current) window.clearInterval(kingBooSpinRef.current);
  }, []);

  const startKingBooShuffle = () => {
    if (kingBooSpin) return;
    const result = shuffleRivalCoinTotals(teams, currentTeam.id);
    const pool = teams.map(t => t.coins);
    const spinNumbers = () =>
      Object.fromEntries(eligibleOpponents.map(o => [o.id, pool[Math.floor(Math.random() * pool.length)] ?? 0]));
    setKingBooSpin(spinNumbers());
    sounds.playBoo();
    let ticks = 0;
    kingBooSpinRef.current = window.setInterval(() => {
      ticks++;
      if (ticks >= 14) {
        if (kingBooSpinRef.current) window.clearInterval(kingBooSpinRef.current);
        kingBooSpinRef.current = null;
        setKingBooSpin(null);
        setKingBooShuffle(result);
        sounds.playBoo();
        return;
      }
      setKingBooSpin(spinNumbers());
      sounds.playShuffle();
    }, 90);
  };

  // Bowser's Revolution: choose a rival team to swap coin totals with
  const [swapTargetTeamId, setSwapTargetTeamId] = useState<string | null>(null);

  // POW Block: equalize to highest or lowest
  const [powChoice, setPowChoice] = useState<'highest' | 'lowest' | null>(null);
  const [blooperTargetTeamId, setBlooperTargetTeamId] = useState<string | null>(null);
  const [inkClaimReady, setInkClaimReady] = useState(true);

  const charInfo = CHARACTERS[currentTeam.characterId];
  const themeId = useCharacterTheme();

  const teamsMap = useMemo(() => {
    const map = new Map<string, Team>();
    for (const team of teams) {
      map.set(team.id, team);
    }
    return map;
  }, [teams]);

  const eligibleOpponents = useMemo(
    () => teams.filter(t => t.id !== currentTeam.id),
    [teams, currentTeam.id]
  );

  const isClassicInteractive =
    isClassicMode &&
    phase === 'reveal' &&
    Boolean(selectedCard) &&
    !isStandardRevealCard(selectedCard!.type);
  const isClassicRoundEnderCard =
    isClassicMode &&
    (selectedCard?.type === 'gold_star' ||
      selectedCard?.type === 'bowser_revolution' ||
      selectedCard?.type === 'bowser_fury');

  useEffect(() => {
    if (!isClassicMode || phase !== 'reveal' || !selectedCard) return;
    if (selectedCard.type === 'gold_star') sounds.playSuperstar();
  }, [isClassicMode, phase, selectedCard]);

  useEffect(() => {
    const inked =
      isClassicMode &&
      phase === 'reveal' &&
      Boolean(currentTeam.blooperNextCoin) &&
      Boolean(selectedCard && selectedCard.coins > 0) &&
      !currentTeam.skipNextCoinReward;
    if (!inked) {
      setInkClaimReady(true);
      return;
    }
    setInkClaimReady(false);
    const t = window.setTimeout(() => setInkClaimReady(true), 1450);
    return () => window.clearTimeout(t);
  }, [isClassicMode, phase, currentTeam.blooperNextCoin, currentTeam.skipNextCoinReward, selectedCard]);

  const getCardIcon = (type: string, className: string) => {
    switch (type) {
      case 'bowser_revolution':
        return <Flame className={`${className} text-orange-200 fill-orange-400`} />;
      case 'bowser_fury':
        return <Flame className={`${className} text-amber-200 fill-red-500 animate-pulse`} />;
      case 'ghost_steal_5':
      case 'boo_steal_5':
        return <Ghost className={`${className} text-violet-100`} />;
      case 'king_boo':
      case 'boo_steal_10':
        return <Crown className={`${className} text-fuchsia-200`} />;
      case 'pow_block':
      case 'hidden_block':
        return <BoxSelect className={`${className} text-blue-200`} />;
      case 'blooper':
        return <Droplets className={`${className} text-indigo-100 fill-indigo-400`} />;
      case 'super_star_x2':
      case 'mushroom_x2':
        return <Zap className={`${className} text-red-100 fill-red-400`} />;
      case 'blue_shell':
        return <ShieldAlert className={`${className} text-sky-100 fill-sky-400/40`} />;
      case 'gold_star':
        return <Star className={`${className} text-yellow-100 fill-yellow-300`} />;
      case 'mystery_blocks':
        return <BoxSelect className={`${className} text-amber-100`} />;
      case 'super_coins_10':
      case 'coins_10':
        return <Trophy className={`${className} text-yellow-100 fill-yellow-400/40`} />;
      default:
        return <Coins className={`${className} text-yellow-100 fill-yellow-300`} />;
    }
  };

  const handlePickCard = (card: RewardCard, index: number) => {
    if (selectedIndex !== null) return;
    setSelectedIndex(index);
    setSelectedCard(card);
    setRevealedIndices([index]);
    sounds.playSpecialCardFanfare();

    window.setTimeout(() => {
      setRevealedIndices([0, 1, 2, 3, 4, 5]);
    }, 420);

    window.setTimeout(() => {
      setPhase('reveal');
    }, 1500);

    window.setTimeout(() => {
      if (card.type === 'bowser_revolution') {
        sounds.playBowser();
      } else if (card.type === 'bowser_fury') {
        sounds.playBowserFury();
      } else if (card.type === 'pow_block' || card.type === 'hidden_block') {
        sounds.playPowBlock();
      } else if (card.type === 'blooper') {
        sounds.playBlooper();
      } else if (card.type === 'ghost_steal_5' || card.type === 'boo_steal_5' || card.type === 'king_boo' || card.type === 'boo_steal_10') {
        sounds.playBoo();
      } else if (card.type === 'super_star_x2' || card.type === 'mushroom_x2') {
        sounds.playPowerUp();
      } else if (card.type === 'blue_shell') {
        sounds.playBlueShell();
      }
      // Coin sounds are played upon claiming the reward
    }, 1580);
  };

  // Execution triggers
  const handleFinishStandard = () => {
    if (!selectedCard) return;
    if (selectedCard.coins > 0) {
      sounds.playClaimReward();
    }
    onCardSelected(selectedCard);
  };

  const handleFinishBooSteal = () => {
    if (!selectedCard || !booTargetTeamId || booDieRoll === null) return;
    sounds.playStealConfirmed();
    onCardSelected(selectedCard, {
      targetTeamId: booTargetTeamId,
      dieRoll: booDieRoll,
    });
  };

  const handleFinishKingBooSteal = () => {
    if (!selectedCard || kingBooDieRoll === null) return;
    sounds.playStealConfirmed();
    onCardSelected(selectedCard, {
      dieRoll: kingBooDieRoll,
    });
  };

  const handleFinishKingBooShuffle = () => {
    if (!selectedCard || !kingBooShuffle) return;
    sounds.playStealConfirmed();
    onCardSelected(selectedCard, {
      coinTotals: kingBooShuffle,
    });
  };

  const handleFinishBowserRevolution = () => {
    if (!selectedCard || !swapTargetTeamId) return;
    sounds.playBowser();
    onCardSelected(selectedCard, {
      targetTeamId: swapTargetTeamId,
    });
  };

  const handleFinishBowserFury = () => {
    if (!selectedCard) return;
    sounds.playBowserFury();
    onCardSelected(selectedCard);
  };

  const handleFinishBlooper = () => {
    if (!selectedCard || !blooperTargetTeamId) return;
    sounds.playBlooper();
    onCardSelected(selectedCard, {
      targetTeamId: blooperTargetTeamId,
    });
  };

  const handleFinishPowBlock = () => {
    if (!selectedCard || !powChoice) return;
    sounds.playPowBlock();
    onCardSelected(selectedCard, {
      powChoice,
    });
  };

  const renderCardBack = (idx: number, flipped: boolean) => (
    <MysteryCardBack
      idx={idx}
      flipped={flipped}
      preserve3d={true}
    />
  );

  const renderCardFront = (card: RewardCard, picked: boolean, compact = false) => {
    const theme = getCardTheme(card.type);
    const art = getCardArt(card.type, isClassicMode, themeId);
    const specialLabel =
      card.type === 'pow_block'
        ? 'POW'
        : card.type === 'blooper'
          ? 'INK +1'
          : card.type === 'bowser_revolution'
            ? 'SWAP'
            : card.type === 'bowser_fury'
              ? '-5 ALL'
              : card.type === 'ghost_steal_5'
                ? 'DIE STEAL'
                : card.type === 'king_boo' || card.type === 'boo_steal_10'
                  ? isClassicMode
                    ? 'SHUFFLE'
                    : 'ALL STEAL'
                  : card.type === 'blue_shell'
                    ? 'SKIP #1'
                    : card.type === 'mushroom_x2' || card.type === 'super_star_x2'
                      ? isClassicMode
                        ? 'TREASURE'
                        : '×2 TURN'
                      : 'SPECIAL';

    return (
      <div
        style={{
          backfaceVisibility: 'hidden',
          WebkitBackfaceVisibility: 'hidden',
          transform: 'rotateY(180deg) translateZ(2px)',
        }}
        className={`absolute inset-0 rounded-2xl overflow-hidden border-2 sm:border-3 flex flex-col justify-between text-center bg-slate-950 transition-all duration-300 ${
          art ? 'p-0' : 'p-2.5 sm:p-3'
        } ${
          picked
            ? `border-yellow-300 ${theme.glow} ring-4 ring-yellow-300/80 shadow-2xl z-20`
            : 'border-white/30 brightness-95 contrast-105 z-10'
        }`}
      >
        {art ? (
          <>
            <img
              src={art}
              alt=""
              draggable={false}
              className="absolute inset-0 w-full h-full object-cover pointer-events-none"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/15 to-black/45 pointer-events-none" />
            <div className="absolute inset-1.5 rounded-xl border border-white/25 pointer-events-none" />

            <div className="relative z-10 min-h-[1.375rem] flex items-center justify-center pt-2 px-2">
              {picked ? (
                <span className="px-2.5 py-0.5 bg-gradient-to-r from-yellow-300 to-amber-400 text-slate-950 font-black text-[0.625rem] sm:text-xs rounded-full uppercase tracking-wider shadow-md border border-white/60 animate-pulse">
                  ★ YOUR PICK ★
                </span>
              ) : null}
            </div>

            <div className="relative z-10 mt-auto pb-2.5 px-2 flex flex-col items-center gap-1">
              <h4
                className={`font-mario text-yellow-100 text-shadow-mario leading-tight ${
                  compact ? 'text-xs sm:text-sm' : 'text-sm sm:text-base'
                }`}
              >
                {themeCardText(card.title, themeId)}
              </h4>
              {card.coins > 0 ? (
                <div className="bg-black/70 border border-yellow-300/80 rounded-full py-0.5 px-2.5 flex items-center gap-1 shadow-md">
                  <span className="font-mario text-amber-200 text-xs sm:text-sm">+{card.coins}</span>
                  <MarioCoin size="xs" />
                </div>
              ) : (
                <div className="bg-black/70 border border-white/30 rounded-full py-0.5 px-2">
                  <span className="font-pixel text-[0.5rem] sm:text-[0.5625rem] uppercase tracking-wider text-amber-200">
                    {specialLabel}
                  </span>
                </div>
              )}
            </div>
          </>
        ) : (
          <>
            <div className={`absolute inset-0 bg-gradient-to-b ${theme.shell} opacity-95 pointer-events-none`} />
            <div className="absolute inset-1 rounded-xl border border-white/25 pointer-events-none" />

            <div className="relative z-10 min-h-[1.375rem] flex items-center justify-center">
              {picked ? (
                <span className="px-2.5 py-0.5 bg-gradient-to-r from-yellow-300 to-amber-400 text-slate-950 font-black text-[0.625rem] sm:text-xs rounded-full uppercase tracking-wider shadow-md border border-white/60 animate-pulse">
                  ★ YOUR PICK ★
                </span>
              ) : (
                <span className="px-2 py-0.5 bg-black/60 text-yellow-300 font-bold text-[0.5625rem] sm:text-[0.625rem] rounded-full uppercase tracking-wider border border-white/20">
                  REWARD
                </span>
              )}
            </div>

            <div className="relative z-10 flex-1 flex flex-col items-center justify-center gap-1.5 px-1 my-0.5">
              <div
                className={`rounded-2xl bg-black/45 border-2 border-white/30 shadow-lg ${
                  compact ? 'p-1.5' : 'p-2 sm:p-2.5'
                }`}
              >
                {getCardIcon(card.type, compact ? 'w-8 h-8' : 'w-10 h-10 sm:w-12 sm:h-12')}
              </div>
              <h4
                className={`font-mario text-yellow-100 text-shadow-mario leading-tight ${
                  compact ? 'text-xs sm:text-sm' : 'text-sm sm:text-base'
                }`}
              >
                {themeCardText(card.title, themeId)}
              </h4>
              {!compact && (
                <p className="text-[0.625rem] sm:text-xs text-white/95 font-medium leading-snug line-clamp-2 px-0.5">
                  {themeCardText(card.subtitle, themeId)}
                </p>
              )}
            </div>

            <div className="relative z-10 min-h-[1.625rem] flex items-center justify-center">
              {card.coins > 0 ? (
                <div className="bg-black/60 border border-yellow-300/70 rounded-full py-0.5 px-2.5 flex items-center gap-1 shadow-md">
                  <span className="font-mario text-amber-200 text-xs sm:text-sm">+{card.coins}</span>
                  <MarioCoin size="xs" />
                </div>
              ) : (
                <div className="bg-black/50 border border-white/25 rounded-full py-0.5 px-2 flex items-center gap-1">
                  <span className="font-pixel text-[0.5rem] sm:text-[0.5625rem] uppercase tracking-wider text-amber-200">
                    {specialLabel}
                  </span>
                </div>
              )}
            </div>
          </>
        )}
      </div>
    );
  };

  // POW Block data
  const { maxCoins, minCoins } = useMemo(() => {
    if (teams.length === 0) return { maxCoins: 0, minCoins: 0 };
    let max = teams[0].coins;
    let min = teams[0].coins;
    for (let i = 1; i < teams.length; i++) {
      const c = teams[i].coins;
      if (c > max) max = c;
      if (c < min) min = c;
    }
    return { maxCoins: max, minCoins: min };
  }, [teams]);

  const targetOpponent = booTargetTeamId ? teamsMap.get(booTargetTeamId) ?? null : null;
  const swapOpponent = swapTargetTeamId ? teamsMap.get(swapTargetTeamId) ?? null : null;
  const blooperTarget = blooperTargetTeamId ? teamsMap.get(blooperTargetTeamId) ?? null : null;
  const revealArt = selectedCard ? getCardArt(selectedCard.type, isClassicMode, themeId) : undefined;
  const blooperedPayout =
    isClassicMode &&
    Boolean(currentTeam.blooperNextCoin) &&
    Boolean(selectedCard && selectedCard.coins > 0) &&
    !currentTeam.skipNextCoinReward;
  const mushroomBoost =
    isClassicMode &&
    Boolean(currentTeam.doubleNextCoinReward) &&
    Boolean(selectedCard && selectedCard.coins > 0) &&
    !currentTeam.skipNextCoinReward &&
    !blooperedPayout;
  const isClassicKingBooShuffle =
    isClassicMode &&
    Boolean(selectedCard && (selectedCard.type === 'king_boo' || selectedCard.type === 'boo_steal_10'));
  const isBooStealCard = Boolean(
    selectedCard && (selectedCard.type === 'ghost_steal_5' || selectedCard.type === 'boo_steal_5')
  );

  return (
    <GameModalShell barColor={charInfo.accentColor} instant={startInReveal} zIndexClass={zIndexClass ?? (startInReveal ? 'z-[60]' : 'z-50')}>
        <div className={`${charInfo.bgColor} px-3 sm:px-6 py-2.5 sm:py-3 border-b-2 ${charInfo.borderColor} flex items-center justify-between gap-3 shrink-0`}>
          <div className="flex items-center gap-2 bg-black/35 border border-white/30 rounded-2xl px-2.5 py-1.5">
            <TeamAvatar
              characterId={currentTeam.characterId}
              size="md"
              customUrl={currentTeam.customImageUrl}
              className="ring-2 ring-white/80"
            />
            <div className="leading-tight min-w-0">
              <span className="text-[0.625rem] font-black uppercase tracking-wider text-white/90 block">Drawing</span>
              <span className="text-sm font-bold text-white block max-w-[8.75rem] truncate">{currentTeam.name}</span>
            </div>
            <CoinScore coins={currentTeam.coins} />
            {phase === 'reveal' &&
              isClassicMode &&
              (selectedCard?.type === 'king_boo' || selectedCard?.type === 'boo_steal_10') && (
                <span className="px-2 py-0.5 rounded-full bg-emerald-600 text-white text-[0.625rem] font-black uppercase tracking-widest shrink-0">
                  Safe
                </span>
              )}
          </div>
          <div className="text-center flex-1 min-w-0">
            <h2 className="font-mario text-xl sm:text-3xl lg:text-4xl text-white text-shadow-mario tracking-wide">
              {phase === 'reveal' ? (isClassicRoundEnderCard ? 'ROUND ENDER!' : 'CARD REVEALED!') : 'PICK A MYSTERY CARD'}
            </h2>
            <p className="text-xs sm:text-sm font-bold text-white/90 mt-0.5 truncate">
              {phase === 'reveal'
                ? `${currentTeam.name} drew a special card`
                : 'Choose 1 of 6 cards'}
            </p>
            {phase === 'pick' && showCatchUpNote && isCatchUpRestrictedTeam(teams, currentTeam.id) && (
              <p className="text-[0.625rem] sm:text-xs font-bold text-sky-300 mt-0.5">
                {themeCardText('1st place catch-up: no King Boo, Blue Shell, or Bowser cards', themeId)}
              </p>
            )}
          </div>
          {onSkipAction && phase === 'reveal' ? (
            <button
              type="button"
              onClick={() => {
                sounds.playClick();
                onSkipAction();
              }}
              className="shrink-0 px-2.5 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-slate-200 text-[0.6875rem] font-bold uppercase tracking-wider border border-white/20 cursor-pointer inline-flex items-center gap-1.5"
            >
              <SkipForward className="w-3.5 h-3.5" />
              Skip action
            </button>
          ) : phase === 'pick' ? (
            <button
              type="button"
              onClick={() => {
                sounds.playClick();
                onClose();
              }}
              title="Cancel this draw and pass the turn"
              className="shrink-0 p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white border border-white/20 cursor-pointer"
              aria-label="Cancel draw"
            >
              <X className="w-5 h-5" />
            </button>
          ) : (
            <div className="w-[6.75rem] hidden sm:block" />
          )}
        </div>

        <div className={`flex-1 min-h-0 p-2.5 sm:p-4 lg:p-5 ${phase === 'pick' ? 'overflow-y-auto' : 'overflow-hidden'}`}>
          <AnimatePresence mode="wait">
            {phase === 'pick' && (
              <motion.div
                key="pick"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0, scale: 0.96 }}
                className="h-full flex flex-col justify-center"
              >
                <div className="grid grid-cols-3 lg:grid-cols-6 gap-2.5 sm:gap-4 items-end justify-items-center">
                  {cards.map((card, idx) => {
                    const isThisPicked = selectedIndex === idx;
                    const isCardFlipped = revealedIndices.includes(idx);
                    return (
                      <div key={idx} className="flex flex-col items-center gap-2 w-full max-w-[13.75rem]">
                        <div
                          className="relative w-full max-h-[min(48vh,380px)] aspect-[2/3] [perspective:1200px] cursor-pointer"
                          onClick={() => selectedIndex === null && handlePickCard(card, idx)}
                        >
                          <motion.div
                            whileHover={!isCardFlipped ? { scale: 1.04, y: -6 } : undefined}
                            animate={{
                              rotateY: isCardFlipped ? 180 : 0,
                              scale: isThisPicked ? 1.06 : 1,
                            }}
                            transition={{
                              rotateY: { duration: 0.65, ease: [0.34, 1.56, 0.64, 1] },
                              scale: { duration: 0.2 },
                            }}
                            style={{ transformStyle: 'preserve-3d' }}
                            className="relative w-full h-full"
                          >
                            {renderCardBack(idx, isCardFlipped)}
                            {renderCardFront(card, isThisPicked)}
                          </motion.div>
                        </div>
                        <button
                          type="button"
                          onClick={() => handlePickCard(card, idx)}
                          disabled={selectedIndex !== null}
                          className={`w-10 h-10 sm:w-12 sm:h-12 rounded-xl flex items-center justify-center border-2 shadow-xl cursor-pointer ${
                            isThisPicked
                              ? 'bg-yellow-400 text-slate-950 border-white ring-4 ring-yellow-300'
                              : 'bg-gradient-to-b from-red-600 to-red-800 text-yellow-300 border-amber-300/80'
                          }`}
                        >
                          <span className="font-mario text-xl sm:text-3xl leading-none">{idx + 1}</span>
                        </button>
                      </div>
                    );
                  })}
                </div>
              </motion.div>
            )}

            {phase === 'reveal' && selectedCard && selectedIndex !== null && (
              <motion.div
                key="reveal"
                initial={{ opacity: 0, y: 18 }}
                animate={{ opacity: 1, y: 0 }}
                className="h-full min-h-0 flex flex-col gap-3"
              >
                <div
                  className={`flex-1 min-h-0 grid grid-cols-1 gap-2 lg:gap-4 ${
                    isStandardRevealCard(selectedCard.type) &&
                    !(isClassicMode && (selectedCard.type === 'super_star_x2' || selectedCard.type === 'mushroom_x2'))
                      ? 'lg:grid-cols-[minmax(16rem,42%)_minmax(0,1fr)]'
                      : 'lg:grid-cols-[minmax(12rem,34%)_minmax(0,1fr)]'
                  }`}
                >
                  <motion.div
                    initial={startInReveal ? false : { opacity: 0, scale: 0.96 }}
                    animate={{ opacity: 1, scale: 1 }}
                    transition={{ duration: startInReveal ? 0 : 0.18 }}
                    className={`relative ${
                      isStandardRevealCard(selectedCard.type)
                        ? 'min-h-[14rem] sm:min-h-[18rem]'
                        : 'min-h-[10rem] sm:min-h-[12rem]'
                    } lg:min-h-0 h-full overflow-hidden rounded-3xl border-4 ${getCardTheme(selectedCard.type).glow}`}
                  >
                    {revealArt ? (
                      <img
                        src={revealArt}
                        alt=""
                        decoding="async"
                        fetchPriority="high"
                        className="absolute inset-0 w-full h-full object-cover object-center"
                      />
                    ) : (
                      <div className={`absolute inset-0 bg-gradient-to-b ${getCardTheme(selectedCard.type).shell} flex items-center justify-center`}>
                        <div className="w-28 h-28 sm:w-32 sm:h-32 rounded-3xl bg-black/40 border-2 border-white/50 flex items-center justify-center shadow-2xl">
                          {getCardIcon(selectedCard.type, 'w-20 h-20 sm:w-24 sm:h-24')}
                        </div>
                      </div>
                    )}
                    {mushroomBoost && (
                      <div className="absolute top-3 right-3 flex flex-col items-center gap-1">
                        <img
                          src={getRevealArt('mushroom_x2')}
                          alt=""
                          className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl object-cover border-4 border-yellow-300 shadow-[0_0_20px_rgba(250,204,21,0.55)]"
                        />
                        <span className="font-mario text-xl sm:text-2xl text-yellow-300 text-shadow-mario">×2</span>
                      </div>
                    )}
                    <div className="absolute inset-x-0 bottom-0 p-4 sm:p-5 bg-gradient-to-t from-black/85 via-black/50 to-transparent">
                      <h3 className="font-mario text-2xl sm:text-3xl text-yellow-100 text-shadow-mario leading-tight">
                        {mushroomBoost && selectedCard.coins > 0
                            ? `+${selectedCard.coins * 2} Coins`
                            : themeCardText(selectedCard.title, themeId)}
                      </h3>
                      {isClassicRoundEnderCard && (
                        <RoundOverStamp className="mt-2 text-sm sm:text-lg" />
                      )}
                    </div>
                  </motion.div>

                  <div
                    className="@container/reveal min-h-0 h-full rounded-3xl border-2 border-white/15 bg-slate-950/50 p-2.5 sm:p-3 flex flex-col gap-2 overflow-x-hidden lg:overflow-hidden overflow-y-auto"
                  >
                    {!isClassicMode && isStandardRevealCard(selectedCard.type) && (
                      <p className="font-mario text-xl sm:text-2xl text-amber-200 leading-tight text-center">
                        {themeCardText(selectedCard.subtitle, themeId)}
                      </p>
                    )}

                    {/* INTERACTIVE CARD LOGIC BRANCHES */}

                    {/* 1. BOO: Select Team First, Then Roll Die */}
                    {(selectedCard.type === 'ghost_steal_5' || selectedCard.type === 'boo_steal_5') && (
                      <div className="flex-1 min-h-0 flex flex-col gap-2.5 sm:gap-3 overflow-hidden">
                        <div className="shrink-0 h-8 sm:h-9 flex items-center justify-center gap-2 min-w-0">
                          <Ghost className="w-6 h-6 sm:w-7 sm:h-7 text-purple-300 shrink-0" />
                          <h4 className="font-mario text-xl sm:text-2xl text-white text-shadow-mario leading-none truncate">
                            {targetOpponent
                              ? `STEAL FROM ${targetOpponent.name.toUpperCase()}!`
                              : 'PICK A TEAM TO STEAL FROM'}
                          </h4>
                        </div>

                        <div className="flex-1 min-h-0 w-full p-1">
                          <div
                            className="grid gap-2.5 sm:gap-3 w-full h-full min-h-0"
                            style={{
                              gridTemplateColumns: `repeat(${booTargetColumns(eligibleOpponents.length)}, minmax(0, 1fr))`,
                              gridAutoRows: '1fr',
                            }}
                          >
                            {eligibleOpponents.map(opp => {
                              const oppChar = CHARACTERS[opp.characterId];
                              const isSelected = booTargetTeamId === opp.id;
                              const hasSelection = booTargetTeamId !== null;
                              const afterCoins = booDieRoll !== null ? opp.coins - booDieRoll : opp.coins;
                              return (
                                <button
                                  key={opp.id}
                                  type="button"
                                  onClick={() => {
                                    if (booTargetTeamId === opp.id) return;
                                    setBooTargetTeamId(opp.id);
                                    setBooDieRoll(null);
                                    sounds.playBoo();
                                  }}
                                  className={`@container/cell relative w-full h-full min-h-0 rounded-2xl border-2 ${oppChar.bgColor} bg-opacity-80 text-white font-bold p-2 sm:p-3 flex flex-col items-center justify-evenly gap-1 overflow-hidden cursor-pointer transition-[opacity,filter,border-color,box-shadow] ${
                                    isSelected
                                      ? 'border-yellow-300 ring-4 ring-purple-400 shadow-[0_0_24px_rgba(192,132,252,0.5)] brightness-110'
                                      : hasSelection
                                      ? 'border-white/25 opacity-65 hover:opacity-95 hover:brightness-110'
                                      : 'border-white/30 hover:border-yellow-200/80 hover:brightness-110'
                                  }`}
                                >
                                  {isSelected && (
                                    booDieRoll !== null ? (
                                      <span className="absolute top-1.5 right-1.5 z-10 px-2 py-0.5 rounded-full bg-rose-600 border-2 border-yellow-300 font-mario text-sm sm:text-lg text-white leading-none shadow-lg">
                                        −{booDieRoll}
                                      </span>
                                    ) : (
                                      <span
                                        className="absolute top-1.5 right-1.5 z-10 w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-purple-600 border-2 border-yellow-300 flex items-center justify-center shadow-lg"
                                        aria-hidden
                                      >
                                        <Ghost className="w-4 h-4 sm:w-5 sm:h-5 text-white" />
                                      </span>
                                    )
                                  )}
                                  <TeamAvatar
                                    characterId={opp.characterId}
                                    size="lg"
                                    customUrl={opp.customImageUrl}
                                    className="w-[clamp(2.75rem,min(34cqw,32cqh),5.5rem)] h-[clamp(2.75rem,min(34cqw,32cqh),5.5rem)] rounded-2xl ring-2 ring-white/60 shadow-lg shrink-0"
                                  />
                                  <span className="font-mario text-[clamp(1rem,min(13cqw,13cqh),1.85rem)] text-white text-shadow-mario leading-tight truncate w-full text-center shrink-0">
                                    {opp.name}
                                  </span>
                                  <div
                                    className={`w-full max-w-[14rem] min-h-[clamp(2.5rem,24cqh,4.5rem)] rounded-2xl bg-black/75 border-2 px-2.5 py-1 flex items-center justify-center gap-1.5 sm:gap-2 shadow-inner shrink-0 ${
                                      isSelected ? 'border-yellow-300' : 'border-yellow-300/50'
                                    }`}
                                  >
                                    {isSelected && booDieRoll !== null ? (
                                      <>
                                        <span className="font-mario text-[clamp(1.15rem,min(17cqw,22cqh),2.4rem)] leading-none tabular-nums line-through decoration-rose-400 decoration-[3px] text-white/80">
                                          {opp.coins}
                                        </span>
                                        <ArrowRight
                                          className="w-[clamp(0.9rem,10cqw,1.5rem)] h-[clamp(0.9rem,10cqw,1.5rem)] text-purple-200 shrink-0"
                                          strokeWidth={3}
                                          aria-hidden
                                        />
                                        <span
                                          className={`font-mario text-[clamp(1.15rem,min(17cqw,22cqh),2.4rem)] leading-none tabular-nums ${
                                            afterCoins < 0 ? 'text-red-400' : 'text-yellow-300'
                                          }`}
                                        >
                                          {afterCoins}
                                        </span>
                                      </>
                                    ) : (
                                      <>
                                        <MarioCoin size={eligibleOpponents.length <= 4 ? 'lg' : 'md'} />
                                        <span
                                          className={`font-mario text-[clamp(1.75rem,min(26cqw,28cqh),3.75rem)] leading-none tabular-nums text-shadow-mario ${
                                            opp.coins < 0 ? 'text-red-400' : 'text-yellow-300'
                                          }`}
                                        >
                                          {opp.coins}
                                        </span>
                                      </>
                                    )}
                                  </div>
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        <div className="shrink-0 w-full h-[9.5rem] sm:h-[10.5rem]">
                          <DiceRoller
                            key={booTargetTeamId ?? 'unselected'}
                            layout="horizontal"
                            disabled={!booTargetTeamId}
                            disabledTitle="1. Pick a team above"
                            disabledButtonLabel="PICK A TEAM FIRST"
                            title={targetOpponent ? `Roll to steal from ${targetOpponent.name}!` : 'Roll the steal die!'}
                            rollingTitle={targetOpponent ? `Rolling for ${targetOpponent.name}...` : 'Rolling...'}
                            rollButtonLabel="ROLL THE DIE!"
                            rolledDetail={
                              targetOpponent && booDieRoll !== null
                                ? `${currentTeam.name} +${booDieRoll} · ${targetOpponent.name} −${booDieRoll}`
                                : undefined
                            }
                            confirmLabel={booDieRoll !== null ? `STEAL ${booDieRoll} COINS!` : undefined}
                            confirmIcon={<Ghost className="w-6 h-6 shrink-0" />}
                            onConfirm={handleFinishBooSteal}
                            themeColor="purple"
                            onRollComplete={val => setBooDieRoll(val)}
                          />
                        </div>
                      </div>
                    )}

                    {/* 2. KING BOO: Classic shuffles rival coins; Party Quiz steals from each */}
                    {(selectedCard.type === 'king_boo' || selectedCard.type === 'boo_steal_10') && (
                      isClassicMode ? (
                        <div className="flex-1 min-h-0 flex flex-col gap-2.5 sm:gap-3 overflow-hidden">
                          <div className="shrink-0 h-8 sm:h-9 flex items-center justify-center gap-2 min-w-0">
                            <Crown className="w-6 h-6 sm:w-7 sm:h-7 text-fuchsia-300 shrink-0" />
                            <h4 className="font-mario text-xl sm:text-2xl text-white text-shadow-mario leading-none truncate">
                              {kingBooShuffle != null ? 'RIVAL COINS SHUFFLED!' : 'SHUFFLE ALL RIVAL COINS'}
                            </h4>
                          </div>
                          <div className="flex-1 min-h-0 w-full p-1">
                            <div
                              className="grid gap-2.5 sm:gap-3 w-full h-full min-h-0"
                              style={{
                                gridTemplateColumns: `repeat(${booTargetColumns(eligibleOpponents.length)}, minmax(0, 1fr))`,
                                gridAutoRows: '1fr',
                              }}
                            >
                              {eligibleOpponents.map(opp => {
                                const oppChar = CHARACTERS[opp.characterId];
                                const shown = kingBooSpin?.[opp.id] ?? kingBooShuffle?.[opp.id] ?? opp.coins;
                                const shuffled = kingBooShuffle != null;
                                return (
                                  <div
                                    key={opp.id}
                                    className={`@container/cell relative w-full h-full min-h-0 rounded-2xl border-2 ${oppChar.bgColor} bg-opacity-80 text-white font-bold p-2 sm:p-3 flex flex-col items-center justify-evenly gap-1 overflow-hidden ${
                                      shuffled
                                        ? 'border-yellow-300 ring-4 ring-fuchsia-400 shadow-[0_0_24px_rgba(217,70,239,0.45)]'
                                        : 'border-white/30'
                                    }`}
                                  >
                                    {shuffled && (
                                      <span
                                        className="absolute top-1.5 right-1.5 z-10 w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-fuchsia-600 border-2 border-yellow-300 flex items-center justify-center shadow-lg"
                                        aria-hidden
                                      >
                                        <Shuffle className="w-4 h-4 text-white" />
                                      </span>
                                    )}
                                    <TeamAvatar
                                      characterId={opp.characterId}
                                      size="lg"
                                      customUrl={opp.customImageUrl}
                                      className="w-[clamp(2.75rem,min(34cqw,32cqh),5.5rem)] h-[clamp(2.75rem,min(34cqw,32cqh),5.5rem)] rounded-2xl ring-2 ring-white/60 shadow-lg shrink-0"
                                    />
                                    <span className="font-mario text-[clamp(1rem,min(13cqw,13cqh),1.85rem)] text-white text-shadow-mario leading-tight truncate w-full text-center shrink-0">
                                      {opp.name}
                                    </span>
                                    <div
                                      className={`w-full max-w-[14rem] min-h-[clamp(2.5rem,24cqh,4.5rem)] rounded-2xl bg-black/75 border-2 px-2.5 py-1 flex items-center justify-center gap-1.5 sm:gap-2 shadow-inner shrink-0 ${
                                        shuffled ? 'border-yellow-300' : 'border-yellow-300/50'
                                      }`}
                                    >
                                      {shuffled ? (
                                        <>
                                          <span className="font-mario text-[clamp(1.15rem,min(17cqw,22cqh),2.4rem)] leading-none tabular-nums line-through decoration-rose-400 decoration-[3px] text-white/80">
                                            {opp.coins}
                                          </span>
                                          <ArrowRight
                                            className="w-[clamp(0.9rem,10cqw,1.5rem)] h-[clamp(0.9rem,10cqw,1.5rem)] text-fuchsia-200 shrink-0"
                                            strokeWidth={3}
                                            aria-hidden
                                          />
                                          <span
                                            className={`font-mario text-[clamp(1.15rem,min(17cqw,22cqh),2.4rem)] leading-none tabular-nums ${
                                              shown < 0 ? 'text-red-400' : 'text-yellow-300'
                                            }`}
                                          >
                                            {shown}
                                          </span>
                                        </>
                                      ) : (
                                        <>
                                          <MarioCoin size={eligibleOpponents.length <= 4 ? 'lg' : 'md'} />
                                          <span
                                            className={`font-mario text-[clamp(1.75rem,min(26cqw,28cqh),3.75rem)] leading-none tabular-nums text-shadow-mario ${
                                              shown < 0 ? 'text-red-400' : 'text-yellow-300'
                                            }`}
                                          >
                                            {shown}
                                          </span>
                                        </>
                                      )}
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                          <p className="shrink-0 flex items-center justify-center gap-2 min-w-0 font-mario text-2xl sm:text-4xl text-yellow-300 text-shadow-mario leading-none">
                            <span className="truncate">{currentTeam.name} gets +{kingBooBonus(teams, currentTeam.id)}</span>
                            <MarioCoin size="md" />
                          </p>
                          <div className="shrink-0 w-full h-[5.5rem] sm:h-[6.25rem] flex items-center">
                            {kingBooShuffle == null ? (
                              <button
                                type="button"
                                disabled={kingBooSpin != null}
                                onClick={startKingBooShuffle}
                                className="w-full h-full disabled:opacity-60 disabled:cursor-wait px-6 bg-gradient-to-r from-fuchsia-600 to-purple-600 hover:from-fuchsia-500 hover:to-purple-500 text-white font-mario text-2xl sm:text-3xl rounded-2xl shadow-xl border-2 border-fuchsia-300 flex items-center justify-center gap-3 cursor-pointer hover:brightness-110 active:brightness-95"
                              >
                                <Shuffle className={`w-7 h-7 ${kingBooSpin ? 'animate-spin' : ''}`} />
                                {kingBooSpin ? 'SHUFFLING...' : 'SHUFFLE RIVAL COINS'}
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={handleFinishKingBooShuffle}
                                className="w-full h-full px-6 bg-gradient-to-r from-fuchsia-600 to-purple-600 hover:from-fuchsia-500 hover:to-purple-500 text-white font-mario text-2xl sm:text-3xl rounded-2xl shadow-xl border-2 border-yellow-300 flex items-center justify-center gap-3 cursor-pointer hover:brightness-110 active:brightness-95"
                              >
                                <Crown className="w-7 h-7" />
                                CLAIM SHUFFLE
                              </button>
                            )}
                          </div>
                        </div>
                      ) : (
                        <div className="flex-1 min-h-0 flex flex-col gap-2.5 sm:gap-3 overflow-hidden">
                          <div className="shrink-0 h-8 sm:h-9 flex items-center justify-center gap-2 min-w-0">
                            <Crown className="w-6 h-6 sm:w-7 sm:h-7 text-fuchsia-300 shrink-0" />
                            <h4 className="font-mario text-xl sm:text-2xl text-white text-shadow-mario leading-none truncate">
                              {kingBooDieRoll !== null
                                ? `STEAL ${kingBooDieRoll} FROM EVERY RIVAL!`
                                : 'STEAL FROM EVERY RIVAL TEAM'}
                            </h4>
                          </div>
                          <div className="flex-1 min-h-0 w-full p-1">
                            <div
                              className="grid gap-2.5 sm:gap-3 w-full h-full min-h-0"
                              style={{
                                gridTemplateColumns: `repeat(${booTargetColumns(eligibleOpponents.length)}, minmax(0, 1fr))`,
                                gridAutoRows: '1fr',
                              }}
                            >
                              {eligibleOpponents.map(opp => {
                                const oppChar = CHARACTERS[opp.characterId];
                                const afterCoins = kingBooDieRoll !== null ? opp.coins - kingBooDieRoll : opp.coins;
                                return (
                                  <div
                                    key={opp.id}
                                    className={`@container/cell relative w-full h-full min-h-0 rounded-2xl border-2 ${oppChar.bgColor} bg-opacity-80 text-white font-bold p-2 sm:p-3 flex flex-col items-center justify-evenly gap-1 overflow-hidden ${
                                      kingBooDieRoll !== null
                                        ? 'border-yellow-300 ring-4 ring-fuchsia-400 shadow-[0_0_24px_rgba(217,70,239,0.45)]'
                                        : 'border-white/30'
                                    }`}
                                  >
                                    {kingBooDieRoll !== null && (
                                      <span className="absolute top-1.5 right-1.5 z-10 px-2 py-0.5 rounded-full bg-rose-600 border-2 border-yellow-300 font-mario text-sm sm:text-lg text-white leading-none shadow-lg">
                                        −{kingBooDieRoll}
                                      </span>
                                    )}
                                    <TeamAvatar
                                      characterId={opp.characterId}
                                      size="lg"
                                      customUrl={opp.customImageUrl}
                                      className="w-[clamp(2.75rem,min(34cqw,32cqh),5.5rem)] h-[clamp(2.75rem,min(34cqw,32cqh),5.5rem)] rounded-2xl ring-2 ring-white/60 shadow-lg shrink-0"
                                    />
                                    <span className="font-mario text-[clamp(1rem,min(13cqw,13cqh),1.85rem)] text-white text-shadow-mario leading-tight truncate w-full text-center shrink-0">
                                      {opp.name}
                                    </span>
                                    <div
                                      className={`w-full max-w-[14rem] min-h-[clamp(2.5rem,24cqh,4.5rem)] rounded-2xl bg-black/75 border-2 px-2.5 py-1 flex items-center justify-center gap-1.5 sm:gap-2 shadow-inner shrink-0 ${
                                        kingBooDieRoll !== null ? 'border-yellow-300' : 'border-yellow-300/50'
                                      }`}
                                    >
                                      {kingBooDieRoll !== null ? (
                                        <>
                                          <span className="font-mario text-[clamp(1.15rem,min(17cqw,22cqh),2.4rem)] leading-none tabular-nums line-through decoration-rose-400 decoration-[3px] text-white/80">
                                            {opp.coins}
                                          </span>
                                          <ArrowRight
                                            className="w-[clamp(0.9rem,10cqw,1.5rem)] h-[clamp(0.9rem,10cqw,1.5rem)] text-fuchsia-200 shrink-0"
                                            strokeWidth={3}
                                            aria-hidden
                                          />
                                          <span
                                            className={`font-mario text-[clamp(1.15rem,min(17cqw,22cqh),2.4rem)] leading-none tabular-nums ${
                                              afterCoins < 0 ? 'text-red-400' : 'text-yellow-300'
                                            }`}
                                          >
                                            {afterCoins}
                                          </span>
                                        </>
                                      ) : (
                                        <>
                                          <MarioCoin size={eligibleOpponents.length <= 4 ? 'lg' : 'md'} />
                                          <span
                                            className={`font-mario text-[clamp(1.75rem,min(26cqw,28cqh),3.75rem)] leading-none tabular-nums text-shadow-mario ${
                                              opp.coins < 0 ? 'text-red-400' : 'text-yellow-300'
                                            }`}
                                          >
                                            {opp.coins}
                                          </span>
                                        </>
                                      )}
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                          <div className="shrink-0 w-full h-[9.5rem] sm:h-[10.5rem]">
                            <DiceRoller
                              layout="horizontal"
                              title={themeCardText("Roll King Boo's Die!", themeId)}
                              rollingTitle="Rolling for every rival..."
                              rollButtonLabel="ROLL THE DIE!"
                              rolledDetail={
                                kingBooDieRoll !== null
                                  ? `${currentTeam.name} +${kingBooDieRoll * eligibleOpponents.length} · Rivals −${kingBooDieRoll} each`
                                  : undefined
                              }
                              confirmLabel={
                                kingBooDieRoll !== null
                                  ? `STEAL +${kingBooDieRoll * eligibleOpponents.length} COINS!`
                                  : undefined
                              }
                              confirmIcon={<Crown className="w-6 h-6 shrink-0" />}
                              onConfirm={handleFinishKingBooSteal}
                              themeColor="purple"
                              onRollComplete={val => setKingBooDieRoll(val)}
                            />
                          </div>
                        </div>
                      )
                    )}

                    {/* 3. BOWSER'S REVOLUTION: Swap coin totals with one other team */}
                    {selectedCard.type === 'bowser_revolution' && (
                      <div className="flex-1 min-h-0 flex flex-col gap-2.5 sm:gap-3 overflow-hidden">
                        <div className="shrink-0 h-8 sm:h-9 flex items-center justify-center gap-2 min-w-0">
                          <Flame className="w-6 h-6 sm:w-7 sm:h-7 text-orange-400 shrink-0" />
                          <h4 className="font-mario text-xl sm:text-2xl text-white text-shadow-mario leading-none truncate">
                            {swapOpponent
                              ? `SWAP WITH ${swapOpponent.name.toUpperCase()}!`
                              : 'PICK A TEAM TO SWAP WITH'}
                          </h4>
                        </div>
                        <div className="flex-1 min-h-0 w-full p-1">
                          <div
                            className="grid gap-2.5 sm:gap-3 w-full h-full min-h-0"
                            style={{
                              gridTemplateColumns: `repeat(${booTargetColumns(eligibleOpponents.length)}, minmax(0, 1fr))`,
                              gridAutoRows: '1fr',
                            }}
                          >
                            {eligibleOpponents.map(opp => {
                              const oppChar = CHARACTERS[opp.characterId];
                              const isSelected = swapTargetTeamId === opp.id;
                              const hasSelection = swapTargetTeamId !== null;
                              return (
                                <button
                                  key={opp.id}
                                  type="button"
                                  onClick={() => {
                                    setSwapTargetTeamId(opp.id);
                                    sounds.playBowser();
                                  }}
                                  className={`@container/cell relative w-full h-full min-h-0 rounded-2xl border-2 ${oppChar.bgColor} bg-opacity-80 text-white font-bold p-2 sm:p-3 flex flex-col items-center justify-evenly gap-1 overflow-hidden cursor-pointer transition-[opacity,filter,border-color,box-shadow] ${
                                    isSelected
                                      ? 'border-yellow-300 ring-4 ring-orange-400 shadow-[0_0_24px_rgba(251,146,60,0.5)] brightness-110'
                                      : hasSelection
                                      ? 'border-white/25 opacity-65 hover:opacity-95 hover:brightness-110'
                                      : 'border-white/30 hover:border-yellow-200/80 hover:brightness-110'
                                  }`}
                                >
                                  {isSelected && (
                                    <span
                                      className="absolute top-1.5 right-1.5 z-10 w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-orange-600 border-2 border-yellow-300 flex items-center justify-center shadow-lg"
                                      aria-hidden
                                    >
                                      <ArrowRightLeft className="w-4 h-4 text-white" />
                                    </span>
                                  )}
                                  <TeamAvatar
                                    characterId={opp.characterId}
                                    size="lg"
                                    customUrl={opp.customImageUrl}
                                    className="w-[clamp(2.75rem,min(34cqw,32cqh),5.5rem)] h-[clamp(2.75rem,min(34cqw,32cqh),5.5rem)] rounded-2xl ring-2 ring-white/60 shadow-lg shrink-0"
                                  />
                                  <span className="font-mario text-[clamp(1rem,min(13cqw,13cqh),1.85rem)] text-white text-shadow-mario leading-tight truncate w-full text-center shrink-0">
                                    {opp.name}
                                  </span>
                                  <div
                                    className={`w-full max-w-[14rem] min-h-[clamp(2.5rem,24cqh,4.5rem)] rounded-2xl bg-black/75 border-2 px-2.5 py-1 flex items-center justify-center gap-1.5 sm:gap-2 shadow-inner shrink-0 ${
                                      isSelected ? 'border-yellow-300' : 'border-yellow-300/50'
                                    }`}
                                  >
                                    {isSelected ? (
                                      <>
                                        <span className="font-mario text-[clamp(1.15rem,min(17cqw,22cqh),2.4rem)] leading-none tabular-nums line-through decoration-rose-400 decoration-[3px] text-white/80">
                                          {opp.coins}
                                        </span>
                                        <ArrowRight
                                          className="w-[clamp(0.9rem,10cqw,1.5rem)] h-[clamp(0.9rem,10cqw,1.5rem)] text-orange-300 shrink-0"
                                          strokeWidth={3}
                                          aria-hidden
                                        />
                                        <span
                                          className={`font-mario text-[clamp(1.15rem,min(17cqw,22cqh),2.4rem)] leading-none tabular-nums ${
                                            currentTeam.coins < 0 ? 'text-red-400' : 'text-yellow-300'
                                          }`}
                                        >
                                          {currentTeam.coins}
                                        </span>
                                      </>
                                    ) : (
                                      <>
                                        <MarioCoin size={eligibleOpponents.length <= 4 ? 'lg' : 'md'} />
                                        <span
                                          className={`font-mario text-[clamp(1.75rem,min(26cqw,28cqh),3.75rem)] leading-none tabular-nums text-shadow-mario ${
                                            opp.coins < 0 ? 'text-red-400' : 'text-yellow-300'
                                          }`}
                                        >
                                          {opp.coins}
                                        </span>
                                      </>
                                    )}
                                  </div>
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        <div className="shrink-0 w-full h-[5.5rem] sm:h-[6.25rem] flex items-center">
                          <button
                            type="button"
                            disabled={!swapOpponent}
                            onClick={handleFinishBowserRevolution}
                            className={`w-full h-full disabled:opacity-50 disabled:cursor-not-allowed px-6 bg-gradient-to-r text-white font-mario text-2xl sm:text-3xl rounded-2xl shadow-xl border-2 flex items-center justify-center gap-3 cursor-pointer hover:brightness-110 active:brightness-95 ${
                              isClassicMode
                                ? 'from-red-700 to-red-500 border-red-300'
                                : 'from-orange-600 to-red-600 hover:from-orange-500 hover:to-red-500 border-orange-300'
                            }`}
                          >
                            <Flame className="w-7 h-7 shrink-0" />
                            {swapOpponent
                              ? isClassicMode
                                ? `SWAP WITH ${swapOpponent.name.toUpperCase()} — ROUND OVER`
                                : `SWAP WITH ${swapOpponent.name.toUpperCase()}!`
                              : '1. PICK A TEAM ABOVE'}
                          </button>
                        </div>
                      </div>
                    )}

                    {/* 4. BOWSER'S FURY: -5 Coins to Each Other Team */}
                    {selectedCard.type === 'bowser_fury' && (
                      <div className="flex-1 min-h-0 flex flex-col gap-2.5 sm:gap-3 overflow-hidden">
                        <div className="shrink-0 h-8 sm:h-9 flex items-center justify-center gap-2 min-w-0">
                          <Flame className="w-6 h-6 sm:w-7 sm:h-7 text-red-500 animate-pulse shrink-0" />
                          <h4 className="font-mario text-xl sm:text-2xl text-white text-shadow-mario leading-none truncate">
                            EVERY RIVAL LOSES 5 COINS!
                          </h4>
                          {isClassicMode && (
                            <span className="px-2.5 py-1 rounded-full bg-red-600 border border-yellow-300 text-white text-[0.625rem] font-black uppercase tracking-widest shrink-0">
                              Round over
                            </span>
                          )}
                        </div>
                        <div className="flex-1 min-h-0 w-full p-1">
                          <div
                            className="grid gap-2.5 sm:gap-3 w-full h-full min-h-0"
                            style={{
                              gridTemplateColumns: `repeat(${booTargetColumns(eligibleOpponents.length)}, minmax(0, 1fr))`,
                              gridAutoRows: '1fr',
                            }}
                          >
                            {eligibleOpponents.map(opp => {
                              const oppChar = CHARACTERS[opp.characterId];
                              const afterCoins = opp.coins - 5;
                              return (
                                <div
                                  key={opp.id}
                                  className={`@container/cell relative w-full h-full min-h-0 rounded-2xl border-2 ${oppChar.bgColor} bg-opacity-80 border-red-400/70 ring-2 ring-red-500/40 text-white font-bold p-2 sm:p-3 flex flex-col items-center justify-evenly gap-1 overflow-hidden`}
                                >
                                  <span className="absolute top-1.5 right-1.5 z-10 px-2 py-0.5 rounded-full bg-red-600 border-2 border-yellow-300 font-mario text-sm sm:text-lg text-white leading-none shadow-lg">
                                    −5
                                  </span>
                                  <TeamAvatar
                                    characterId={opp.characterId}
                                    size="lg"
                                    customUrl={opp.customImageUrl}
                                    className="w-[clamp(2.75rem,min(34cqw,32cqh),5.5rem)] h-[clamp(2.75rem,min(34cqw,32cqh),5.5rem)] rounded-2xl ring-2 ring-white/60 shadow-lg shrink-0"
                                  />
                                  <span className="font-mario text-[clamp(1rem,min(13cqw,13cqh),1.85rem)] text-white text-shadow-mario leading-tight truncate w-full text-center shrink-0">
                                    {opp.name}
                                  </span>
                                  <div className="w-full max-w-[14rem] min-h-[clamp(2.5rem,24cqh,4.5rem)] rounded-2xl bg-black/75 border-2 border-red-400/70 px-2.5 py-1 flex items-center justify-center gap-1.5 sm:gap-2 shadow-inner shrink-0">
                                    <span className="font-mario text-[clamp(1.15rem,min(17cqw,22cqh),2.4rem)] leading-none tabular-nums line-through decoration-rose-400 decoration-[3px] text-white/80">
                                      {opp.coins}
                                    </span>
                                    <ArrowRight
                                      className="w-[clamp(0.9rem,10cqw,1.5rem)] h-[clamp(0.9rem,10cqw,1.5rem)] text-red-300 shrink-0"
                                      strokeWidth={3}
                                      aria-hidden
                                    />
                                    <span
                                      className={`font-mario text-[clamp(1.15rem,min(17cqw,22cqh),2.4rem)] leading-none tabular-nums ${
                                        afterCoins < 0 ? 'text-red-400' : 'text-yellow-300'
                                      }`}
                                    >
                                      {afterCoins}
                                    </span>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                        <div className="shrink-0 w-full h-[5.5rem] sm:h-[6.25rem] flex items-center">
                          <button
                            type="button"
                            onClick={handleFinishBowserFury}
                            className={`w-full h-full px-6 bg-gradient-to-r text-white font-mario text-2xl sm:text-3xl rounded-2xl shadow-xl border-2 border-red-300 flex items-center justify-center gap-3 cursor-pointer hover:brightness-110 active:brightness-95 ${
                              isClassicMode
                                ? 'from-red-700 to-red-500'
                                : 'from-red-600 to-amber-600 hover:from-red-500 hover:to-amber-500'
                            }`}
                          >
                            <Flame className="w-7 h-7" />
                            {isClassicMode ? 'RIVALS −5 — ROUND OVER' : 'APPLY RIVALS −5!'}
                          </button>
                        </div>
                      </div>
                    )}

                    {/* 5b. BLOOPER: Ink a rival so their next coin card pays 1 */}
                    {selectedCard.type === 'blooper' && (
                      <div className="flex-1 min-h-0 flex flex-col gap-2.5 sm:gap-3 overflow-hidden">
                        <div className="shrink-0 h-8 sm:h-9 flex items-center justify-center gap-2 min-w-0">
                          <Droplets className="w-6 h-6 sm:w-7 sm:h-7 text-indigo-300 shrink-0" />
                          <h4 className="font-mario text-xl sm:text-2xl text-white text-shadow-mario leading-none truncate">
                            {blooperTarget
                              ? `INK ${blooperTarget.name.toUpperCase()}! (NEXT CARD = +1)`
                              : 'PICK A TEAM TO INK (NEXT CARD = +1)'}
                          </h4>
                        </div>
                        <div className="flex-1 min-h-0 w-full p-1">
                          <div
                            className="grid gap-2.5 sm:gap-3 w-full h-full min-h-0"
                            style={{
                              gridTemplateColumns: `repeat(${booTargetColumns(eligibleOpponents.length)}, minmax(0, 1fr))`,
                              gridAutoRows: '1fr',
                            }}
                          >
                            {eligibleOpponents.map(opp => {
                              const oppChar = CHARACTERS[opp.characterId];
                              const isSelected = blooperTargetTeamId === opp.id;
                              const hasSelection = blooperTargetTeamId !== null;
                              return (
                                <button
                                  key={opp.id}
                                  type="button"
                                  onClick={() => {
                                    setBlooperTargetTeamId(opp.id);
                                    sounds.playBlooper();
                                  }}
                                  className={`@container/cell relative w-full h-full min-h-0 rounded-2xl border-2 ${oppChar.bgColor} bg-opacity-80 text-white font-bold p-2 sm:p-3 flex flex-col items-center justify-evenly gap-1 overflow-hidden cursor-pointer transition-[opacity,filter,border-color,box-shadow] ${
                                    isSelected
                                      ? 'border-yellow-300 ring-4 ring-indigo-400 shadow-[0_0_24px_rgba(99,102,241,0.5)] brightness-110'
                                      : hasSelection
                                      ? 'border-white/25 opacity-65 hover:opacity-95 hover:brightness-110'
                                      : 'border-white/30 hover:border-yellow-200/80 hover:brightness-110'
                                  }`}
                                >
                                  {isSelected && (
                                    <span
                                      className="absolute top-1.5 right-1.5 z-10 w-8 h-8 rounded-full overflow-hidden border-2 border-yellow-300 shadow-[0_0_12px_rgba(99,102,241,0.85)] pointer-events-none"
                                      aria-hidden
                                    >
                                      <img
                                        src={getRevealArt('blooper')}
                                        alt=""
                                        className="w-full h-full object-cover"
                                      />
                                    </span>
                                  )}
                                  <TeamAvatar
                                    characterId={opp.characterId}
                                    size="lg"
                                    customUrl={opp.customImageUrl}
                                    className="w-[clamp(2.75rem,min(34cqw,32cqh),5.5rem)] h-[clamp(2.75rem,min(34cqw,32cqh),5.5rem)] rounded-2xl ring-2 ring-white/60 shadow-lg shrink-0"
                                  />
                                  <span className="font-mario text-[clamp(1rem,min(13cqw,13cqh),1.85rem)] text-white text-shadow-mario leading-tight truncate w-full text-center shrink-0">
                                    {opp.name}
                                  </span>
                                  <div
                                    className={`w-full max-w-[14rem] min-h-[clamp(2.5rem,24cqh,4.5rem)] rounded-2xl bg-black/75 border-2 px-2.5 py-1 flex items-center justify-center gap-1.5 sm:gap-2 shadow-inner shrink-0 ${
                                      isSelected ? 'border-yellow-300' : 'border-yellow-300/50'
                                    }`}
                                  >
                                    <MarioCoin size={eligibleOpponents.length <= 4 ? 'lg' : 'md'} />
                                    <span
                                      className={`font-mario text-[clamp(1.75rem,min(26cqw,28cqh),3.75rem)] leading-none tabular-nums text-shadow-mario ${
                                        opp.coins < 0 ? 'text-red-400' : 'text-yellow-300'
                                      }`}
                                    >
                                      {opp.coins}
                                    </span>
                                  </div>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                        <div className="shrink-0 w-full h-[5.5rem] sm:h-[6.25rem] flex items-center">
                          <button
                            type="button"
                            disabled={!blooperTarget}
                            onClick={handleFinishBlooper}
                            className="w-full h-full disabled:opacity-50 disabled:cursor-not-allowed px-6 bg-gradient-to-r from-indigo-600 to-blue-700 hover:from-indigo-500 hover:to-blue-600 text-white font-mario text-2xl sm:text-3xl rounded-2xl shadow-xl border-2 border-indigo-200 flex items-center justify-center gap-3 cursor-pointer hover:brightness-110 active:brightness-95"
                          >
                            <Droplets className="w-7 h-7 shrink-0" />
                            {blooperTarget ? `INK ${blooperTarget.name.toUpperCase()}!` : '1. PICK A TEAM ABOVE'}
                          </button>
                        </div>
                      </div>
                    )}

                    {/* 5. POW BLOCK: Equalize to Highest or Lowest */}
                    {(selectedCard.type === 'pow_block' || selectedCard.type === 'hidden_block') && (
                      <div className="flex-1 min-h-0 flex flex-col gap-2.5 sm:gap-3 overflow-hidden">
                        <div className="shrink-0 h-8 sm:h-9 flex items-center justify-center gap-2 min-w-0">
                          <BoxSelect className="w-6 h-6 sm:w-7 sm:h-7 text-blue-300 shrink-0" />
                          <h4 className="font-mario text-xl sm:text-2xl text-white text-shadow-mario leading-none truncate">
                            {powChoice
                              ? `EQUALIZE EVERYONE TO ${powChoice === 'highest' ? maxCoins : minCoins}!`
                              : 'EQUALIZE ALL TEAMS TO…'}
                          </h4>
                        </div>
                        <div className="flex-1 min-h-0 w-full p-1 grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <button
                            type="button"
                            onClick={() => {
                              setPowChoice('highest');
                              sounds.playPowBlock();
                            }}
                            className={`@container/cell relative w-full h-full min-h-0 rounded-2xl border-2 bg-gradient-to-br from-emerald-800 to-green-700 text-white p-4 flex flex-col items-center justify-evenly gap-2 cursor-pointer transition-[opacity,filter,border-color,box-shadow] ${
                              powChoice === 'highest'
                                ? 'border-yellow-300 ring-4 ring-emerald-400 shadow-[0_0_28px_rgba(52,211,153,0.45)] brightness-110'
                                : powChoice
                                ? 'border-white/25 opacity-60 hover:opacity-95 hover:brightness-110'
                                : 'border-emerald-300/60 hover:border-yellow-200 hover:brightness-110'
                            }`}
                          >
                            {powChoice === 'highest' && (
                              <span className="absolute top-2.5 right-2.5 w-9 h-9 rounded-full bg-emerald-500 border-2 border-yellow-300 flex items-center justify-center shadow-lg">
                                <Check className="w-5 h-5 text-white" strokeWidth={3} />
                              </span>
                            )}
                            <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl bg-black/35 border-2 border-emerald-200/70 flex items-center justify-center shadow-lg">
                              <TrendingUp className="w-10 h-10 sm:w-12 sm:h-12 text-emerald-200" />
                            </div>
                            <span className="font-mario text-[clamp(1.5rem,min(12cqw,12cqh),2.75rem)] text-white text-shadow-mario leading-tight text-center">
                              HIGHEST
                            </span>
                            <div className="w-full max-w-[16rem] min-h-[4rem] rounded-2xl bg-black/75 border-2 border-yellow-300/70 px-4 py-2 flex items-center justify-center gap-2 shadow-inner">
                              <MarioCoin size="lg" />
                              <span className="font-mario text-[clamp(2rem,min(22cqw,22cqh),3.75rem)] leading-none tabular-nums text-yellow-300 text-shadow-mario">
                                {maxCoins}
                              </span>
                            </div>
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              setPowChoice('lowest');
                              sounds.playPowBlock();
                            }}
                            className={`@container/cell relative w-full h-full min-h-0 rounded-2xl border-2 bg-gradient-to-br from-red-900 to-rose-700 text-white p-4 flex flex-col items-center justify-evenly gap-2 cursor-pointer transition-[opacity,filter,border-color,box-shadow] ${
                              powChoice === 'lowest'
                                ? 'border-yellow-300 ring-4 ring-red-400 shadow-[0_0_28px_rgba(248,113,113,0.45)] brightness-110'
                                : powChoice
                                ? 'border-white/25 opacity-60 hover:opacity-95 hover:brightness-110'
                                : 'border-red-300/60 hover:border-yellow-200 hover:brightness-110'
                            }`}
                          >
                            {powChoice === 'lowest' && (
                              <span className="absolute top-2.5 right-2.5 w-9 h-9 rounded-full bg-red-600 border-2 border-yellow-300 flex items-center justify-center shadow-lg">
                                <Check className="w-5 h-5 text-white" strokeWidth={3} />
                              </span>
                            )}
                            <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl bg-black/35 border-2 border-red-200/70 flex items-center justify-center shadow-lg">
                              <TrendingDown className="w-10 h-10 sm:w-12 sm:h-12 text-red-200" />
                            </div>
                            <span className="font-mario text-[clamp(1.5rem,min(12cqw,12cqh),2.75rem)] text-white text-shadow-mario leading-tight text-center">
                              LOWEST
                            </span>
                            <div className="w-full max-w-[16rem] min-h-[4rem] rounded-2xl bg-black/75 border-2 border-yellow-300/70 px-4 py-2 flex items-center justify-center gap-2 shadow-inner">
                              <MarioCoin size="lg" />
                              <span className="font-mario text-[clamp(2rem,min(22cqw,22cqh),3.75rem)] leading-none tabular-nums text-yellow-300 text-shadow-mario">
                                {minCoins}
                              </span>
                            </div>
                          </button>
                        </div>

                        <div className="shrink-0 w-full h-[5.5rem] sm:h-[6.25rem] flex items-center">
                          <button
                            type="button"
                            disabled={!powChoice}
                            onClick={handleFinishPowBlock}
                            className="w-full h-full disabled:opacity-50 disabled:cursor-not-allowed px-6 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white font-mario text-2xl sm:text-3xl rounded-2xl shadow-xl border-2 border-blue-300 flex items-center justify-center gap-3 cursor-pointer hover:brightness-110 active:brightness-95"
                          >
                            <BoxSelect className="w-7 h-7 shrink-0" />
                            {powChoice
                              ? `APPLY POW (${powChoice.toUpperCase()}: ${powChoice === 'highest' ? maxCoins : minCoins})`
                              : '1. PICK HIGHEST OR LOWEST ABOVE'}
                          </button>
                        </div>
                      </div>
                    )}

                    {selectedCard.type === 'mystery_blocks' && (
                      <div className="flex-1 min-h-0 w-full flex flex-col gap-3">
                        <div className="flex-1 min-h-0 flex flex-col items-center justify-center gap-3">
                          <span className="font-mario text-[clamp(3.25rem,18cqh,6.5rem)] leading-none text-yellow-300 text-shadow-mario drop-shadow-[0_0_32px_rgba(250,204,21,0.5)]">
                            ? ? ?
                          </span>
                          <p className="font-mario text-xl sm:text-2xl text-amber-100 text-center">
                            {themeCardText('Pick 1 of 5 Mystery Blocks!', themeId)}
                          </p>
                        </div>
                        <div className="shrink-0 w-full h-[5.5rem] sm:h-[6.25rem] flex items-center">
                          <button
                            type="button"
                            onClick={handleFinishStandard}
                            className="w-full h-full px-8 bg-gradient-to-r from-amber-500 to-yellow-400 hover:from-amber-400 hover:to-yellow-300 text-slate-950 font-mario text-2xl sm:text-3xl rounded-2xl shadow-xl border-2 border-yellow-200 flex items-center justify-center gap-3 cursor-pointer hover:brightness-110 active:brightness-95"
                          >
                            <BoxSelect className="w-7 h-7" />
                            {themeCardText('HIT THE MYSTERY BLOCKS', themeId)}
                          </button>
                        </div>
                      </div>
                    )}

                    {isClassicMode &&
                      (selectedCard.type === 'super_star_x2' || selectedCard.type === 'mushroom_x2') && (
                      <div className="flex-1 min-h-0 w-full flex flex-col gap-3">
                        <div className="flex-1 min-h-0 flex flex-col items-center justify-center gap-3">
                          <p className="font-mario text-[clamp(2.5rem,12cqh,5rem)] leading-tight text-center text-yellow-300 text-shadow-mario drop-shadow-[0_0_38px_rgba(250,204,21,0.6)]">
                            Treasure Chance!
                          </p>
                          <p className="font-mario text-[clamp(1.25rem,5cqh,2.25rem)] leading-snug text-center text-white text-shadow-mario text-balance max-w-2xl px-2">
                            Search a location and you might find treasure! But be careful...
                          </p>
                        </div>
                        <div className="shrink-0 w-full h-[5.5rem] sm:h-[6.25rem] flex items-center">
                          <button
                            type="button"
                            onClick={handleFinishStandard}
                            className="w-full h-full px-8 bg-gradient-to-r from-amber-500 to-yellow-400 hover:from-amber-400 hover:to-yellow-300 text-slate-950 font-mario text-2xl sm:text-3xl rounded-2xl shadow-xl border-2 border-yellow-200 flex items-center justify-center gap-3 cursor-pointer hover:brightness-110 active:brightness-95"
                          >
                            <Zap className="w-7 h-7" />
                            PICK A TREASURE
                          </button>
                        </div>
                      </div>
                    )}

                    {/* Standard Cards (Coins, Super Mushroom on Party Quiz, Blue Shell, Gold Star) */}
                    {isStandardRevealCard(selectedCard.type) &&
                      !(isClassicMode &&
                        (selectedCard.type === 'super_star_x2' || selectedCard.type === 'mushroom_x2')) && (
                      <div className="flex-1 min-h-0 w-full flex flex-col gap-3">
                        <div className="flex-1 min-h-0 flex flex-col items-center justify-center gap-2">
                          <EffectHero card={selectedCard} mushroomBoost={isClassicMode ? mushroomBoost : false} bloopered={isClassicMode ? blooperedPayout : false} />
                        </div>
                        <div className="mt-auto shrink-0 w-full h-[5.5rem] sm:h-[6.25rem] flex items-center">
                          {(!isClassicMode || inkClaimReady) && (
                          <button
                            type="button"
                            onClick={handleFinishStandard}
                            className={`w-full h-full px-8 bg-gradient-to-r text-white font-mario text-2xl sm:text-3xl rounded-2xl shadow-xl border-2 flex items-center justify-center gap-3 cursor-pointer ${
                              isClassicMode && selectedCard.type === 'gold_star'
                                ? 'from-red-700 to-red-500 hover:from-red-600 hover:to-red-400 border-red-300'
                                : 'from-emerald-600 to-green-500 hover:from-emerald-400 hover:to-green-300 hover:shadow-[0_0_28px_rgba(52,211,153,0.5)] border-emerald-300/70'
                            }`}
                          >
                            <Sparkles className="w-7 h-7" />
                            {isClassicMode && selectedCard.type === 'gold_star' ? 'CLAIM — ROUND OVER' : 'CLAIM'}
                          </button>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                {cards.length > 1 && (
                <div className="shrink-0">
                  <p className="text-[0.625rem] sm:text-xs font-bold uppercase tracking-widest text-slate-400 mb-2 text-center lg:text-left">
                    The other cards
                  </p>
                  <div className="flex justify-center lg:justify-start gap-2 overflow-x-auto pb-1">
                    {cards.map((card, idx) => {
                      if (idx === selectedIndex) return null;
                      const theme = getCardTheme(card.type);
                      return (
                        <div
                          key={idx}
                          className={`w-[4.5rem] sm:w-[5.75rem] h-[6.75rem] sm:h-[8.25rem] rounded-xl border bg-gradient-to-b ${theme.shell} border-white/20 p-2 flex flex-col items-center justify-center text-center shrink-0 opacity-80`}
                        >
                          {getCardIcon(card.type, 'w-6 h-6 sm:w-7 sm:h-7')}
                          <span className="font-mario text-[0.625rem] sm:text-xs text-yellow-100 leading-tight mt-1 line-clamp-2">
                            {themeCardText(card.title, themeId)}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
                )}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
    </GameModalShell>
  );
});
