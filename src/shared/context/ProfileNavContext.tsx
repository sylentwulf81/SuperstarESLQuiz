import React, { createContext, useContext } from 'react';

interface ProfileNavContextValue {
  openProfile: () => void;
}

const ProfileNavContext = createContext<ProfileNavContextValue | null>(null);

export const ProfileNavProvider: React.FC<{
  onOpenProfile: () => void;
  children: React.ReactNode;
}> = ({ onOpenProfile, children }) => (
  <ProfileNavContext.Provider value={{ openProfile: onOpenProfile }}>
    {children}
  </ProfileNavContext.Provider>
);

export function useProfileNav(): ProfileNavContextValue | null {
  return useContext(ProfileNavContext);
}
