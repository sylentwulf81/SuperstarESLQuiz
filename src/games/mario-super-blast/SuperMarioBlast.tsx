import React, { useCallback, useEffect, useState } from 'react';
import { CharacterThemeId, MarioMode } from '@/shared/types';
import {
  loadSavedCharacterTheme,
  loadSavedMarioMode,
  persistCharacterTheme,
  persistMarioMode,
} from '@/shared/characterThemes';
import { CharacterThemeProvider } from '@/shared/context/CharacterThemeContext';
import { preloadRevealArt } from '@/games/mario-party-quiz/data/revealArt';
import { MarioPartyQuiz } from '@/games/mario-party-quiz';
import { MarioBlastClassic } from '@/games/mario-blast-classic';
import { MarioStartupScreen } from './MarioStartupScreen';

export interface SuperMarioBlastProps {
  onExitToLauncher: () => void;
  soundEnabled: boolean;
  onToggleSound: () => void;
  initialOpenStudio?: boolean;
}

export function SuperMarioBlast({
  onExitToLauncher,
  soundEnabled,
  onToggleSound,
  initialOpenStudio = false,
}: SuperMarioBlastProps) {
  const [step, setStep] = useState<'configure' | 'play'>('configure');
  const [mode, setMode] = useState<MarioMode>(loadSavedMarioMode);
  const [characterTheme, setCharacterTheme] = useState<CharacterThemeId>(loadSavedCharacterTheme);

  const handleChangeMode = useCallback((next: MarioMode) => {
    setMode(next);
    persistMarioMode(next);
  }, []);

  const handleChangeCharacterTheme = useCallback((next: CharacterThemeId) => {
    setCharacterTheme(next);
    persistCharacterTheme(next);
  }, []);

  const handleBackToConfigure = useCallback(() => {
    setStep('configure');
  }, []);

  const handleContinue = useCallback(() => {
    setStep('play');
  }, []);

  useEffect(() => {
    preloadRevealArt(characterTheme);
  }, [characterTheme]);

  return (
    <CharacterThemeProvider themeId={characterTheme}>
      {step === 'configure' ? (
        <MarioStartupScreen
          mode={mode}
          characterTheme={characterTheme}
          onChangeMode={handleChangeMode}
          onChangeCharacterTheme={handleChangeCharacterTheme}
          onContinue={handleContinue}
          onExitToLauncher={onExitToLauncher}
          initialOpenStudio={initialOpenStudio}
        />
      ) : mode === 'classic' ? (
        <MarioBlastClassic
          characterTheme={characterTheme}
          onBackToConfigure={handleBackToConfigure}
          onExitToLauncher={onExitToLauncher}
          soundEnabled={soundEnabled}
          onToggleSound={onToggleSound}
        />
      ) : (
        <MarioPartyQuiz
          characterTheme={characterTheme}
          onBackToConfigure={handleBackToConfigure}
          onExitToLauncher={onExitToLauncher}
          soundEnabled={soundEnabled}
          onToggleSound={onToggleSound}
        />
      )}
    </CharacterThemeProvider>
  );
}
