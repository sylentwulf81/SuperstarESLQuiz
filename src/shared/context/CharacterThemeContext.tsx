import React, { createContext, useContext } from 'react';
import { CharacterThemeId } from '@/shared/types';

const CharacterThemeContext = createContext<CharacterThemeId>('default');

export interface CharacterThemeProviderProps {
  themeId: CharacterThemeId;
  children: React.ReactNode;
}

export const CharacterThemeProvider: React.FC<CharacterThemeProviderProps> = ({
  themeId,
  children,
}) => {
  return (
    <CharacterThemeContext.Provider value={themeId}>
      {children}
    </CharacterThemeContext.Provider>
  );
};

export function useCharacterTheme(): CharacterThemeId {
  return useContext(CharacterThemeContext);
}
