import React, { useState, useEffect, useRef } from 'react';
import { motion } from 'motion/react';
import { Dices, Sparkles } from 'lucide-react';
import { sounds } from '@/shared/utils/sound';

interface DiceRollerProps {
  onRollComplete: (result: number) => void;
  title?: string;
  subtitle?: string;
  themeColor?: 'purple' | 'red' | 'gold';
  autoRoll?: boolean;
  compact?: boolean;
  /** Stretch to the parent's height so the box doesn't resize between states. */
  fill?: boolean;
  layout?: 'vertical' | 'horizontal';
  disabled?: boolean;
  disabledTitle?: string;
  disabledButtonLabel?: string;
  rollButtonLabel?: string;
  rollingTitle?: string;
  rolledDetail?: string;
  confirmLabel?: string;
  confirmIcon?: React.ReactNode;
  onConfirm?: () => void;
}

const PIP_GRID_STYLES = {
  compact: {
    container: 'w-12 h-12 p-1.5',
    redPip: 'w-3 h-3',
    darkPip: 'w-2 h-2',
  },
  standard: {
    container: 'w-16 h-16 sm:w-20 sm:h-20 p-2.5 sm:p-3',
    redPip: 'w-4 h-4 sm:w-5 sm:h-5',
    darkPip: 'w-3 h-3 sm:w-3.5 sm:h-3.5',
  },
  dock: {
    container: 'w-14 h-14 sm:w-[4.5rem] sm:h-[4.5rem] p-2',
    redPip: 'w-3.5 h-3.5 sm:w-4 sm:h-4',
    darkPip: 'w-2.5 h-2.5 sm:w-3 sm:h-3',
  },
} as const;

const PIPS_FOR_NUM: Record<number, number[]> = {
  1: [4],
  2: [0, 8],
  3: [0, 4, 8],
  4: [0, 2, 6, 8],
  5: [0, 2, 4, 6, 8],
  6: [0, 2, 3, 5, 6, 8],
};

