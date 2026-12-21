import React, { useEffect, useState } from 'react';
import { InvasionFactionId, INVASION_FACTIONS } from '../data/factions';

interface FactionAvatarProps {
  factionId: InvasionFactionId;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl' | '2xl';
  className?: string;
  customUrl?: string;
  showBorder?: boolean;
}

const SIZE_MAP = {
  xs: 'w-5 h-5 rounded-md text-[0.625rem]',
  sm: 'w-7 h-7 rounded-lg text-sm',
  md: 'w-9 h-9 rounded-xl text-base',
  lg: 'w-12 h-12 rounded-xl text-xl',
  xl: 'w-20 h-20 rounded-2xl text-3xl',
  '2xl': 'w-28 h-28 rounded-3xl text-5xl',
};

const FactionMark = React.memo(function FactionMark({ factionId }: { factionId: InvasionFactionId }) {
  if (factionId === 'anime') {
    return (
      <svg viewBox="0 0 64 64" className="w-full h-full" aria-hidden>
        <defs>
          <linearGradient id="inv-anime-bg" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#ec4899" />
            <stop offset="100%" stopColor="#701a75" />
          </linearGradient>
        </defs>
        <rect width="64" height="64" fill="url(#inv-anime-bg)" />
        <circle cx="32" cy="30" r="24" fill="#fdf2f8" opacity="0.16" />
        <path d="M9 32 L16 8 L24 22 L32 4 L40 22 L48 8 L55 32 L48 24 L42 18 L32 24 L22 18 L16 24 Z" fill="#f9a8d4" stroke="#831843" strokeWidth="2" strokeLinejoin="round" />
        <ellipse cx="32" cy="39" rx="16" ry="17" fill="#ffe4e6" stroke="#831843" strokeWidth="2" />
        <ellipse cx="24.5" cy="38.5" rx="5.5" ry="7" fill="#fff" stroke="#831843" strokeWidth="1.5" />
        <ellipse cx="39.5" cy="38.5" rx="5.5" ry="7" fill="#fff" stroke="#831843" strokeWidth="1.5" />
        <circle cx="25.5" cy="39.5" r="3" fill="#be185d" />
        <circle cx="38.5" cy="39.5" r="3" fill="#be185d" />
        <circle cx="24.2" cy="37" r="1.4" fill="#fff" />
        <circle cx="37.2" cy="37" r="1.4" fill="#fff" />
        <ellipse cx="19" cy="45.5" rx="3" ry="1.5" fill="#fb7185" opacity="0.55" />
        <ellipse cx="45" cy="45.5" rx="3" ry="1.5" fill="#fb7185" opacity="0.55" />
        <path d="M27.5 48 Q32 52 36.5 48" stroke="#9d174d" strokeWidth="2.2" fill="none" strokeLinecap="round" />
      </svg>
    );
  }

  if (factionId === 'robots') {
    return (
      <svg viewBox="0 0 64 64" className="w-full h-full" aria-hidden>
        <defs>
          <linearGradient id="inv-robot-bg" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#06b6d4" />
            <stop offset="100%" stopColor="#164e63" />
          </linearGradient>
          <linearGradient id="inv-robot-head" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#ecfeff" />
            <stop offset="100%" stopColor="#67e8f9" />
          </linearGradient>
        </defs>
        <rect width="64" height="64" fill="url(#inv-robot-bg)" />
        <line x1="32" y1="10" x2="32" y2="20" stroke="#e0f2fe" strokeWidth="3.5" strokeLinecap="round" />
        <circle cx="32" cy="8.5" r="4.5" fill="#fde047" stroke="#083344" strokeWidth="2" />
        <rect x="8" y="29" width="7" height="14" rx="3" fill="#22d3ee" stroke="#083344" strokeWidth="2" />
        <rect x="49" y="29" width="7" height="14" rx="3" fill="#22d3ee" stroke="#083344" strokeWidth="2" />
        <rect x="13" y="19" width="38" height="33" rx="8" fill="url(#inv-robot-head)" stroke="#083344" strokeWidth="2.5" />
        <rect x="18" y="26" width="28" height="12" rx="4" fill="#082f49" />
        <rect x="22" y="29" width="7" height="6" rx="2" fill="#22d3ee" />
        <rect x="35" y="29" width="7" height="6" rx="2" fill="#22d3ee" />
        <circle cx="24" cy="30.5" r="1.2" fill="#fff" />
        <circle cx="37" cy="30.5" r="1.2" fill="#fff" />
        <rect x="23" y="43" width="18" height="4" rx="2" fill="#0e7490" />
      </svg>
    );
  }

  if (factionId === 'aliens') {
    return (
      <svg viewBox="0 0 64 64" className="w-full h-full" aria-hidden>
        <defs>
          <linearGradient id="inv-alien-bg" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#65a30d" />
            <stop offset="100%" stopColor="#14532d" />
          </linearGradient>
          <linearGradient id="inv-alien-skin" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#d9f99d" />
            <stop offset="100%" stopColor="#84cc16" />
          </linearGradient>
        </defs>
        <rect width="64" height="64" fill="url(#inv-alien-bg)" />
        <circle cx="14" cy="14" r="2" fill="#fef08a" opacity="0.8" />
        <circle cx="51" cy="12" r="1.5" fill="#fef08a" opacity="0.7" />
        <path d="M22 18 L17 8" stroke="#a3e635" strokeWidth="3" strokeLinecap="round" />
        <path d="M42 18 L47 8" stroke="#a3e635" strokeWidth="3" strokeLinecap="round" />
        <circle cx="17" cy="8" r="3.5" fill="#fef08a" stroke="#1a2e05" strokeWidth="1.5" />
        <circle cx="47" cy="8" r="3.5" fill="#fef08a" stroke="#1a2e05" strokeWidth="1.5" />
        <path d="M13 30 C13 17, 51 17, 51 30 C51 44, 41 56, 32 56 C23 56, 13 44, 13 30 Z" fill="url(#inv-alien-skin)" stroke="#1a2e05" strokeWidth="2.5" />
        <ellipse cx="23" cy="34" rx="6.5" ry="9" transform="rotate(-14 23 34)" fill="#0f172a" />
        <ellipse cx="41" cy="34" rx="6.5" ry="9" transform="rotate(14 41 34)" fill="#0f172a" />
        <ellipse cx="21.5" cy="31" rx="2.2" ry="3.2" fill="#ecfccb" />
        <ellipse cx="39.5" cy="31" rx="2.2" ry="3.2" fill="#ecfccb" />
        <path d="M28 47 Q32 50 36 47" stroke="#365314" strokeWidth="2" fill="none" strokeLinecap="round" />
      </svg>
    );
  }

  if (factionId === 'zombies') {
    return (
      <svg viewBox="0 0 64 64" className="w-full h-full" aria-hidden>
        <defs>
          <linearGradient id="inv-zombie-bg" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#9333ea" />
            <stop offset="100%" stopColor="#3b0764" />
          </linearGradient>
          <linearGradient id="inv-zombie-skin" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#e9d5ff" />
            <stop offset="100%" stopColor="#a855f7" />
          </linearGradient>
        </defs>
        <rect width="64" height="64" fill="url(#inv-zombie-bg)" />
        <path d="M16 20 Q22 10 32 14 Q42 8 48 20 L48 28 L16 28 Z" fill="#581c87" />
        <rect x="14" y="18" width="36" height="36" rx="14" fill="url(#inv-zombie-skin)" stroke="#2e1065" strokeWidth="2.5" />
        <path d="M20 23 L29 21 M23 19 L25 26" stroke="#4c1d95" strokeWidth="2" strokeLinecap="round" />
        <circle cx="24" cy="33" r="5" fill="#fef08a" stroke="#2e1065" strokeWidth="2" />
        <circle cx="25" cy="33" r="2" fill="#0f172a" />
        <circle cx="40" cy="32" r="4" fill="#fef08a" stroke="#2e1065" strokeWidth="2" />
        <circle cx="39" cy="32" r="1.6" fill="#0f172a" />
        <rect x="21" y="42" width="22" height="6" rx="3" fill="#2e1065" />
        <rect x="25" y="42.5" width="4" height="3" fill="#f8fafc" rx="0.5" />
        <rect x="33" y="42.5" width="4" height="3" fill="#f8fafc" rx="0.5" />
      </svg>
    );
  }

  return (
    <svg viewBox="0 0 64 64" className="w-full h-full" aria-hidden>
      <defs>
        <linearGradient id="inv-monster-bg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#f97316" />
          <stop offset="100%" stopColor="#7c2d12" />
        </linearGradient>
        <linearGradient id="inv-monster-skin" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#fed7aa" />
          <stop offset="100%" stopColor="#fb923c" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" fill="url(#inv-monster-bg)" />
      <polygon points="15,24 19,5 28,20" fill="#fef3c7" stroke="#7c2d12" strokeWidth="2" strokeLinejoin="round" />
      <polygon points="49,24 45,5 36,20" fill="#fef3c7" stroke="#7c2d12" strokeWidth="2" strokeLinejoin="round" />
      <ellipse cx="32" cy="36" rx="19" ry="18" fill="url(#inv-monster-skin)" stroke="#7c2d12" strokeWidth="2.5" />
      <circle cx="24" cy="32" r="5" fill="#fff" stroke="#7c2d12" strokeWidth="2" />
      <circle cx="40" cy="32" r="5" fill="#fff" stroke="#7c2d12" strokeWidth="2" />
      <circle cx="25" cy="32" r="2.3" fill="#0f172a" />
      <circle cx="39" cy="32" r="2.3" fill="#0f172a" />
      <path d="M18 26 L28 29 M46 26 L36 29" stroke="#7c2d12" strokeWidth="2.5" strokeLinecap="round" />
      <path d="M21 43 Q32 51 43 43 Q38 41 32 42 Q26 41 21 43 Z" fill="#431407" />
      <polygon points="24,42.5 27,47 30,42.5" fill="#fff" />
      <polygon points="34,42.5 37,47 40,42.5" fill="#fff" />
    </svg>
  );
});

/**
 * Bolt Performance Optimization:
 * Wrap FactionAvatar in React.memo to prevent unnecessary VDOM re-renders of faction badge leaf components
 * rendered across setup, header, question modals, and victory screens during parent state/timer changes.
 */
export const FactionAvatar: React.FC<FactionAvatarProps> = React.memo(function FactionAvatar({
  factionId,
  size = 'md',
  className = '',
  customUrl,
  showBorder = true,
}) {
  const faction = INVASION_FACTIONS[factionId];
  const [imgError, setImgError] = useState(false);
  const sizeClass = SIZE_MAP[size] || SIZE_MAP.md;
  const stockUrl = faction.imageUrl;
  const activeImageUrl = customUrl || stockUrl;

  useEffect(() => {
    setImgError(false);
  }, [customUrl, factionId]);

  return (
    <div
      className={`relative inline-flex items-center justify-center shrink-0 overflow-hidden select-none ${sizeClass} ${
        showBorder ? 'border border-white/20 shadow-md' : ''
      } ${className}`}
      style={{ backgroundColor: faction.accentColor }}
    >
      {activeImageUrl && !imgError ? (
        <img
          src={activeImageUrl}
          alt={faction.name}
          onError={() => setImgError(true)}
          className="w-full h-full object-cover select-none pointer-events-none"
        />
      ) : (
        <FactionMark factionId={factionId} />
      )}
    </div>
  );
});
