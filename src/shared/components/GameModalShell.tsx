import React from 'react';
import { motion } from 'motion/react';
import { useBodyScrollLock } from '@/shared/hooks/useBodyScrollLock';

interface GameModalShellProps {
  children: React.ReactNode;
  barColor?: string;
  className?: string;
  zIndexClass?: string;
  /** Skip the enter scale tween so Classic card reveals paint on the click frame. */
  instant?: boolean;
  /** Nearly fill the screen (question rounds, where the background isn't needed). */
  fullscreen?: boolean;
}

/** Fullscreen classroom overlay so popups take over the whole projector without wasting dead margins. */
export const GAME_MODAL_FRAME =
  'relative w-full h-full bg-slate-900 overflow-hidden flex flex-col';

export const GAME_MODAL_FRAME_FULL =
  'relative w-full h-full bg-slate-900 overflow-hidden flex flex-col';

export const GameModalShell: React.FC<GameModalShellProps> = ({
  children,
  barColor,
  className = '',
  zIndexClass = 'z-50',
  instant = false,
  fullscreen = true,
}) => {
  useBodyScrollLock();
  return (
    <div className={`fixed inset-0 ${zIndexClass} flex items-stretch justify-stretch bg-slate-950`}>
      <motion.div
        initial={instant ? false : { scale: 0.985, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        exit={instant ? undefined : { scale: 0.985, opacity: 0 }}
        className={`${fullscreen ? GAME_MODAL_FRAME_FULL : GAME_MODAL_FRAME} ${className}`}
      >
        {barColor && <div className="absolute top-0 inset-x-0 h-1.5 z-10" style={{ background: barColor }} />}
        {children}
      </motion.div>
    </div>
  );
};