export const DiceRoller: React.FC<DiceRollerProps> = ({
  onRollComplete,
  title = 'Roll the 6-Sided Die!',
  subtitle = 'Tap the die to roll and determine your steal amount',
  themeColor = 'purple',
  autoRoll = false,
  compact = false,
  fill = false,
  layout = 'vertical',
  disabled = false,
  disabledTitle,
  disabledButtonLabel,
  rollButtonLabel,
  rollingTitle,
  rolledDetail,
  confirmLabel,
  confirmIcon,
  onConfirm,
}) => {
  const [face, setFace] = useState<number>(1);
  const [isRolling, setIsRolling] = useState<boolean>(false);
  const [hasRolled, setHasRolled] = useState<boolean>(false);
  const timerRef = useRef<number | null>(null);

  const rollUniformDie = () => {
    if (typeof window !== 'undefined' && window.crypto && window.crypto.getRandomValues) {
      const buf = new Uint32Array(1);
      window.crypto.getRandomValues(buf);
      return (buf[0] % 6) + 1;
    }
    return Math.floor(Math.random() * 6) + 1;
  };

  const startRoll = () => {
    if (disabled || isRolling || hasRolled) return;
    setIsRolling(true);

    let counter = 0;
    const maxTicks = 16;
    const intervalTime = 65;

    timerRef.current = window.setInterval(() => {
      counter++;
      const randomFace = rollUniformDie();
      setFace(randomFace);
      sounds.playDiceTick();

      if (counter >= maxTicks) {
        if (timerRef.current) clearInterval(timerRef.current);
        timerRef.current = null;
        const finalResult = rollUniformDie();
        setFace(finalResult);
        setIsRolling(false);
        setHasRolled(true);
        sounds.playDiceRoll();
        onRollComplete(finalResult);
      }
    }, intervalTime);
  };

  useEffect(() => {
    if (!autoRoll) return;
    const delay = window.setTimeout(() => {
      startRoll();
    }, 400);
    return () => window.clearTimeout(delay);
  }, [autoRoll]);

  useEffect(() => () => {
    if (timerRef.current) clearInterval(timerRef.current);
  }, []);

  // Pip coordinates for faces 1-6 in a 3x3 grid
  const renderPips = (num: number, size: keyof typeof PIP_GRID_STYLES) => {
    const activePips = PIPS_FOR_NUM[num] || [4];
    const styles = PIP_GRID_STYLES[size];

    return (
      <div className={`grid grid-cols-3 grid-rows-3 pointer-events-none ${styles.container}`}>
        {[0, 1, 2, 3, 4, 5, 6, 7, 8].map(pos => {
          const isPip = activePips.includes(pos);
          const isCenter = pos === 4;
          return (
            <div key={pos} className="flex items-center justify-center">
              {isPip && (
                <div
                  className={`rounded-full shadow-inner ${
                    num === 1 && isCenter
                      ? `${styles.redPip} bg-red-600 shadow-[0_0_8px_rgba(220,38,38,0.8)]`
                      : `${styles.darkPip} bg-slate-900 shadow-[inset_0_1px_2px_rgba(0,0,0,0.6)]`
                  }`}
                />
              )}
            </div>
          );
        })}
      </div>
    );
  };

  const bgStyles = {
    purple: 'bg-gradient-to-b from-purple-950/90 to-indigo-950/90 border-purple-400/50 shadow-[0_0_30px_rgba(168,85,247,0.3)]',
    red: 'bg-gradient-to-b from-red-950/90 to-amber-950/90 border-red-500/50 shadow-[0_0_30px_rgba(239,68,68,0.3)]',
    gold: 'bg-gradient-to-b from-amber-950/90 to-yellow-950/90 border-amber-400/50 shadow-[0_0_30px_rgba(245,158,11,0.3)]',
  }[themeColor];

  if (layout === 'horizontal') {
    const dockBtnBase =
      'w-full h-full rounded-2xl border-2 font-mario text-lg sm:text-2xl flex items-center justify-center gap-2 shadow-xl transition-colors';

    return (
      <div
        className={`w-full h-full rounded-2xl border-2 ${bgStyles} overflow-hidden grid grid-cols-[auto_minmax(0,1fr)] items-center gap-4 sm:gap-6 px-4 sm:px-6 py-3`}
      >
        <div className="w-24 sm:w-28 h-full flex items-center justify-center shrink-0">
          <motion.button
            type="button"
            onClick={startRoll}
            disabled={disabled || isRolling || hasRolled}
            whileHover={!disabled && !hasRolled && !isRolling ? { scale: 1.05 } : undefined}
            whileTap={!disabled && !hasRolled && !isRolling ? { scale: 0.96 } : undefined}
            animate={
              disabled
                ? {}
                : isRolling
                ? {
                    rotate: [0, -14, 16, -12, 14, 0],
                    scale: [1, 1.07, 0.96, 1.05, 1],
                    y: [0, -7, 3, -5, 0],
                  }
                : hasRolled
                ? { scale: [0.92, 1.08, 1] }
                : { y: [0, -3, 0] }
            }
            transition={
              disabled
                ? undefined
                : isRolling
                ? { repeat: Infinity, duration: 0.35 }
                : hasRolled
                ? { type: 'spring', stiffness: 350, damping: 14 }
                : { repeat: Infinity, duration: 2, ease: 'easeInOut' }
            }
            className={`w-20 h-20 sm:w-24 sm:h-24 rounded-2xl border-[3px] sm:border-4 bg-gradient-to-br from-white via-slate-50 to-slate-200 border-slate-300 shadow-[0_12px_28px_rgba(0,0,0,0.6),inset_0_2px_4px_rgba(255,255,255,0.9)] flex items-center justify-center relative ${
              disabled
                ? 'opacity-50 cursor-not-allowed'
                : isRolling
                ? 'cursor-wait ring-4 ring-yellow-400'
                : hasRolled
                ? 'ring-4 ring-emerald-400 cursor-default'
                : 'cursor-pointer hover:ring-4 hover:ring-yellow-300'
            }`}
          >
            <div className="absolute inset-1 rounded-xl border border-black/10 pointer-events-none" />
            {disabled ? (
              <span className="font-mario text-4xl sm:text-5xl text-slate-400 leading-none select-none">?</span>
            ) : (
              renderPips(face, 'dock')
            )}
            <div className="absolute -bottom-2 -right-2 w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-yellow-400 border-2 border-slate-900 flex items-center justify-center shadow-lg">
              <span className="font-mario text-slate-950 text-base sm:text-lg leading-none">
                {disabled ? '?' : face}
              </span>
            </div>
          </motion.button>
        </div>

        <div className="min-w-0 flex flex-col justify-center gap-2 sm:gap-2.5 text-left">
          <div className="h-7 sm:h-8 flex items-center gap-2 min-w-0">
            {disabled ? (
              <>
                <Dices className="w-5 h-5 sm:w-6 sm:h-6 text-purple-300/70 shrink-0" />
                <span className="font-mario text-base sm:text-xl text-purple-200/80 truncate">
                  {disabledTitle ?? title}
                </span>
              </>
            ) : isRolling ? (
              <>
                <Dices className="w-5 h-5 sm:w-6 sm:h-6 text-yellow-300 animate-spin shrink-0" />
                <span className="font-mario text-lg sm:text-2xl text-yellow-200 text-shadow-mario truncate">
                  {rollingTitle ?? 'Rolling...'}
                </span>
              </>
            ) : hasRolled ? (
              <>
                <Sparkles className="w-5 h-5 sm:w-6 sm:h-6 text-emerald-300 shrink-0" />
                <span className="font-mario text-xl sm:text-2xl text-emerald-300 text-shadow-mario shrink-0">
                  ROLLED A {face}!
                </span>
                {rolledDetail && (
                  <span className="text-sm sm:text-base font-black text-yellow-200 truncate ml-1">
                    {rolledDetail}
                  </span>
                )}
              </>
            ) : (
              <>
                <Dices className="w-5 h-5 sm:w-6 sm:h-6 text-yellow-300 shrink-0" />
                <span className="font-mario text-lg sm:text-2xl text-white text-shadow-mario truncate">
                  {title}
                </span>
              </>
            )}
          </div>

          <div className="h-[3.25rem] sm:h-14 w-full shrink-0">
            {disabled ? (
              <button
                type="button"
                disabled
                className={`${dockBtnBase} bg-slate-800/70 border-purple-400/25 text-purple-200/60 cursor-not-allowed`}
              >
                {disabledButtonLabel ?? 'PICK A TEAM FIRST'}
              </button>
            ) : !hasRolled ? (
              <button
                type="button"
                onClick={startRoll}
                disabled={isRolling}
                className={`${dockBtnBase} bg-gradient-to-r from-amber-500 to-yellow-400 hover:from-amber-400 hover:to-yellow-300 text-slate-950 border-white disabled:opacity-70 disabled:cursor-wait cursor-pointer hover:brightness-110 active:brightness-95`}
              >
                <Dices className="w-6 h-6 text-slate-950 shrink-0" />
                <span>{isRolling ? 'ROLLING...' : (rollButtonLabel ?? 'ROLL THE DIE!')}</span>
              </button>
            ) : onConfirm ? (
              <button
                type="button"
                onClick={onConfirm}
                className={`${dockBtnBase} bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 text-white border-yellow-300 ring-2 ring-purple-300/60 cursor-pointer hover:brightness-110 active:brightness-95`}
              >
                {confirmIcon}
                <span>{confirmLabel ?? `STEAL ${face}`}</span>
              </button>
            ) : (
              <div className={`${dockBtnBase} bg-emerald-500/25 border-emerald-400/60 text-emerald-200`}>
                <Sparkles className="w-6 h-6 text-emerald-300 shrink-0" />
                <span>ROLLED A {face}!</span>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      className={`w-full overflow-hidden rounded-3xl border ${bgStyles} flex flex-col items-center text-center ${
        compact ? 'p-2.5 gap-2' : 'p-4 sm:p-5 gap-3.5'
      } ${fill ? 'h-full justify-center' : ''}`}
    >
      <div>
        <h4 className={`font-mario text-white text-shadow-mario flex items-center justify-center gap-2 ${
          compact ? 'text-base sm:text-lg' : 'text-xl sm:text-2xl'
        }`}>
          <Dices className={`${compact ? 'w-5 h-5' : 'w-6 h-6'} text-yellow-300`} />
          {title}
        </h4>
        {!compact && (
          <p className="text-xs sm:text-sm text-slate-300 mt-1 max-w-md">
            {subtitle}
          </p>
        )}
      </div>

      {/* 3D Mario Die */}
      <div className={`relative ${compact ? 'my-0.5' : 'my-2'}`}>
        <motion.button
          type="button"
          onClick={startRoll}
          disabled={disabled || isRolling || hasRolled}
          whileHover={!disabled && !hasRolled && !isRolling ? { scale: 1.08 } : undefined}
          whileTap={!disabled && !hasRolled && !isRolling ? { scale: 0.95 } : undefined}
          animate={
            disabled
              ? {}
              : isRolling
              ? {
                  rotate: [0, -15, 18, -12, 15, 0],
                  scale: [1, 1.15, 0.95, 1.1, 1],
                  y: [0, -18, 5, -12, 0],
                }
              : hasRolled
              ? { scale: [0.9, 1.12, 1] }
              : { y: [0, -4, 0] }
          }
          transition={
            disabled
              ? undefined
              : isRolling
              ? { repeat: Infinity, duration: 0.35 }
              : hasRolled
              ? { type: 'spring', stiffness: 350, damping: 14 }
              : { repeat: Infinity, duration: 2, ease: 'easeInOut' }
          }
          className={`${compact ? 'w-20 h-20 rounded-2xl border-[3px]' : 'w-28 h-28 sm:w-32 sm:h-32 rounded-3xl border-4'} bg-gradient-to-br from-white via-slate-50 to-slate-200 border-slate-300 shadow-[0_12px_28px_rgba(0,0,0,0.6),inset_0_2px_4px_rgba(255,255,255,0.9)] flex items-center justify-center relative ${
            disabled
              ? 'opacity-50 cursor-not-allowed'
              : isRolling
              ? 'cursor-wait ring-4 ring-yellow-400'
              : hasRolled
              ? 'ring-4 ring-emerald-400 cursor-default'
              : 'cursor-pointer hover:ring-4 hover:ring-yellow-300'
          }`}
        >
          {/* Subtle 3D edge shading */}
          <div className="absolute inset-1 rounded-2xl border border-black/10 pointer-events-none" />
          {renderPips(face, compact ? 'compact' : 'standard')}

          {/* Large corner badge showing the face number */}
          <div className="absolute -bottom-2 -right-2 w-8 h-8 rounded-full bg-yellow-400 border-2 border-slate-900 flex items-center justify-center shadow-lg">
            <span className="font-mario text-slate-950 text-sm leading-none">{face}</span>
          </div>
        </motion.button>
      </div>

      {/* Button & Result Display */}
      <div className={`w-full max-w-xs flex items-center justify-center shrink-0 ${compact ? 'h-10' : 'h-12'}`}>
        {!hasRolled ? (
          <button
            type="button"
            onClick={startRoll}
            disabled={disabled || isRolling}
            className={`w-full h-full bg-gradient-to-r from-amber-500 to-yellow-400 hover:from-amber-400 hover:to-yellow-300 text-slate-950 font-mario rounded-2xl shadow-xl border-2 border-white flex items-center justify-center gap-2 cursor-pointer transition-colors hover:brightness-110 active:brightness-95 disabled:opacity-50 ${
              compact ? 'px-4 text-sm sm:text-base' : 'px-6 text-lg sm:text-xl'
            }`}
          >
            <Dices className={`${compact ? 'w-4 h-4' : 'w-5 h-5'} text-slate-950`} />
            {isRolling ? 'ROLLING...' : (rollButtonLabel ?? 'TAP TO ROLL!')}
          </button>
        ) : (
          <div
            className={`w-full h-full rounded-2xl border-2 flex items-center justify-center gap-2 bg-emerald-500/25 border-emerald-400/60 text-emerald-200 font-mario shadow-lg ${
              compact ? 'px-3 text-sm sm:text-base' : 'px-5 text-lg sm:text-xl'
            }`}
          >
            <Sparkles className={`${compact ? 'w-4 h-4' : 'w-5 h-5'} text-emerald-300`} />
            <span>ROLLED A {face}!</span>
          </div>
        )}
      </div>
    </div>
  );
};
