import React, { useState, useEffect } from 'react';
import { CharacterId, CharacterThemeId } from '@/shared/types';
import { CHARACTERS } from '@/games/mario-party-quiz/data/characters';
import { getCharacterArtUrl, getCharacterIdentity } from '@/shared/characterThemes';
import { useCharacterTheme } from '@/shared/context/CharacterThemeContext';
import { TeamEmblem } from './TeamEmblems';

interface TeamAvatarProps {
  characterId: CharacterId;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl' | '2xl';
  className?: string;
  customUrl?: string;
  showBorder?: boolean;
  themeOverride?: CharacterThemeId;
}

const SIZE_MAP = {
  xs: 'w-5 h-5 rounded-md text-xs',
  sm: 'w-7 h-7 rounded-lg text-sm',
  md: 'w-9 h-9 rounded-xl text-base',
  lg: 'w-12 h-12 rounded-xl text-xl',
  xl: 'w-20 h-20 rounded-2xl text-3xl',
  '2xl': 'w-28 h-28 rounded-3xl text-5xl',
};

/**
 * Bolt Performance Optimization:
 * 1) Wrapped TeamAvatar in React.memo to prevent unnecessary VDOM re-renders when parent state updates.
 * 2) Lazy state initialization in useState() reads localStorage synchronously on mount to eliminate
 *    post-mount cascading re-renders across all high-density TeamAvatar instances (e.g. 60+ board cells).
 */
export const TeamAvatar = React.memo(function TeamAvatar({
  characterId,
  size = 'md',
  className = '',
  customUrl,
  showBorder = true,
  themeOverride,
}: TeamAvatarProps) {
  const char = CHARACTERS[characterId];
  const contextTheme = useCharacterTheme();
  const effectiveTheme = themeOverride ?? contextTheme;
  const [imgError, setImgError] = useState(false);
  const [storedUrl, setStoredUrl] = useState<string | null>(() => {
    try {
      return localStorage.getItem(`avatar_${characterId}`) || null;
    } catch {
      return null;
    }
  });

  useEffect(() => {
    try {
      setStoredUrl(localStorage.getItem(`avatar_${characterId}`) || null);
    } catch {
      setStoredUrl(null);
    }
  }, [characterId]);

  useEffect(() => {
    setImgError(false);
  }, [customUrl, storedUrl, characterId, effectiveTheme]);

  const sizeClass = SIZE_MAP[size] || SIZE_MAP.md;
  const stockAvatar = getCharacterArtUrl(characterId, effectiveTheme) || char?.imageUrl;
  const activeImageUrl = customUrl || storedUrl || stockAvatar;
  const isSvg = Boolean(activeImageUrl && activeImageUrl.toLowerCase().endsWith('.svg'));

  return (
    <div
      className={`relative inline-flex items-center justify-center shrink-0 overflow-hidden select-none transition-transform ${sizeClass} ${
        showBorder ? 'border border-white/20 shadow-md' : ''
      } ${className}`}
    >
      {activeImageUrl && !imgError ? (
        <img
          src={activeImageUrl}
          alt={char ? getCharacterIdentity(characterId, effectiveTheme).name : 'Team Emblem'}
          onError={() => setImgError(true)}
          referrerPolicy="no-referrer"
          className={`w-full h-full ${isSvg ? 'object-contain' : 'object-cover object-center'} select-none pointer-events-none`}
        />
      ) : char ? (
        <TeamEmblem characterId={characterId} className="w-full h-full object-cover" />
      ) : (
        <span className="select-none leading-none">🎮</span>
      )}
    </div>
  );
});
